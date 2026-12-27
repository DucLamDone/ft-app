/* ============================================================================
 * js/qr.js — Pure Offline QR Code Generator (Byte Mode, ECC Level M)
 * Supports Versions 1-10 (up to 213 UTF-8 bytes) with zero external libraries.
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  // GF(256) with primitive polynomial 0x11D
  const EXP = new Array(512);
  const LOG = new Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = data.slice();
    for (let i = 0; i < ecCount; i++) res.push(0);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version specs for ECC Level M: [totalCodewords, ecPerBlock, blocksG1, dataPerBlockG1, blocksG2, dataPerBlockG2, alignCenters]
  const VERSION_M = {
    1:  [26,  10, 1, 16, 0, 0,  []],
    2:  [44,  16, 1, 28, 0, 0,  [6, 18]],
    3:  [70,  26, 1, 44, 0, 0,  [6, 22]],
    4:  [100, 18, 2, 32, 0, 0,  [6, 26]],
    5:  [134, 24, 2, 43, 0, 0,  [6, 30]],
    6:  [172, 16, 4, 27, 0, 0,  [6, 34]],
    7:  [196, 18, 4, 31, 0, 0,  [6, 22, 38]],
    8:  [242, 22, 2, 38, 2, 39, [6, 24, 42]],
    9:  [292, 22, 3, 36, 2, 37, [6, 26, 46]],
    10: [346, 26, 4, 43, 1, 44, [6, 28, 50]]
  };

  // BCH(15,5) format info masked with 0x5412 for ECC Level M (00) + mask 0..7
  function computeFormatBits(mask) {
    const data = (0x00 << 3) | mask; // ECC M = 00
    let rem = data << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  // BCH(18,6) version info for version >= 7
  function computeVersionBits(version) {
    let rem = version << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (version << 12) | rem;
  }

  function stringToUTF8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return bytes;
  }

  function selectVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const spec = VERSION_M[v];
      const dataCW = spec[2] * spec[3] + spec[4] * spec[5];
      const headerBits = 4 + (v >= 10 ? 16 : 8);
      const maxBytes = Math.floor((dataCW * 8 - headerBits) / 8);
      if (byteLen <= maxBytes) return v;
    }
    return -1;
  }

  function encodeData(bytes, version) {
    const spec = VERSION_M[version];
    const dataCW = spec[2] * spec[3] + spec[4] * spec[5];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, version >= 10 ? 16 : 8);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

    // Terminator
    const totalBits = dataCW * 8;
    const term = Math.min(4, totalBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords.push(b);
    }
    const pads = [0xec, 0x11];
    let pi = 0;
    while (codewords.length < dataCW) {
      codewords.push(pads[pi++ % 2]);
    }

    // Split into RS blocks & interleave
    const ecPerBlock = spec[1];
    const blocksG1 = spec[2], dataG1 = spec[3];
    const blocksG2 = spec[4], dataG2 = spec[5];
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < blocksG1; i++) {
      const blk = codewords.slice(offset, offset + dataG1);
      offset += dataG1;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }
    for (let i = 0; i < blocksG2; i++) {
      const blk = codewords.slice(offset, offset + dataG2);
      offset += dataG2;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }

    const interleaved = [];
    const maxDataLen = Math.max(dataG1, dataG2 || 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        interleaved.push(ecBlocks[b][i]);
      }
    }
    return interleaved;
  }

  function buildBaseMatrix(version) {
    const size = version * 4 + 17;
    const mat = Array.from({ length: size }, () => new Array(size).fill(null));
    const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

    function setMod(r, c, val, isRes) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      mat[r][c] = val ? 1 : 0;
      if (isRes) reserved[r][c] = true;
    }

    function drawFinder(topR, topC) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = topR + r;
          const cc = topC + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          let dark = false;
          if (inOuter) {
            dark = r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          }
          setMod(rr, cc, dark, true);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    const centers = VERSION_M[version][6];
    for (let i = 0; i < centers.length; i++) {
      for (let j = 0; j < centers.length; j++) {
        const cr = centers[i];
        const cc = centers[j];
        if (reserved[cr][cc]) continue;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const dark = Math.max(Math.abs(r), Math.abs(c)) === 2 || (r === 0 && c === 0);
            setMod(cr + r, cc + c, dark, true);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      if (!reserved[6][i]) setMod(6, i, i % 2 === 0, true);
      if (!reserved[i][6]) setMod(i, 6, i % 2 === 0, true);
    }

    // Dark module
    setMod(size - 8, 8, true, true);

    // Reserve format info
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        reserved[8][i] = true;
        reserved[i][8] = true;
      }
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][size - 1 - i] = true;
      reserved[size - 1 - i][8] = true;
    }

    // Version info (v >= 7)
    if (version >= 7) {
      const vbits = computeVersionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vbits >>> i) & 1;
        const r = Math.floor(i / 3);
        const c = (i % 3) + size - 11;
        setMod(r, c, bit, true);
        setMod(c, r, bit, true);
      }
    }

    return { mat, reserved, size };
  }

  function applyMaskFunc(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      default: return false;
    }
  }

  function writeFormatInfo(mat, size, mask) {
    const bits = computeFormatBits(mask);
    for (let i = 0; i < 15; i++) {
      const bit = (bits >>> i) & 1;
      // Vertical top-left / bottom-left
      if (i < 6) mat[i][8] = bit;
      else if (i < 8) mat[i + 1][8] = bit;
      else mat[size - 15 + i][8] = bit;
      // Horizontal top-right / top-left
      if (i < 8) mat[8][size - i - 1] = bit;
      else if (i < 9) mat[8][15 - i - 1 + 1] = bit;
      else mat[8][15 - i - 1] = bit;
    }
  }

  function penaltyScore(mat, size) {
    let score = 0;
    // Rule 1: consecutive
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (mat[r][c] === mat[r][c - 1]) {
          run++;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (mat[r][c] === mat[r - 1][c]) {
          run++;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = mat[r][c];
        if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    // Rule 4: balance
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (mat[r][c]) dark++;
      }
    }
    const pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encode(text) {
    const bytes = stringToUTF8Bytes(String(text || ''));
    const version = selectVersion(bytes.length);
    if (version < 0) {
      throw new Error('Nội dung mã QR quá dài (tối đa ~213 ký tự).');
    }
    const codewords = encodeData(bytes, version);
    const dataBits = [];
    for (let i = 0; i < codewords.length; i++) {
      for (let b = 7; b >= 0; b--) dataBits.push((codewords[i] >>> b) & 1);
    }

    const base = buildBaseMatrix(version);
    const size = base.size;

    // Place bits into base matrix before masking
    const rawMat = base.mat.map((row) => row.slice());
    let bitIdx = 0;
    let up = true;
    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let i = 0; i < size; i++) {
        const r = up ? size - 1 - i : i;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!base.reserved[r][c]) {
            rawMat[r][c] = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
          }
        }
      }
      up = !up;
    }

    // Choose best mask (0..7)
    let bestMask = 0;
    let bestScore = Infinity;
    let bestMat = null;
    for (let mask = 0; mask < 8; mask++) {
      const m = rawMat.map((row) => row.slice());
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!base.reserved[r][c] && applyMaskFunc(mask, r, c)) {
            m[r][c] ^= 1;
          }
        }
      }
      writeFormatInfo(m, size, mask);
      const sc = penaltyScore(m, size);
      if (sc < bestScore) {
        bestScore = sc;
        bestMask = mask;
        bestMat = m;
      }
    }

    return { matrix: bestMat, size, version, mask: bestMask };
  }

  function renderToCanvas(canvas, text, options) {
    const opts = options || {};
    const pxSize = opts.size || 260;
    const fg = opts.foreground || '#2A1F1A';
    const bg = opts.background || '#FFFFFF';
    const quiet = opts.quiet !== undefined ? opts.quiet : 4;

    const qr = encode(text);
    const total = qr.size + quiet * 2;
    const cell = Math.max(2, Math.floor(pxSize / total));
    const actual = cell * total;
    canvas.width = actual;
    canvas.height = actual;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, actual, actual);
    ctx.fillStyle = fg;
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.matrix[r][c]) {
          ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
        }
      }
    }
    return { size: actual, version: qr.version };
  }

  GiaPha.qr = { encode, renderToCanvas };
})(typeof window !== 'undefined' ? window : globalThis);
