/* ============================================================================
 * js/storage.js — IndexedDB Draft Persistence + LocalStorage Settings + Loader
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  const DB_NAME = 'GiaPhaDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv';
  const DRAFT_KEY = 'draft_data';
  const DIRTY_KEY = 'draft_dirty';
  const ENC_ENABLED_KEY = 'draft_enc_enabled';
  const RAW_CACHE_KEY = 'raw_remote_cache';

  const LS_GH_CONFIG = 'giapha_github_config';
  const LS_PASSCODE_OK = 'giapha_viewer_passcode_ok';
  const LS_E2E_PASSCODE = 'giapha_e2e_passcode';
  const LS_FONT_SCALE = 'giapha_font_scale';
  const LS_ADMIN_MODE = 'giapha_admin_mode';

  function openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB không khả dụng'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbSet(key, val) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(val, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return false;
    }
  }

  async function idbDel(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return false;
    }
  }

  function cloneData(d) {
    return JSON.parse(JSON.stringify(d));
  }

  function isEncryptedEnvelope(obj) {
    if (GiaPha.crypto && typeof GiaPha.crypto.isEncryptedEnvelope === 'function') {
      return GiaPha.crypto.isEncryptedEnvelope(obj);
    }
    return Boolean(
      obj &&
        typeof obj === 'object' &&
        obj.encrypted === true &&
        typeof obj.ciphertext === 'string' &&
        typeof obj.salt === 'string' &&
        typeof obj.iv === 'string'
    );
  }

  function isPlainData(obj) {
    return Boolean(obj && typeof obj === 'object' && obj.meta && obj.members);
  }

  function getEmbeddedData() {
    if (typeof document === 'undefined') return null;
    const el = document.getElementById('embedded-data');
    if (!el || !el.textContent.trim()) return null;
    try {
      const parsed = JSON.parse(el.textContent);
      if (isEncryptedEnvelope(parsed) || isPlainData(parsed)) return parsed;
    } catch (e) {
      return null;
    }
    return null;
  }

  async function loadInitialData() {
    // 1. Check if there is an unsaved Admin draft in IndexedDB
    const dirty = await idbGet(DIRTY_KEY);
    const draft = await idbGet(DRAFT_KEY);
    const savedEncFlag = await idbGet(ENC_ENABLED_KEY);
    if (dirty && isPlainData(draft)) {
      return {
        data: draft,
        rawEnvelope: null,
        encrypted: false,
        encryptionEnabled: Boolean(savedEncFlag),
        source: 'draft',
        dirty: true
      };
    }

    // 2. Check embedded snapshot (Single-file Offline HTML export)
    const embedded = getEmbeddedData();
    if (embedded) {
      if (isEncryptedEnvelope(embedded)) {
        return {
          data: null,
          rawEnvelope: embedded,
          encrypted: true,
          encryptionEnabled: true,
          source: 'embedded',
          dirty: false
        };
      }
      return {
        data: embedded,
        rawEnvelope: null,
        encrypted: false,
        encryptionEnabled: false,
        source: 'embedded',
        dirty: false
      };
    }

    // 3. If running over http/https, fetch latest ./data.json?t=...
    if (typeof location !== 'undefined' && location.protocol !== 'file:') {
      try {
        const res = await fetch('./data.json?t=' + Date.now(), { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (isEncryptedEnvelope(json)) {
            await idbSet(RAW_CACHE_KEY, json);
            await idbDel(DRAFT_KEY);
            await idbSet(DIRTY_KEY, false);
            await idbSet(ENC_ENABLED_KEY, true);
            return {
              data: null,
              rawEnvelope: json,
              encrypted: true,
              encryptionEnabled: true,
              source: 'remote',
              dirty: false
            };
          }
          if (isPlainData(json)) {
            await idbSet(RAW_CACHE_KEY, json);
            await idbSet(DRAFT_KEY, json);
            await idbSet(DIRTY_KEY, false);
            await idbSet(ENC_ENABLED_KEY, false);
            return {
              data: json,
              rawEnvelope: null,
              encrypted: false,
              encryptionEnabled: false,
              source: 'remote',
              dirty: false
            };
          }
        }
      } catch (e) {
        // Offline fallback below
      }
    }

    // 4. Fallback to cached raw remote copy (preserves encrypted envelope offline!)
    const rawCache = await idbGet(RAW_CACHE_KEY);
    if (isEncryptedEnvelope(rawCache)) {
      return {
        data: null,
        rawEnvelope: rawCache,
        encrypted: true,
        encryptionEnabled: true,
        source: 'cache',
        dirty: false
      };
    }
    if (isPlainData(rawCache)) {
      return {
        data: rawCache,
        rawEnvelope: null,
        encrypted: false,
        encryptionEnabled: Boolean(savedEncFlag),
        source: 'cache',
        dirty: false
      };
    }
    if (isPlainData(draft)) {
      return {
        data: draft,
        rawEnvelope: null,
        encrypted: false,
        encryptionEnabled: Boolean(savedEncFlag),
        source: 'cache',
        dirty: false
      };
    }

    // 5. Last resort: bundled default data JS mirror
    if (GiaPha.defaultData) {
      return {
        data: cloneData(GiaPha.defaultData),
        rawEnvelope: null,
        encrypted: false,
        encryptionEnabled: false,
        source: 'default',
        dirty: false
      };
    }

    return {
      data: {
        meta: {
          familyName: 'Gia Phả Dòng Họ',
          originPlace: '',
          phaKy: '',
          rootId: '',
          viewerPasscode: '',
          updatedAt: new Date().toISOString(),
          version: 1
        },
        members: {},
        unions: []
      },
      rawEnvelope: null,
      encrypted: false,
      encryptionEnabled: false,
      source: 'empty',
      dirty: false
    };
  }

  async function saveDraft(data, isDirty, encEnabled) {
    const flag = isDirty === undefined ? true : !!isDirty;
    if (data && isPlainData(data)) {
      await idbSet(DRAFT_KEY, data);
    }
    await idbSet(DIRTY_KEY, flag);
    if (encEnabled !== undefined) {
      await idbSet(ENC_ENABLED_KEY, !!encEnabled);
    }
  }

  async function saveRawCache(rawPayload) {
    await idbSet(RAW_CACHE_KEY, rawPayload);
    if (isEncryptedEnvelope(rawPayload)) {
      await idbDel(DRAFT_KEY);
      await idbSet(ENC_ENABLED_KEY, true);
    }
  }

  async function clearDraftDirty() {
    await idbSet(DIRTY_KEY, false);
  }

  async function resetLocalDraft() {
    await idbDel(DRAFT_KEY);
    await idbDel(DIRTY_KEY);
    await idbDel(ENC_ENABLED_KEY);
  }

  function getGitHubConfig() {
    try {
      const raw = localStorage.getItem(LS_GH_CONFIG);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function setGitHubConfig(cfg) {
    try {
      if (!cfg) localStorage.removeItem(LS_GH_CONFIG);
      else localStorage.setItem(LS_GH_CONFIG, JSON.stringify(cfg));
    } catch (e) {}
  }

  function clearGitHubConfig() {
    try {
      localStorage.removeItem(LS_GH_CONFIG);
      localStorage.removeItem(LS_ADMIN_MODE);
    } catch (e) {}
  }

  function isPasscodeVerified(passcode) {
    if (!passcode) return true;
    try {
      return localStorage.getItem(LS_PASSCODE_OK) === passcode;
    } catch (e) {
      return false;
    }
  }

  function setPasscodeVerified(passcode) {
    try {
      if (!passcode) localStorage.removeItem(LS_PASSCODE_OK);
      else localStorage.setItem(LS_PASSCODE_OK, passcode);
    } catch (e) {}
  }

  function getSavedPasscode() {
    try {
      return localStorage.getItem(LS_E2E_PASSCODE) || '';
    } catch (e) {
      return '';
    }
  }

  function setSavedPasscode(code) {
    try {
      if (!code) localStorage.removeItem(LS_E2E_PASSCODE);
      else localStorage.setItem(LS_E2E_PASSCODE, String(code));
    } catch (e) {}
  }

  function clearSavedPasscode() {
    try {
      localStorage.removeItem(LS_E2E_PASSCODE);
    } catch (e) {}
  }

  function getFontScale() {
    try {
      const v = parseFloat(localStorage.getItem(LS_FONT_SCALE));
      if (!isNaN(v) && v >= 0.85 && v <= 1.35) return v;
    } catch (e) {}
    return 1;
  }

  function setFontScale(scale) {
    try {
      localStorage.setItem(LS_FONT_SCALE, String(scale));
    } catch (e) {}
  }

  function getSavedAdminFlag() {
    try {
      return localStorage.getItem(LS_ADMIN_MODE) === '1';
    } catch (e) {
      return false;
    }
  }

  const LS_ME_ID = 'giapha_me_id';
  const LS_ZALO_SENDER = 'giapha_zalo_sender';
  const LS_INSTALL_DISMISSED = 'giapha_install_dismissed';
  const BASELINE_META_KEY = 'baseline_meta';

  async function getBaselineMeta() {
    return (await idbGet(BASELINE_META_KEY)) || null;
  }

  async function setBaselineMeta(meta) {
    return idbSet(BASELINE_META_KEY, meta);
  }

  function getMeId() {
    try {
      return localStorage.getItem(LS_ME_ID) || '';
    } catch (e) {
      return '';
    }
  }

  function setMeId(id) {
    try {
      if (!id) localStorage.removeItem(LS_ME_ID);
      else localStorage.setItem(LS_ME_ID, String(id));
    } catch (e) {}
  }

  function getZaloSender() {
    try {
      const raw = localStorage.getItem(LS_ZALO_SENDER);
      return raw ? JSON.parse(raw) : { name: '', phone: '' };
    } catch (e) {
      return { name: '', phone: '' };
    }
  }

  function setZaloSender(obj) {
    try {
      localStorage.setItem(LS_ZALO_SENDER, JSON.stringify({ name: (obj && obj.name) || '', phone: (obj && obj.phone) || '' }));
    } catch (e) {}
  }

  function isInstallDismissed() {
    try {
      return localStorage.getItem(LS_INSTALL_DISMISSED) === '1';
    } catch (e) {
      return false;
    }
  }

  function setInstallDismissed() {
    try {
      localStorage.setItem(LS_INSTALL_DISMISSED, '1');
    } catch (e) {}
  }

  function setSavedAdminFlag(on) {
    try {
      if (on) localStorage.setItem(LS_ADMIN_MODE, '1');
      else localStorage.removeItem(LS_ADMIN_MODE);
    } catch (e) {}
  }

  GiaPha.storage = {
    loadInitialData,
    saveDraft,
    saveRawCache,
    clearDraftDirty,
    resetLocalDraft,
    getBaselineMeta,
    setBaselineMeta,
    getEmbeddedData,
    getGitHubConfig,
    setGitHubConfig,
    clearGitHubConfig,
    isPasscodeVerified,
    setPasscodeVerified,
    getSavedPasscode,
    setSavedPasscode,
    clearSavedPasscode,
    getMeId,
    setMeId,
    getZaloSender,
    setZaloSender,
    isInstallDismissed,
    setInstallDismissed,
    getFontScale,
    setFontScale,
    getSavedAdminFlag,
    setSavedAdminFlag,
    cloneData
  };
})(typeof window !== 'undefined' ? window : globalThis);
