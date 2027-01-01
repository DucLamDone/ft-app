/* ============================================================================
 * js/export.js — Backup, CSV UTF-8 BOM, Offline HTML Snapshot, GitHub API,
 * and Zalo Contribution Message Formatter
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  function utf8ToBase64(str) {
    if (GiaPha.crypto && typeof GiaPha.crypto.utf8ToBase64 === 'function') {
      return GiaPha.crypto.utf8ToBase64(str);
    }
    if (typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(str);
      const CHUNK = 32766;
      const parts = [];
      for (let off = 0; off < bytes.length; off += CHUNK) {
        const end = Math.min(off + CHUNK, bytes.length);
        let bin = '';
        for (let i = off; i < end; i++) bin += String.fromCharCode(bytes[i]);
        parts.push(btoa(bin));
      }
      return parts.join('');
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str, 'utf8').toString('base64');
    }
    return btoa(unescape(encodeURIComponent(str)));
  }

  function base64ToUtf8(b64) {
    if (GiaPha.crypto && typeof GiaPha.crypto.base64ToUtf8 === 'function') {
      return GiaPha.crypto.base64ToUtf8(b64);
    }
    const clean = String(b64 || '').replace(/\s/g, '');
    if (typeof TextDecoder !== 'undefined') {
      let pad = 0;
      if (clean.endsWith('==')) pad = 2;
      else if (clean.endsWith('=')) pad = 1;
      const out = new Uint8Array((clean.length * 3) / 4 - pad);
      let outOff = 0;
      for (let i = 0; i < clean.length; i += 32768) {
        const bin = atob(clean.slice(i, i + 32768));
        for (let j = 0; j < bin.length; j++) out[outOff++] = bin.charCodeAt(j);
      }
      return new TextDecoder().decode(out);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(clean, 'base64').toString('utf8');
    }
    return decodeURIComponent(escape(atob(clean)));
  }

  function triggerDownload(content, filename, mime) {
    const blob = new Blob([content], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  async function exportJSON(data, encOpts) {
    let payload = data;
    if (encOpts && encOpts.enabled && encOpts.passcode) {
      payload = await GiaPha.crypto.encryptJSON(data, encOpts.passcode);
    }
    const pretty = JSON.stringify(payload, null, 2);
    triggerDownload(pretty, 'data.json', 'application/json;charset=utf-8');
    return payload;
  }

  // --- CSV UTF-8 with BOM ---
  const CSV_HEADERS = [
    'id',
    'fullName',
    'alias',
    'gender',
    'birthSolar',
    'birthLunar',
    'isDeceased',
    'deathSolar',
    'deathLunar',
    'parentId',
    'spouseOfId',
    'spouseOrder',
    'spouseLabel',
    'tombAddress',
    'tombMapUrl',
    'tags',
    'phone',
    'zalo',
    'facebook',
    'albumUrl',
    'notes'
  ];

  function csvEscape(val) {
    const s = val === undefined || val === null ? '' : String(val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function parseCSVText(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') {
          row.push(cur);
          cur = '';
        } else if (ch === '\r') {
          if (clean[i + 1] === '\n') i++;
          row.push(cur);
          rows.push(row);
          row = [];
          cur = '';
        } else if (ch === '\n') {
          row.push(cur);
          rows.push(row);
          row = [];
          cur = '';
        } else {
          cur += ch;
        }
      }
    }
    if (cur.length > 0 || row.length > 0) {
      row.push(cur);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  }

  function generateCSVString(data) {
    const lines = [CSV_HEADERS.join(',')];
    const members = data.members || {};
    const graph = GiaPha.graph;

    Object.keys(members).forEach((id) => {
      const m = members[id];
      const pu = graph.getParentUnion(data, id);
      const asSpouse = graph.getUnionsAsSpouse(data, id);
      const spU = asSpouse.length > 0 ? asSpouse[0] : null;
      const parentRef = pu ? (pu.spouseId ? pu.mainMemberId + ':' + (pu.order || 1) : pu.mainMemberId) : '';

      const row = [
        m.id,
        m.fullName,
        m.alias || '',
        m.gender || 'M',
        m.birthSolar || '',
        m.birthLunar || '',
        m.isDeceased ? '1' : '0',
        m.deathSolar || '',
        m.deathLunar || '',
        parentRef,
        spU ? spU.mainMemberId : '',
        spU ? spU.order || 1 : '',
        spU ? spU.label || '' : '',
        (m.tombLocation && m.tombLocation.address) || '',
        (m.tombLocation && m.tombLocation.mapUrl) || '',
        Array.isArray(m.tags) ? m.tags.join('; ') : '',
        m.phone || '',
        m.zalo || '',
        m.facebook || '',
        m.albumUrl || '',
        m.notes || ''
      ];
      lines.push(row.map(csvEscape).join(','));
    });

    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function exportCSV(data) {
    const csv = generateCSVString(data);
    triggerDownload(csv, 'gia-pha-danh-sach.csv', 'text/csv;charset=utf-8');
  }

  function exportCSVTemplate() {
    const sample = [
      CSV_HEADERS.join(','),
      'm_001,Nguyễn Văn Tổ,Cụ Tổ,M,1920,Canh Thân,1,,15/08 Canh Dần,,,,,Nghĩa trang quê nhà,"https://www.google.com/maps?q=21.0285,105.8542",Chi trưởng; Người có công,,,,,Cụ khởi tổ dòng họ',
      'm_002,Trần Thị Cả,,F,1924,Giáp Tý,1,,12/03 Ất Dậu,,m_001,1,Vợ cả,,,,,,,,Bà cả',
      'm_003,Nguyễn Văn Trưởng,,M,1948,Mậu Tý,0,,,m_001:1,,,,,,Chi trưởng,0912345678,0912345678,https://facebook.com/nguyenvantruong,,Trưởng nam'
    ];
    triggerDownload('\uFEFF' + sample.join('\r\n') + '\r\n', 'mau-nhap-gia-pha.csv', 'text/csv;charset=utf-8');
  }

  function importCSV(csvText, existingMeta) {
    const rows = parseCSVText(csvText);
    if (rows.length < 2) {
      throw new Error('File CSV không có dữ liệu hợp lệ (cần dòng tiêu đề và ít nhất 1 thành viên).');
    }
    const headers = rows[0].map((h) => h.trim());
    const idx = (name) => headers.indexOf(name);
    if (idx('fullName') === -1) {
      throw new Error('Thiếu cột bắt buộc "fullName" trong file CSV.');
    }

    const members = {};
    const parsedRows = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const get = (col) => {
        const ci = idx(col);
        return ci >= 0 && r[ci] !== undefined ? String(r[ci]).trim() : '';
      };
      const fullName = get('fullName');
      if (!fullName) continue;
      const id = get('id') || 'm_' + String(i).padStart(3, '0');
      const isDec = /^(1|true|yes|có|co|x)$/i.test(get('isDeceased'));
      const tagsRaw = get('tags');
      const tags = tagsRaw ? tagsRaw.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : [];
      members[id] = {
        id,
        fullName,
        alias: get('alias'),
        gender: /^f|nữ|nu$/i.test(get('gender')) ? 'F' : 'M',
        avatar: '',
        birthSolar: get('birthSolar'),
        birthLunar: get('birthLunar'),
        isDeceased: isDec,
        deathSolar: get('deathSolar'),
        deathLunar: get('deathLunar'),
        tombLocation: {
          address: get('tombAddress'),
          mapUrl: get('tombMapUrl')
        },
        tags,
        phone: get('phone'),
        zalo: get('zalo'),
        facebook: get('facebook'),
        albumUrl: get('albumUrl'),
        notes: get('notes')
      };
      parsedRows.push({
        id,
        parentId: get('parentId'),
        spouseOfId: get('spouseOfId'),
        spouseOrder: parseInt(get('spouseOrder'), 10) || 1,
        spouseLabel: get('spouseLabel')
      });
    }

    const unions = [];
    let uCount = 1;
    const unionKeyMap = {};
    function getOrCreateUnion(mainId, order, spouseId, label) {
      const key = mainId + ':' + order;
      if (unionKeyMap[key]) {
        if (spouseId && !unionKeyMap[key].spouseId) unionKeyMap[key].spouseId = spouseId;
        if (label && !unionKeyMap[key].label) unionKeyMap[key].label = label;
        return unionKeyMap[key];
      }
      const u = {
        id: 'u_' + String(uCount++).padStart(3, '0'),
        mainMemberId: mainId,
        spouseId: spouseId || null,
        order: order || 1,
        label: label || '',
        childrenIds: []
      };
      unions.push(u);
      unionKeyMap[key] = u;
      return u;
    }

    // Pass 1: spouse unions
    parsedRows.forEach((pr) => {
      if (pr.spouseOfId && members[pr.spouseOfId]) {
        getOrCreateUnion(pr.spouseOfId, pr.spouseOrder, pr.id, pr.spouseLabel);
      }
    });

    // Pass 2: parent -> children links
    parsedRows.forEach((pr) => {
      if (pr.parentId) {
        const parts = pr.parentId.split(':');
        const mainId = parts[0].trim();
        const ord = parseInt(parts[1], 10) || 1;
        if (members[mainId]) {
          const u = getOrCreateUnion(mainId, ord, null, '');
          if (!u.childrenIds.includes(pr.id)) u.childrenIds.push(pr.id);
        }
      }
    });

    // Detect rootId
    const childSet = new Set();
    const spouseSet = new Set();
    unions.forEach((u) => {
      if (u.spouseId) spouseSet.add(u.spouseId);
      u.childrenIds.forEach((c) => childSet.add(c));
    });
    const candidates = Object.keys(members).filter((id) => !childSet.has(id) && !spouseSet.has(id));
    const rootId = candidates[0] || Object.keys(members)[0] || '';

    return {
      meta: Object.assign(
        {
          familyName: 'Gia Phả Dòng Họ',
          originPlace: '',
          phaKy: '',
          viewerPasscode: '',
          version: 1
        },
        existingMeta || {},
        { rootId, updatedAt: new Date().toISOString() }
      ),
      members,
      unions
    };
  }

  // --- Single-file Offline HTML Snapshot ---
  async function exportOfflineHTML(data, options) {
    const opts = options || {};
    const useEncryption = Boolean(opts.encrypted);
    let embeddedPayload = data;
    if (useEncryption) {
      embeddedPayload = await GiaPha.crypto.encryptJSON(data, opts.passcode);
    }

    const safeName = ((data.meta && data.meta.familyName) || 'gia-pha')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const outFile = (safeName || 'gia-pha') + (useEncryption ? '-offline-encrypted.html' : '-offline.html');

    if (typeof fetch === 'undefined' || location.protocol === 'file:') {
      // Fallback: serialize current document DOM with embedded JSON
      const docClone = document.documentElement.cloneNode(true);
      const gate = docClone.querySelector('#passcode-gate');
      if (gate) gate.classList.add('hidden');
      const modalLayer = docClone.querySelector('#modal-layer');
      if (modalLayer) modalLayer.innerHTML = '';
      const oldEmb = docClone.querySelector('#embedded-data');
      if (oldEmb) oldEmb.remove();
      const emb = document.createElement('script');
      emb.id = 'embedded-data';
      emb.type = 'application/json';
      emb.textContent = JSON.stringify(embeddedPayload).replace(/<\//g, '<\\/');
      docClone.querySelector('head').appendChild(emb);
      const html = '<!DOCTYPE html>\n' + docClone.outerHTML;
      triggerDownload(html, outFile, 'text/html;charset=utf-8');
      return { ok: true, encrypted: useEncryption, filename: outFile };
    }

    const cssFiles = ['css/styles.css', 'css/print.css'];
    const jsFiles = [
      'js/lunar.js',
      'js/qr.js',
      'js/default-data.js',
      'js/crypto.js',
      'js/storage.js',
      'js/graph.js',
      'js/ics.js',
      'js/export.js',
      'js/tree-canvas.js',
      'js/ui-modals.js',
      'js/app.js'
    ];

    const [indexRes, cssTexts, jsTexts] = await Promise.all([
      fetch('./index.html?t=' + Date.now()).then((r) => r.text()),
      Promise.all(cssFiles.map((f) => fetch('./' + f).then((r) => r.text()))),
      Promise.all(jsFiles.map((f) => fetch('./' + f).then((r) => r.text())))
    ]);

    let html = indexRes;
    // Strip external css/js/manifest links so snapshot is truly standalone
    html = html.replace(/<link[^>]+href="css\/[^"]+"[^>]*>\s*/g, '');
    html = html.replace(/<link[^>]+href="manifest\.json"[^>]*>\s*/g, '');
    html = html.replace(/<script[^>]+src="js\/[^"]+"[^>]*><\/script>\s*/g, '');

    const safeJson = JSON.stringify(embeddedPayload).replace(/<\//g, '<\\/');
    const inlinedHead =
      '<style>\n' + cssTexts.join('\n\n') + '\n</style>\n' +
      '<script id="embedded-data" type="application/json">' + safeJson + '</script>\n';
    html = html.replace('</head>', inlinedHead + '</head>');

    const inlinedScripts = jsTexts
      .map((code) => '<script>\n' + code.replace(/<\/script>/gi, '<\\/script>') + '\n</script>')
      .join('\n');
    html = html.replace('</body>', inlinedScripts + '\n</body>');

    triggerDownload(html, outFile, 'text/html;charset=utf-8');
    return { ok: true, encrypted: useEncryption, filename: outFile };
  }

  // --- Auto-detect GitHub Owner & Repo from *.github.io URL ---
  function detectGitHubRepoFromLocation(loc) {
    const target = loc || (typeof location !== 'undefined' ? location : null);
    if (!target || !target.hostname) return null;
    const host = String(target.hostname).toLowerCase();
    const m = host.match(/^([a-z0-9-]+)\.github\.io$/);
    if (!m) return null;
    const owner = m[1];
    const segs = String(target.pathname || '/').split('/').filter(Boolean);
    const repo = segs.length > 0 ? segs[0] : host;
    return { owner, repo };
  }

  // --- Test GitHub PAT & Branch Permissions ---
  async function testGitHubConnection(cfg) {
    if (!cfg || !cfg.owner || !cfg.repo || !cfg.pat) {
      return { ok: false, message: 'Vui lòng nhập đầy đủ Owner, Repo và Fine-grained PAT.' };
    }
    const branch = cfg.branch || 'main';
    const headers = {
      Authorization: 'Bearer ' + cfg.pat,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    const repoUrl = 'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo);
    const res = await fetch(repoUrl, { headers });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return {
        ok: false,
        status: res.status,
        message: 'Không truy cập được Repo (' + res.status + '): ' + (errBody.message || res.statusText)
      };
    }
    const info = await res.json();
    const canPush = Boolean(info.permissions && info.permissions.push);
    const brRes = await fetch(repoUrl + '/branches/' + encodeURIComponent(branch), { headers });
    const branchOk = brRes.ok;
    const path = (cfg.path || 'data.json').replace(/^\/+/, '');
    const fileRes = await fetch(repoUrl + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(branch), { headers });
    const fileExists = fileRes.ok;
    const fileInfo = fileExists ? await fileRes.json().catch(() => null) : null;

    if (!branchOk) {
      return {
        ok: false,
        canPush,
        branchOk: false,
        defaultBranch: info.default_branch,
        message: 'Kết nối được Repo nhưng không tìm thấy nhánh "' + branch + '" (nhánh mặc định: ' + (info.default_branch || 'main') + ').'
      };
    }
    if (!canPush) {
      return {
        ok: false,
        canPush: false,
        branchOk: true,
        defaultBranch: info.default_branch,
        message: 'Token đọc được Repo nhưng THIẾU quyền ghi (Contents: Read & write).'
      };
    }
    return {
      ok: true,
      canPush: true,
      branchOk: true,
      fileExists,
      sha: fileInfo && fileInfo.sha ? fileInfo.sha : null,
      defaultBranch: info.default_branch,
      message: 'Kết nối thành công! Quyền ghi hợp lệ' + (fileExists ? ' • Đã tìm thấy ' + path + '.' : ' • File ' + path + ' sẽ được tạo mới khi xuất bản.')
    };
  }

  // --- GitHub Contents API 1-tap Publish ---
  async function publishToGitHub(data, cfg, encOpts) {
    if (!cfg || !cfg.owner || !cfg.repo || !cfg.pat) {
      throw new Error('Vui lòng nhập đầy đủ Owner, Repo và Fine-grained PAT.');
    }
    const branch = cfg.branch || 'main';
    const path = (cfg.path || 'data.json').replace(/^\/+/, '');
    const apiBase = 'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
    const headers = {
      Authorization: 'Bearer ' + cfg.pat,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };

    // 1. GET current sha (file may not exist yet)
    let sha = null;
    const getRes = await fetch(apiBase + '?ref=' + encodeURIComponent(branch), { headers });
    if (getRes.ok) {
      const info = await getRes.json();
      sha = info.sha || null;
    } else if (getRes.status !== 404) {
      const errBody = await getRes.json().catch(() => ({}));
      throw new Error('Không đọc được ' + path + ' trên GitHub (' + getRes.status + '): ' + (errBody.message || getRes.statusText));
    }

    // Remote overwrite conflict guard
    if (
      encOpts &&
      encOpts.expectedSha &&
      sha &&
      sha !== encOpts.expectedSha &&
      !encOpts.forceOverwrite
    ) {
      const conflictErr = new Error(
        'Dữ liệu trên GitHub đã được cập nhật từ thiết bị khác. Vui lòng tải lại bản mới nhất hoặc xác nhận ghi đè.'
      );
      conflictErr.code = 'SHA_CONFLICT';
      conflictErr.remoteSha = sha;
      throw conflictErr;
    }

    // 2. Prepare JSON (encrypt with fresh random salt & iv if enabled)
    data.meta = data.meta || {};
    data.meta.updatedAt = new Date().toISOString();

    let payloadObj = data;
    let isEncrypted = false;
    if (encOpts && encOpts.enabled) {
      if (!encOpts.passcode) {
        throw new Error('Chế độ mã hóa đang bật nhưng chưa có Mã dòng họ.');
      }
      payloadObj = await GiaPha.crypto.encryptJSON(data, encOpts.passcode);
      isEncrypted = true;
    }

    const jsonStr = JSON.stringify(payloadObj, null, 2);
    const contentB64 = utf8ToBase64(jsonStr);
    const nowLabel = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const defaultMsg = (isEncrypted ? 'Cập nhật gia phả (mã hóa AES-256) — ' : 'Cập nhật gia phả — ') + nowLabel;

    const body = {
      message: (encOpts && encOpts.commitMessage && encOpts.commitMessage.trim()) || defaultMsg,
      content: contentB64,
      branch
    };
    if (sha) body.sha = sha;

    const putRes = await fetch(apiBase, {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
      body: JSON.stringify(body)
    });

    if (!putRes.ok) {
      const errBody = await putRes.json().catch(() => ({}));
      throw new Error('Xuất bản thất bại (' + putRes.status + '): ' + (errBody.message || putRes.statusText));
    }
    const result = await putRes.json();
    return {
      ok: true,
      encrypted: isEncrypted,
      payload: payloadObj,
      commitUrl: result.commit && result.commit.html_url,
      sha: result.content && result.content.sha,
      updatedAt: data.meta.updatedAt
    };
  }

  // --- Zalo/SMS Share Invitation Message Builder ---
  function buildShareInviteMessage(meta, url, opts) {
    const o = opts || {};
    const name = (meta && meta.familyName) || 'Gia Phả Dòng Họ';
    const lines = [
      '📜 MỜI XEM ' + name.toUpperCase(),
      o.label ? '• Xem trực tiếp: ' + o.label : '',
      '• Đường link: ' + url,
      o.includePasscode && o.passcode ? '• Mã dòng họ: ' + o.passcode : '',
      '• Cách dùng: Bấm mở link bằng Safari (iPhone) hoặc Chrome (Android), có thể chọn "Thêm vào màn hình chính" để lần sau mở nhanh như ứng dụng và xem cả khi mất mạng.'
    ];
    return lines.filter(Boolean).join('\n');
  }

  // --- Zalo Suggestion Message Builder ---
  function buildZaloMessage(member, suggestion) {
    const lines = [
      '[CẬP NHẬT GIA PHẢ]',
      '• Mã thành viên: ' + member.id,
      '• Họ tên: ' + member.fullName + (member.alias ? ' (' + member.alias + ')' : ''),
      '• Người gửi: ' + (suggestion.senderName || 'Người thân'),
      suggestion.senderPhone ? '• Liên hệ: ' + suggestion.senderPhone : '',
      suggestion.field ? '• Mục cần sửa/bổ sung: ' + suggestion.field : '',
      '• Nội dung chi tiết:',
      (suggestion.message || '').trim()
    ];
    return lines.filter(Boolean).join('\n');
  }

  GiaPha.export = {
    utf8ToBase64,
    base64ToUtf8,
    exportJSON,
    generateCSVString,
    parseCSVText,
    exportCSV,
    exportCSVTemplate,
    importCSV,
    exportOfflineHTML,
    detectGitHubRepoFromLocation,
    testGitHubConnection,
    publishToGitHub,
    buildShareInviteMessage,
    buildZaloMessage,
    triggerDownload
  };
})(typeof window !== 'undefined' ? window : globalThis);
