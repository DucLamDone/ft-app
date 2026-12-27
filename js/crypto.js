/* ============================================================================
 * js/crypto.js — End-to-End AES-256-GCM Encryption (Native Web Crypto API)
 * KDF: PBKDF2-SHA256, 200,000 iterations, random 16-byte salt & 12-byte iv.
 * Chunked Base64 (32KB) avoids "Maximum call stack size exceeded" on large files.
 * Zero external dependencies.
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  const ITERATIONS = 200000;
  const SALT_BYTES = 16;
  const IV_BYTES = 12;
  const ENCODE_CHUNK_BYTES = 32766; // divisible by 3 (~32KB) -> no mid-stream '=' padding
  const DECODE_CHUNK_CHARS = 32768; // divisible by 4 (~32KB)

  function getCryptoObj() {
    if (root && root.crypto) return root.crypto;
    if (typeof globalThis !== 'undefined' && globalThis.crypto) return globalThis.crypto;
    return null;
  }

  function isSupported() {
    const c = getCryptoObj();
    return Boolean(c && c.subtle && typeof c.getRandomValues === 'function');
  }

  function isEncryptedEnvelope(obj) {
    return Boolean(
      obj &&
        typeof obj === 'object' &&
        obj.encrypted === true &&
        typeof obj.ciphertext === 'string' &&
        typeof obj.salt === 'string' &&
        typeof obj.iv === 'string'
    );
  }

  function makeError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  // --- Large-payload-safe Chunked Base64 (NEVER uses String.fromCharCode(...bytes)) ---
  function uint8ToBase64(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const len = bytes.length;
    if (len === 0) return '';

    const parts = [];
    for (let offset = 0; offset < len; offset += ENCODE_CHUNK_BYTES) {
      const end = Math.min(offset + ENCODE_CHUNK_BYTES, len);
      let chunkStr = '';
      for (let i = offset; i < end; i++) {
        chunkStr += String.fromCharCode(bytes[i]);
      }
      parts.push(btoa(chunkStr));
    }
    return parts.join('');
  }

  function base64ToUint8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const len = clean.length;
    if (len === 0) return new Uint8Array(0);
    if (len % 4 !== 0) {
      throw makeError('INVALID_BASE64', 'Dữ liệu Base64 không hợp lệ.');
    }

    let padding = 0;
    if (clean.charCodeAt(len - 1) === 61) padding++; // '='
    if (len > 1 && clean.charCodeAt(len - 2) === 61) padding++;
    const outLen = (len * 3) / 4 - padding;
    const out = new Uint8Array(outLen);

    let outOffset = 0;
    for (let i = 0; i < len; i += DECODE_CHUNK_CHARS) {
      const chunk = clean.slice(i, i + DECODE_CHUNK_CHARS);
      const binary = atob(chunk);
      const bLen = binary.length;
      for (let j = 0; j < bLen; j++) {
        out[outOffset++] = binary.charCodeAt(j);
      }
    }
    return out;
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(String(str));
    return uint8ToBase64(bytes);
  }

  function base64ToUtf8(b64) {
    const bytes = base64ToUint8(b64);
    return new TextDecoder().decode(bytes);
  }

  async function deriveKey(passcode, saltBytes, iterations, usages) {
    const c = getCryptoObj();
    if (!c || !c.subtle) {
      throw makeError(
        'CRYPTO_UNAVAILABLE',
        'Trình duyệt đang tắt Web Crypto API (crypto.subtle). Vui lòng mở ứng dụng qua đường link HTTPS hoặc localhost.'
      );
    }
    const encoder = new TextEncoder();
    const keyMaterial = await c.subtle.importKey(
      'raw',
      encoder.encode(String(passcode)),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return c.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: iterations || ITERATIONS,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      usages
    );
  }

  async function encryptJSON(plainObj, passcode) {
    if (!isSupported()) {
      throw makeError(
        'CRYPTO_UNAVAILABLE',
        'Trình duyệt không hỗ trợ Web Crypto API trong ngữ cảnh này (cần HTTPS hoặc localhost để mã hóa AES-256-GCM).'
      );
    }
    const code = String(passcode || '');
    if (!code.trim()) {
      throw makeError('EMPTY_PASSCODE', 'Vui lòng nhập Mã dòng họ để mã hóa dữ liệu.');
    }

    const c = getCryptoObj();
    // Always generate brand-new salt (16B) and iv (12B) for every encryption call
    const salt = new Uint8Array(SALT_BYTES);
    const iv = new Uint8Array(IV_BYTES);
    c.getRandomValues(salt);
    c.getRandomValues(iv);

    const key = await deriveKey(code, salt, ITERATIONS, ['encrypt']);
    const plainBytes = new TextEncoder().encode(JSON.stringify(plainObj));
    const cipherBuf = await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
    const cipherBytes = new Uint8Array(cipherBuf);

    return {
      encrypted: true,
      v: 1,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt: uint8ToBase64(salt),
      iv: uint8ToBase64(iv),
      ciphertext: uint8ToBase64(cipherBytes)
    };
  }

  async function decryptJSON(envelope, passcode) {
    if (!isSupported()) {
      throw makeError(
        'CRYPTO_UNAVAILABLE',
        'Dữ liệu này đã được mã hóa AES-256-GCM, nhưng trình duyệt không bật Web Crypto API trên giao thức file://. Vui lòng mở qua link web HTTPS hoặc localhost.'
      );
    }
    if (!isEncryptedEnvelope(envelope)) {
      throw makeError('INVALID_ENVELOPE', 'Định dạng file mã hóa không hợp lệ.');
    }
    const code = String(passcode || '');
    if (!code.trim()) {
      throw makeError('WRONG_PASSCODE', 'Mã dòng họ chưa đúng, vui lòng kiểm tra lại');
    }

    const c = getCryptoObj();
    const salt = base64ToUint8(envelope.salt);
    const iv = base64ToUint8(envelope.iv);
    const cipherBytes = base64ToUint8(envelope.ciphertext);
    const iterations = Number(envelope.iterations) || ITERATIONS;

    const key = await deriveKey(code, salt, iterations, ['decrypt']);
    let plainBuf;
    try {
      plainBuf = await c.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    } catch (err) {
      if (err && (err.name === 'OperationError' || String(err.message).includes('OperationError'))) {
        throw makeError('WRONG_PASSCODE', 'Mã dòng họ chưa đúng, vui lòng kiểm tra lại');
      }
      throw makeError('WRONG_PASSCODE', 'Mã dòng họ chưa đúng, vui lòng kiểm tra lại');
    }

    const jsonText = new TextDecoder().decode(new Uint8Array(plainBuf));
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (e) {
      throw makeError('CORRUPT_PAYLOAD', 'Dữ liệu sau giải mã không đúng định dạng JSON.');
    }
    return parsed;
  }

  GiaPha.crypto = {
    ITERATIONS,
    SALT_BYTES,
    IV_BYTES,
    isSupported,
    isEncryptedEnvelope,
    uint8ToBase64,
    base64ToUint8,
    utf8ToBase64,
    base64ToUtf8,
    deriveKey,
    encryptJSON,
    decryptJSON
  };
})(typeof window !== 'undefined' ? window : globalThis);
