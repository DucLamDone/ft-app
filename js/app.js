/* ============================================================================
 * js/app.js — Main Application Coordinator for Gia Phả PWA
 * Upgraded for both Owner/Admin safety & ergonomics and Viewer/Elderly UX.
 * ============================================================================ */
(function () {
  'use strict';
  const GiaPha = window.GiaPha;
  const { lunar, graph, storage, ics, modals, treeUtils, crypto } = GiaPha;
  const exp = GiaPha.export;
  const esc = modals.esc;

  const MAX_HISTORY = 30;
  const SS_UPCOMING_DISMISSED = 'giapha_upcoming_dismissed';

  const state = {
    data: null,
    baselineData: null,
    lastSyncedSha: null,
    history: [],
    future: [],
    activeView: 'tree', // 'tree' | 'book' | 'calendar' | 'phaky'
    calendarTab: 'upcoming', // 'upcoming' | 'year' | 'converter'
    calendarYear: new Date().getFullYear(),
    bookFilter: 'all', // 'all' | 'alive' | 'deceased' | 'gen:<n>'
    selectedId: null,
    meId: '',
    isAdmin: false,
    dirty: false,
    encryptionEnabled: false,
    passcode: '',
    rawEnvelope: null,
    source: 'remote',
    fontScale: 1,
    bookCollapsedGens: new Set(),
    treeCanvas: null,
    deferredInstallPrompt: null,
    unlocked: false
  };

  function normalizeVietnamese(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function applyFontScale(scale, showMsg) {
    state.fontScale = Math.max(0.85, Math.min(1.35, Math.round(scale * 100) / 100));
    document.documentElement.style.setProperty('--font-scale', String(state.fontScale));
    storage.setFontScale(state.fontScale);
    if (showMsg) {
      modals.showToast('Cỡ chữ: ' + Math.round(state.fontScale * 100) + '%');
    }
  }

  function pushHistorySnapshot() {
    if (!state.data) return;
    state.history.push(storage.cloneData(state.data));
    if (state.history.length > MAX_HISTORY) state.history.shift();
    state.future = [];
  }

  function updateUndoRedoButtons() {
    const undoBtn = document.getElementById('btn-undo');
    const redoBtn = document.getElementById('btn-redo');
    const discardBtn = document.getElementById('btn-discard-draft');
    if (undoBtn) undoBtn.disabled = state.history.length === 0;
    if (redoBtn) redoBtn.disabled = state.future.length === 0;
    if (discardBtn) discardBtn.classList.toggle('hidden', !state.dirty);
  }

  async function performUndo() {
    if (state.history.length === 0) return;
    state.future.push(storage.cloneData(state.data));
    state.data = state.history.pop();
    const diff = state.baselineData ? graph.diffData(state.baselineData, state.data) : null;
    state.dirty = diff ? diff.totalChanges > 0 : true;
    await storage.saveDraft(state.data, state.dirty, state.encryptionEnabled);
    updateHeaderAndBadges();
    renderAllViews({ keepTransform: true });
    if (state.selectedId && state.data.members[state.selectedId]) openMemberDrawer(state.selectedId);
    else closeMemberDrawer();
    modals.showToast(state.dirty ? 'Đã hoàn tác thao tác vừa rồi.' : 'Đã hoàn tác về bản gốc đã đồng bộ.');
  }

  async function performRedo() {
    if (state.future.length === 0) return;
    state.history.push(storage.cloneData(state.data));
    state.data = state.future.pop();
    const diff = state.baselineData ? graph.diffData(state.baselineData, state.data) : null;
    state.dirty = diff ? diff.totalChanges > 0 : true;
    await storage.saveDraft(state.data, state.dirty, state.encryptionEnabled);
    updateHeaderAndBadges();
    renderAllViews({ keepTransform: true });
    if (state.selectedId && state.data.members[state.selectedId]) openMemberDrawer(state.selectedId);
    else closeMemberDrawer();
    modals.showToast('Đã làm lại thao tác.');
  }

  function discardDraft() {
    modals.openConfirmModal({
      title: 'Hủy bản nháp chưa xuất bản?',
      messageHtml: 'Toàn bộ thay đổi chưa xuất bản sẽ bị xóa và ứng dụng sẽ tải lại dữ liệu gốc đã lưu.',
      confirmText: 'Hủy bản nháp',
      danger: true,
      onConfirm: async () => {
        await storage.resetLocalDraft();
        state.dirty = false;
        state.history = [];
        state.future = [];
        location.reload();
      }
    });
  }

  function getBaseShareUrl() {
    if (typeof location !== 'undefined' && location.protocol !== 'file:') {
      return location.href.split('#')[0].split('?')[0];
    }
    return 'https://ten-tai-khoan.github.io/gia-pha/';
  }

  function buildMemberShareUrl(id) {
    return getBaseShareUrl() + '?member=' + encodeURIComponent(id);
  }

  function buildBranchShareUrl(id) {
    return getBaseShareUrl() + '?branch=' + encodeURIComponent(id);
  }

  function updateEmptyTreeOverlay() {
    const overlay = document.getElementById('empty-tree-overlay');
    if (!overlay || !state.data) return;
    const isEmpty = Object.keys(state.data.members || {}).length === 0;
    overlay.classList.toggle('hidden', !isEmpty);
  }

  function updateUpcomingBannerAndBadge() {
    const banner = document.getElementById('upcoming-banner');
    const badges = document.querySelectorAll('.cal-badge');
    if (!state.data || !state.unlocked) {
      if (banner) banner.classList.add('hidden');
      badges.forEach((b) => b.classList.add('hidden'));
      return;
    }

    const events30 = lunar.getUpcomingEvents(state.data, 30, new Date());
    badges.forEach((b) => {
      if (events30.length > 0) {
        b.textContent = events30.length > 9 ? '9+' : String(events30.length);
        b.classList.remove('hidden');
      } else {
        b.classList.add('hidden');
      }
    });

    if (!banner) return;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(SS_UPCOMING_DISMISSED) === '1';
    } catch (e) {}

    if (dismissed || events30.length === 0) {
      banner.classList.add('hidden');
      return;
    }

    // Prioritize Giỗ within 14 days, else nearest upcoming event
    const urgentGio = events30.find((ev) => ev.type === 'gio' && ev.daysUntil <= 14);
    const ev = urgentGio || events30[0];
    const isGio = ev.type === 'gio';
    const dayTxt = ev.daysUntil === 0 ? 'hôm nay!' : ev.daysUntil === 1 ? 'ngày mai' : 'còn ' + ev.daysUntil + ' ngày';
    const label = isGio
      ? `🪔 <strong>Giỗ ${esc(ev.memberName)}</strong> (${esc(ev.lunarStr.replace(' Âm lịch', ' ÂL'))} → ${esc(ev.solarStr)}) — <strong>${dayTxt}</strong>`
      : `🎂 Sắp tới: <strong>Sinh nhật ${esc(ev.memberName)}</strong> (${esc(ev.solarStr)}) — <strong>${dayTxt}</strong>`;

    banner.innerHTML =
      `<div class="notice-strip-text">${label}</div>` +
      `<div class="notice-strip-actions">` +
      `<button type="button" class="btn btn-outline btn-sm" id="ub-open-cal" style="min-height:28px;padding:0 9px;font-size:0.78rem">Xem lịch</button>` +
      `<button type="button" class="notice-dismiss" id="ub-close" aria-label="Ẩn thông báo">✕</button>` +
      `</div>`;
    banner.classList.remove('hidden');

    document.getElementById('ub-open-cal').addEventListener('click', () => {
      state.calendarTab = 'upcoming';
      switchView('calendar');
    });
    document.getElementById('ub-close').addEventListener('click', () => {
      try { sessionStorage.setItem(SS_UPCOMING_DISMISSED, '1'); } catch (e) {}
      banner.classList.add('hidden');
    });
  }

  function updateDraftNoticeBanner() {
    const el = document.getElementById('draft-notice-banner');
    if (!el) return;
    if (!state.dirty || state.isAdmin) {
      el.classList.add('hidden');
      return;
    }
    el.innerHTML =
      `<div class="notice-strip-text">● Đang hiển thị bản nháp chưa xuất bản lưu trên trình duyệt này.</div>` +
      `<div class="notice-strip-actions">` +
      `<button type="button" class="btn btn-outline btn-sm" id="dn-open-admin" style="min-height:28px;padding:0 9px;font-size:0.78rem">Mở Quản trị</button>` +
      `<button type="button" class="btn btn-ghost btn-sm" id="dn-discard" style="min-height:28px;padding:0 8px;font-size:0.78rem">Hủy nháp</button>` +
      `</div>`;
    el.classList.remove('hidden');
    document.getElementById('dn-open-admin').addEventListener('click', toggleAdminLock);
    document.getElementById('dn-discard').addEventListener('click', discardDraft);
  }

  function updateInstallBanner() {
    const el = document.getElementById('install-banner');
    if (!el || !state.unlocked) return;
    const isStandalone =
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
    if (isStandalone || location.protocol === 'file:' || storage.isInstallDismissed()) {
      el.classList.add('hidden');
      return;
    }

    const ua = navigator.userAgent || '';
    const isInApp = /Zalo|FBAN|FBAV|Messenger/i.test(ua);
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;

    if (!isInApp && !isIOS && !state.deferredInstallPrompt) {
      el.classList.add('hidden');
      return;
    }

    const msg = isInApp
      ? 'Đang mở trong Zalo/FB — bấm <strong>⋯ → Mở bằng Safari/Chrome</strong> để cài App & tải lịch Giỗ.'
      : state.deferredInstallPrompt
      ? 'Cài <strong>Gia Phả</strong> vào màn hình chính để mở nhanh và xem offline!'
      : 'Cài như App trên iPhone: bấm <strong>Chia sẻ → Thêm vào MH chính</strong>.';

    el.innerHTML =
      `<div class="notice-strip-text">📲 ${msg}</div>` +
      `<div class="notice-strip-actions">` +
      `<button type="button" class="btn btn-outline btn-sm" id="ib-action" style="min-height:28px;padding:0 9px;font-size:0.78rem">${state.deferredInstallPrompt ? 'Cài App' : 'Xem hướng dẫn'}</button>` +
      `<button type="button" class="notice-dismiss" id="ib-close" aria-label="Đóng">✕</button>` +
      `</div>`;
    el.classList.remove('hidden');

    document.getElementById('ib-action').addEventListener('click', () => {
      if (state.deferredInstallPrompt) {
        triggerInstallPrompt();
      } else {
        openInstallGuide();
      }
    });
    document.getElementById('ib-close').addEventListener('click', () => {
      storage.setInstallDismissed();
      el.classList.add('hidden');
    });
  }

  async function triggerInstallPrompt() {
    if (!state.deferredInstallPrompt) {
      openInstallGuide();
      return;
    }
    const promptEv = state.deferredInstallPrompt;
    state.deferredInstallPrompt = null;
    try {
      await promptEv.prompt();
      await promptEv.userChoice;
    } catch (e) {}
    updateInstallBanner();
  }

  function openInstallGuide() {
    modals.openInstallGuideModal({
      deferredPrompt: state.deferredInstallPrompt,
      onPromptInstall: triggerInstallPrompt
    });
  }

  function updateHeaderAndBadges() {
    const meta = (state.data && state.data.meta) || {};
    document.title = meta.familyName || 'Gia Phả Dòng Họ';
    const titleEl = document.getElementById('brand-title');
    const subEl = document.getElementById('brand-subtitle');
    if (titleEl) titleEl.textContent = meta.familyName || 'Gia Phả Dòng Họ';
    if (subEl) subEl.textContent = meta.originPlace || 'Lưu giữ cội nguồn dòng tộc';

    const todayInfo = lunar.getTodayLunarInfo(new Date());
    const pill = document.getElementById('today-lunar-pill');
    if (pill) pill.textContent = 'Hôm nay: ' + todayInfo.solarStr + ' (' + todayInfo.lunar.day + '/' + todayInfo.lunar.month + ' ÂL)';
    const calSub = document.getElementById('calendar-today-sub');
    if (calSub) {
      calSub.textContent = `Hôm nay: ${todayInfo.weekday}, ${todayInfo.solarStr} (${todayInfo.lunarStr} — UTC+7).`;
    }

    const lockBtn = document.getElementById('btn-admin-lock');
    const relockBtn = document.getElementById('btn-relock');
    const lockIcon = document.getElementById('admin-lock-icon');
    const dirtyDot = document.getElementById('admin-dirty-dot');
    const adminBar = document.getElementById('admin-bar');
    const encBadge = document.getElementById('admin-enc-badge');
    const statusBadge = document.getElementById('admin-status-badge');

    const canRelock = Boolean(state.encryptionEnabled || (meta && meta.viewerPasscode));
    if (relockBtn) relockBtn.classList.toggle('hidden', !canRelock);
    if (encBadge) encBadge.classList.toggle('hidden', !state.encryptionEnabled);
    if (lockBtn) {
      lockBtn.classList.toggle('active', state.isAdmin);
      lockBtn.title = state.isAdmin ? 'Chế độ Quản trị (Đang mở)' : 'Mở chế độ Quản trị (Admin)';
    }
    if (lockIcon) {
      lockIcon.innerHTML = state.isAdmin
        ? '<rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
        : '<rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
    }
    if (dirtyDot) dirtyDot.classList.toggle('hidden', !state.dirty);
    if (adminBar) adminBar.classList.toggle('hidden', !state.isAdmin);
    if (statusBadge) {
      statusBadge.classList.toggle('dirty', state.dirty);
      if (state.dirty && state.baselineData) {
        const diff = graph.diffData(state.baselineData, state.data);
        statusBadge.textContent = diff.totalChanges > 0
          ? `● ${diff.totalChanges} thay đổi chưa xuất bản`
          : '● Có thay đổi chưa xuất bản';
      } else {
        statusBadge.textContent = state.dirty ? '● Có thay đổi chưa xuất bản' : '✓ Đã đồng bộ';
      }
    }

    const branchPill = document.getElementById('branch-filter-pill');
    const branchLabel = document.getElementById('branch-filter-label');
    if (branchPill && state.treeCanvas) {
      const bId = state.treeCanvas.branchRootId;
      if (bId && state.data && state.data.members[bId]) {
        branchPill.classList.remove('hidden');
        branchLabel.textContent = 'Nhánh: ' + state.data.members[bId].fullName;
      } else {
        branchPill.classList.add('hidden');
      }
    }

    updateUndoRedoButtons();
    updateEmptyTreeOverlay();
    updateDraftNoticeBanner();
    updateUpcomingBannerAndBadge();
  }

  async function markDirtyAndSave(opts) {
    state.dirty = true;
    await storage.saveDraft(state.data, true, state.encryptionEnabled);
    updateHeaderAndBadges();
    renderAllViews({ keepTransform: true });
    if (!(opts && opts.skipDrawerRefresh) && state.selectedId && state.data.members[state.selectedId]) {
      openMemberDrawer(state.selectedId);
    }
  }

  function mutateData(fn, opts) {
    pushHistorySnapshot();
    const res = fn();
    markDirtyAndSave(opts);
    return res;
  }

  function switchView(view) {
    state.activeView = view;
    document.querySelectorAll('[data-view-btn]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view-btn') === view);
    });
    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== 'view-' + view);
    });
    const treeTools = document.getElementById('tree-only-toolbar');
    if (treeTools) treeTools.classList.toggle('hidden', view !== 'tree');

    if (view === 'tree' && state.treeCanvas) {
      setTimeout(() => state.treeCanvas.render(), 20);
    } else if (view === 'book') {
      renderBookView();
    } else if (view === 'calendar') {
      renderCalendarView();
    } else if (view === 'phaky') {
      renderPhakyView();
    }
  }

  function renderAllViews(opts) {
    const o = opts || {};
    if (state.treeCanvas) {
      state.treeCanvas.setData(state.data, { fit: !o.keepTransform });
      state.treeCanvas.setSelected(state.selectedId);
    }
    renderBookView();
    renderCalendarView();
    renderPhakyView();
    updateHeaderAndBadges();
  }

  // --- Sổ Gia Phả (List View with Generation Filter Chips) ---
  function renderBookView() {
    const container = document.getElementById('book-content');
    const filterBar = document.getElementById('book-filter-bar');
    if (!container || !state.data) return;

    const gens = graph.computeGenerations(state.data);
    const allGroups = {};
    const allOrphans = [];

    Object.values(state.data.members || {}).forEach((m) => {
      const g = gens[m.id];
      if (g) {
        if (!allGroups[g]) allGroups[g] = [];
        allGroups[g].push(m);
      } else {
        allOrphans.push(m);
      }
    });

    const genNums = Object.keys(allGroups)
      .map(Number)
      .sort((a, b) => a - b);

    // Filter chips
    if (filterBar) {
      const chips = [
        { key: 'all', label: 'Tất cả' },
        ...genNums.map((g) => ({ key: 'gen:' + g, label: 'Đời ' + g + ' (' + allGroups[g].length + ')' })),
        { key: 'alive', label: 'Còn sống' },
        { key: 'deceased', label: 'Đã khuất' }
      ];
      filterBar.innerHTML = chips
        .map(
          (c) =>
            `<button type="button" class="filter-chip ${state.bookFilter === c.key ? 'active' : ''}" data-book-filter="${esc(c.key)}">${esc(c.label)}</button>`
        )
        .join('');
      filterBar.querySelectorAll('[data-book-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.bookFilter = btn.getAttribute('data-book-filter');
          renderBookView();
        });
      });
    }

    const passesFilter = (m, g) => {
      if (state.bookFilter === 'all') return true;
      if (state.bookFilter === 'alive') return !m.isDeceased;
      if (state.bookFilter === 'deceased') return Boolean(m.isDeceased);
      if (state.bookFilter.startsWith('gen:')) {
        return g === parseInt(state.bookFilter.slice(4), 10);
      }
      return true;
    };

    const toggleAllBtn = document.getElementById('btn-book-toggle-all');
    if (toggleAllBtn) {
      const allCollapsed = genNums.length > 0 && genNums.every((g) => state.bookCollapsedGens.has(g));
      toggleAllBtn.textContent = allCollapsed ? 'Mở hết' : 'Thu gọn hết';
    }

    const buildMemberRow = (m) => {
      const avCls = m.gender === 'F' ? 'female' : 'male';
      const avHtml = m.avatar
        ? `<img class="book-member-avatar ${avCls}" src="${m.avatar}" alt="${esc(m.fullName)}"/>`
        : `<div class="book-member-avatar ${avCls}">${esc(treeUtils.getInitials(m.fullName))}</div>`;
      const parentUnion = graph.getParentUnion(state.data, m.id);
      let relNote = '';
      if (parentUnion && state.data.members[parentUnion.mainMemberId]) {
        const father = state.data.members[parentUnion.mainMemberId].fullName;
        const mother = parentUnion.spouseId && state.data.members[parentUnion.spouseId]
          ? ' & ' + state.data.members[parentUnion.spouseId].fullName
          : '';
        relNote = 'Con của ' + father + mother;
      } else {
        const asSp = graph.getUnionsAsSpouse(state.data, m.id);
        if (asSp.length > 0 && state.data.members[asSp[0].mainMemberId]) {
          const mp = state.data.members[asSp[0].mainMemberId];
          relNote = (mp.gender === 'F' ? 'Chồng' : asSp[0].label || 'Vợ') + ' của ' + mp.fullName;
        }
      }

      const tagsHtml = (m.tags || [])
        .map((t) => `<span class="badge badge-tag">${esc(t)}</span>`)
        .join('');

      const ageInfo = lunar.computeAgeInfo(m);
      const birthInfo = lunar.getBirthLunarInfo(m);
      let lifePart = '';
      if (m.isDeceased) {
        lifePart = treeUtils.formatYearSpan(m) + (ageInfo ? ' (' + ageInfo.short + ')' : '');
        if (m.deathLunar) lifePart += ' • Giỗ ' + m.deathLunar;
      } else {
        lifePart = m.birthSolar ? 'Sinh ' + m.birthSolar : (m.birthLunar ? 'Sinh ' + m.birthLunar : 'Còn sống');
        const extra = [ageInfo ? ageInfo.short : '', birthInfo ? birthInfo.canChi : ''].filter(Boolean).join(' • ');
        if (extra) lifePart += ' (' + extra + ')';
      }

      return (
        `<div class="book-member-row" data-book-id="${esc(m.id)}">` +
        avHtml +
        `<div class="book-member-body">` +
        `<div class="book-member-name"><span>${esc(m.fullName)}</span>` +
        (m.alias ? `<span style="font-weight:400;font-style:italic;color:var(--ink-muted);font-size:0.86rem">(${esc(m.alias)})</span>` : '') +
        (m.isDeceased ? `<span class="badge badge-deceased">Đã khuất</span>` : '') +
        tagsHtml +
        `</div>` +
        `<div class="book-member-info">${[lifePart, relNote].filter(Boolean).map(esc).join(' • ')}</div>` +
        `</div>` +
        `<span style="color:var(--ink-soft);font-size:1.1rem">›</span>` +
        `</div>`
      );
    };

    let html = '';
    genNums.forEach((g) => {
      const list = allGroups[g].filter((m) => passesFilter(m, g));
      if (list.length === 0) return;
      const collapsed = state.bookCollapsedGens.has(g) && state.bookFilter === 'all';
      html +=
        `<div class="book-gen-group">` +
        `<button type="button" class="book-gen-header" data-gen-toggle="${g}">` +
        `<span>Đời thứ ${g}${g === 1 ? ' (Cụ Tổ)' : ''} — ${list.length} người</span>` +
        `<span>${collapsed ? '▸ Mở rộng' : '▾ Thu gọn'}</span>` +
        `</button>` +
        (collapsed ? '' : `<div class="book-member-list">${list.map(buildMemberRow).join('')}</div>`) +
        `</div>`;
    });

    const filteredOrphans = allOrphans.filter((m) => passesFilter(m, 0));
    if (filteredOrphans.length > 0 && !state.bookFilter.startsWith('gen:')) {
      html +=
        `<div class="book-gen-group">` +
        `<div class="book-gen-header"><span>Thành viên chưa nối nhánh — ${filteredOrphans.length} người</span></div>` +
        `<div class="book-member-list">${filteredOrphans.map(buildMemberRow).join('')}</div>` +
        `</div>`;
    }

    container.innerHTML = html || `<div class="alert-box alert-info">Không có thành viên phù hợp bộ lọc.</div>`;

    container.querySelectorAll('[data-gen-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = parseInt(btn.getAttribute('data-gen-toggle'), 10);
        if (state.bookCollapsedGens.has(g)) state.bookCollapsedGens.delete(g);
        else state.bookCollapsedGens.add(g);
        renderBookView();
      });
    });

    container.querySelectorAll('[data-book-id]').forEach((row) => {
      row.addEventListener('click', () => selectMember(row.getAttribute('data-book-id')));
    });
  }

  // --- Calendar View (Upcoming 60d + Full Year + Offline Lunar Converter) ---
  function renderConverter(container) {
    const now = new Date();
    const curL = lunar.convertSolar2Lunar(now.getDate(), now.getMonth() + 1, now.getFullYear());
    container.innerHTML =
      `<div class="converter-card">` +
      `<div class="form-group" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">` +
      `<div class="segmented-tabs">` +
      `<button type="button" class="seg-btn active" id="cv-dir-s2l">Dương → Âm</button>` +
      `<button type="button" class="seg-btn" id="cv-dir-l2s">Âm → Dương</button>` +
      `</div>` +
      `<button type="button" class="btn btn-outline btn-sm" id="cv-today">Hôm nay</button>` +
      `</div>` +
      `<div class="form-row" style="grid-template-columns:1fr 1fr 1.2fr">` +
      `<div class="form-group"><label class="form-label" for="cv-day">Ngày</label><input class="form-input" id="cv-day" type="number" inputmode="numeric" min="1" max="31" value="${now.getDate()}"/></div>` +
      `<div class="form-group"><label class="form-label" for="cv-month">Tháng</label><input class="form-input" id="cv-month" type="number" inputmode="numeric" min="1" max="12" value="${now.getMonth() + 1}"/></div>` +
      `<div class="form-group"><label class="form-label" for="cv-year">Năm</label><input class="form-input" id="cv-year" type="number" inputmode="numeric" min="1900" max="2100" value="${now.getFullYear()}"/></div>` +
      `</div>` +
      `<div id="cv-leap-wrap" class="form-group hidden">` +
      `<label class="checkbox-row" style="font-size:0.88rem"><input type="checkbox" id="cv-leap"/> <span id="cv-leap-label">Tháng nhuận</span></label>` +
      `</div>` +
      `<div id="cv-output"></div>` +
      `</div>`;

    let dir = 's2l';
    const dEl = document.getElementById('cv-day');
    const mEl = document.getElementById('cv-month');
    const yEl = document.getElementById('cv-year');
    const leapWrap = document.getElementById('cv-leap-wrap');
    const leapChk = document.getElementById('cv-leap');
    const leapLbl = document.getElementById('cv-leap-label');
    const out = document.getElementById('cv-output');
    const btnS2L = document.getElementById('cv-dir-s2l');
    const btnL2S = document.getElementById('cv-dir-l2s');

    const updateLeapVisibility = () => {
      if (dir !== 'l2s') {
        leapWrap.classList.add('hidden');
        leapChk.checked = false;
        return;
      }
      const yr = parseInt(yEl.value, 10);
      const mo = parseInt(mEl.value, 10);
      const lm = yr >= 1900 && yr <= 2100 ? lunar.getLeapMonthOfYear(yr) : 0;
      if (lm > 0 && lm === mo) {
        leapWrap.classList.remove('hidden');
        leapLbl.textContent = `Tháng ${lm} nhuận (năm ${lunar.getCanChiYear(yr)})`;
      } else {
        leapWrap.classList.add('hidden');
        leapChk.checked = false;
      }
    };

    const compute = () => {
      updateLeapVisibility();
      const d = parseInt(dEl.value, 10);
      const m = parseInt(mEl.value, 10);
      const y = parseInt(yEl.value, 10);
      if (!d || !m || !y || y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
        out.innerHTML = `<div class="alert-box alert-warn" style="margin-top:8px">Vui lòng nhập ngày/tháng/năm hợp lệ (1900–2100).</div>`;
        return;
      }
      if (dir === 's2l') {
        const dt = new Date(y, m - 1, d);
        if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
          out.innerHTML = `<div class="alert-box alert-danger" style="margin-top:8px">Ngày Dương lịch không tồn tại.</div>`;
          return;
        }
        const l = lunar.convertSolar2Lunar(d, m, y);
        const wd = lunar.getWeekdayVN(dt);
        const animal = lunar.getZodiacAnimal(l.year);
        out.innerHTML =
          `<div class="converter-result">` +
          `<div class="converter-result-sub">${esc(wd)}, ngày ${lunar.formatSolar(d, m, y)} Dương lịch</div>` +
          `<div class="converter-result-main">${lunar.pad2(l.day)}/${lunar.pad2(l.month)}${l.leap ? ' (nhuận)' : ''} Âm lịch</div>` +
          `<div class="converter-result-sub">Năm <strong>${esc(l.canChiYear)}</strong> (${esc(animal)}) • ${l.year}</div>` +
          `</div>`;
      } else {
        const s = lunar.convertLunar2Solar(d, m, y, leapChk.checked ? 1 : 0);
        if (!s || !s.valid) {
          out.innerHTML = `<div class="alert-box alert-danger" style="margin-top:8px">Ngày Âm lịch không tồn tại (kiểm tra tháng nhuận).</div>`;
          return;
        }
        const dt = new Date(s.year, s.month - 1, s.day);
        const wd = lunar.getWeekdayVN(dt);
        const cc = lunar.getCanChiYear(y);
        const animal = lunar.getZodiacAnimal(y);
        out.innerHTML =
          `<div class="converter-result">` +
          `<div class="converter-result-sub">${lunar.pad2(s.adjustedDay)}/${lunar.pad2(m)}${leapChk.checked ? ' (nhuận)' : ''} năm ${esc(cc)} (${esc(animal)})</div>` +
          `<div class="converter-result-main">${esc(wd)}, ${lunar.formatSolar(s.day, s.month, s.year)}</div>` +
          `<div class="converter-result-sub">Dương lịch (UTC+7)${s.fellBack ? ' • Lưu ý: tháng Âm này chỉ có 29 ngày' : ''}</div>` +
          `</div>`;
      }
    };

    btnS2L.addEventListener('click', () => {
      dir = 's2l';
      btnS2L.classList.add('active');
      btnL2S.classList.remove('active');
      compute();
    });
    btnL2S.addEventListener('click', () => {
      dir = 'l2s';
      btnL2S.classList.add('active');
      btnS2L.classList.remove('active');
      compute();
    });
    document.getElementById('cv-today').addEventListener('click', () => {
      const t = new Date();
      if (dir === 's2l') {
        dEl.value = t.getDate();
        mEl.value = t.getMonth() + 1;
        yEl.value = t.getFullYear();
      } else {
        dEl.value = curL.day;
        mEl.value = curL.month;
        yEl.value = curL.year;
        leapChk.checked = Boolean(curL.leap);
      }
      compute();
    });
    [dEl, mEl, yEl, leapChk].forEach((el) => el.addEventListener('input', compute));
    leapChk.addEventListener('change', compute);
    compute();
  }

  function renderCalendarView() {
    const container = document.getElementById('calendar-content');
    if (!container || !state.data) return;

    document.querySelectorAll('[data-cal-tab]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-cal-tab') === state.calendarTab);
    });

    if (state.calendarTab === 'converter') {
      renderConverter(container);
      return;
    }

    if (state.calendarTab === 'upcoming') {
      const events = lunar.getUpcomingEvents(state.data, 60, new Date());
      if (events.length === 0) {
        container.innerHTML = `<div class="alert-box alert-info">Không có ngày Giỗ hay Sinh nhật nào trong 60 ngày tới.</div>`;
        return;
      }
      container.innerHTML = events
        .map((ev) => {
          const d = ev.solarDate;
          const isGio = ev.type === 'gio';
          const countLabel =
            ev.daysUntil === 0
              ? 'Hôm nay!'
              : ev.daysUntil === 1
              ? 'Ngày mai'
              : 'Còn ' + ev.daysUntil + ' ngày';
          return (
            `<div class="event-card">` +
            `<div class="event-date-box ${isGio ? '' : 'birthday'}">` +
            `<div class="event-day">${lunar.pad2(d.getDate())}</div>` +
            `<div class="event-month">Th${d.getMonth() + 1}/${d.getFullYear()}</div>` +
            `</div>` +
            `<div class="event-body">` +
            `<div class="event-title" data-cal-member="${esc(ev.memberId)}">` +
            `${isGio ? '🪔 Giỗ ' : '🎂 Sinh nhật '}${esc(ev.memberName)}` +
            `</div>` +
            `<div class="event-sub">` +
            (isGio
              ? `${esc(ev.lunarStr)} → Dương lịch ${esc(ev.solarStr)}` + (ev.fellBack ? ' (tháng thiếu 29 ngày)' : '')
              : `Dương lịch ${esc(ev.solarStr)}` + (ev.age !== null ? ` • Tròn ${ev.age} tuổi` : '')) +
            `</div></div>` +
            `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">` +
            `<span class="event-countdown ${ev.daysUntil <= 14 ? 'soon' : ''}">${countLabel}</span>` +
            `<button type="button" class="btn btn-outline btn-sm" data-cal-ics="${esc(ev.memberId)}" title="Thêm vào Lịch điện thoại (.ics 10 năm)">+ .ics</button>` +
            `</div></div>`
          );
        })
        .join('');
    } else {
      const yr = state.calendarYear;
      const months = lunar.getAnnualCalendar(state.data, yr);
      let html =
        `<div style="display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:14px">` +
        `<button type="button" class="btn btn-outline btn-sm" id="cal-prev-yr">‹ ${yr - 1}</button>` +
        `<strong style="font-family:var(--font-serif);font-size:1.15rem;color:var(--crimson)">Năm ${yr}</strong>` +
        `<button type="button" class="btn btn-outline btn-sm" id="cal-next-yr">${yr + 1} ›</button>` +
        `</div><div class="year-grid">`;

      months.forEach((mo) => {
        html +=
          `<div class="month-card">` +
          `<div class="month-card-head"><span>Tháng ${mo.month}</span><span style="font-size:0.78rem;color:var(--ink-muted)">${mo.events.length} sự kiện</span></div>` +
          `<div class="month-card-body">`;
        if (mo.events.length === 0) {
          html += `<div style="color:var(--ink-soft);font-size:0.82rem;padding:4px 0">Không có ngày giỗ / sinh nhật</div>`;
        } else {
          html += mo.events
            .map(
              (ev) =>
                `<div class="month-event-row" data-cal-member="${esc(ev.memberId)}">` +
                `<span><strong>${lunar.pad2(ev.solarDay)}/${lunar.pad2(ev.solarMonth)}</strong> — ${ev.type === 'gio' ? '🪔 Giỗ ' : '🎂 '}${esc(ev.memberName)}</span>` +
                `<span style="font-size:0.75rem;color:var(--ink-muted)">${ev.type === 'gio' ? esc(ev.lunarStr) : ev.age !== null ? ev.age + 't' : ''}</span>` +
                `</div>`
            )
            .join('');
        }
        html += `</div></div>`;
      });
      html += `</div>`;
      container.innerHTML = html;

      document.getElementById('cal-prev-yr').addEventListener('click', () => {
        state.calendarYear -= 1;
        renderCalendarView();
      });
      document.getElementById('cal-next-yr').addEventListener('click', () => {
        state.calendarYear += 1;
        renderCalendarView();
      });
    }

    container.querySelectorAll('[data-cal-member]').forEach((el) => {
      el.addEventListener('click', () => selectMember(el.getAttribute('data-cal-member')));
    });
    container.querySelectorAll('[data-cal-ics]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = state.data.members[btn.getAttribute('data-cal-ics')];
        if (!m) return;
        const content = ics.generateMemberICS(m, state.data.meta.familyName, { years: 10 });
        if (!content) {
          modals.showToast('Thành viên chưa có đủ ngày/tháng để tạo file .ics.', 'error');
          return;
        }
        ics.downloadICS(content, (m.isDeceased ? 'gio-' : 'sinhnhat-') + m.id + '.ics');
        modals.showToast('Đã tải file .ics 10 năm! Trên iPhone bấm "Thêm tất cả" để lưu vào Lịch.', 'success');
      });
    });
  }

  // --- Phả ký & Thống kê View ---
  function renderPhakyView() {
    const container = document.getElementById('phaky-content');
    if (!container || !state.data) return;
    const meta = state.data.meta || {};
    const stats = graph.computeStats(state.data);
    const maxCount = Math.max(1, ...Object.values(stats.genCounts));

    const genBars = Object.keys(stats.genCounts)
      .map(Number)
      .sort((a, b) => a - b)
      .map((g) => {
        const c = stats.genCounts[g];
        const pct = Math.round((c / maxCount) * 100);
        return (
          `<div class="gen-bar-row">` +
          `<div class="gen-bar-label">Đời ${g}</div>` +
          `<div class="gen-bar-track"><div class="gen-bar-fill" style="width:${pct}%"></div></div>` +
          `<div class="gen-bar-val">${c} người</div>` +
          `</div>`
        );
      })
      .join('');

    const updatedLabel = meta.updatedAt
      ? new Date(meta.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
      : '';

    container.innerHTML =
      `<div class="stats-grid">` +
      `<div class="stat-tile"><div class="stat-num">${stats.generations}</div><div class="stat-label">Tổng số Đời</div></div>` +
      `<div class="stat-tile"><div class="stat-num">${stats.total}</div><div class="stat-label">Tổng thành viên</div></div>` +
      `<div class="stat-tile"><div class="stat-num">${stats.male} / ${stats.female}</div><div class="stat-label">Nam / Nữ</div></div>` +
      `<div class="stat-tile"><div class="stat-num">${stats.alive} / ${stats.deceased}</div><div class="stat-label">Còn sống / Đã khuất</div></div>` +
      `</div>` +
      `<div class="phaky-card">` +
      `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">` +
      `<div><h2 class="phaky-title">${esc(meta.familyName || 'Phả Ký Dòng Họ')}</h2>` +
      (meta.originPlace ? `<div class="phaky-origin">Quê quán: ${esc(meta.originPlace)}</div>` : '') +
      `</div>` +
      (state.isAdmin ? `<button type="button" class="btn btn-outline btn-sm" id="btn-edit-phaky">Sửa Phả ký</button>` : '') +
      `</div>` +
      `<div class="phaky-body">${esc(meta.phaKy || 'Chưa có nội dung Phả ký.')}</div>` +
      (updatedLabel ? `<div style="margin-top:16px;font-size:0.78rem;color:var(--ink-soft)">Cập nhật lần cuối: ${esc(updatedLabel)} • Phiên bản ${meta.version || 1}</div>` : '') +
      `</div>` +
      `<div class="phaky-card">` +
      `<h3 style="margin:0 0 12px;font-family:var(--font-serif);color:var(--crimson)">Phân bổ thành viên theo từng Đời</h3>` +
      (genBars || '<div style="color:var(--ink-muted)">Chưa có dữ liệu.</div>') +
      `</div>`;

    const editBtn = document.getElementById('btn-edit-phaky');
    if (editBtn) editBtn.addEventListener('click', () => openFamilySettings());
  }

  // --- Member Selection & Detail Drawer / Bottom Sheet ---
  function selectMember(id) {
    if (!id || !state.data.members[id]) return;
    state.selectedId = id;
    if (state.treeCanvas) state.treeCanvas.setSelected(id);
    if (typeof history !== 'undefined' && history.replaceState && location.protocol !== 'file:') {
      try {
        history.replaceState(null, '', '?member=' + encodeURIComponent(id));
      } catch (e) {}
    }
    openMemberDrawer(id);
  }

  function closeMemberDrawer() {
    document.getElementById('member-drawer').classList.remove('open');
    document.getElementById('drawer-backdrop').classList.remove('open');
    state.selectedId = null;
    if (state.treeCanvas) state.treeCanvas.setSelected(null);
    if (typeof history !== 'undefined' && history.replaceState && location.protocol !== 'file:' && location.search.includes('member=')) {
      try {
        history.replaceState(null, '', location.pathname);
      } catch (e) {}
    }
  }

  function openMemberDrawer(id) {
    const m = state.data.members[id];
    if (!m) return;
    const gens = graph.computeGenerations(state.data);
    const gen = gens[id];
    const isRoot = state.data.meta.rootId === id;
    const isMe = state.meId === id;

    const drawer = document.getElementById('member-drawer');
    const backdrop = document.getElementById('drawer-backdrop');
    const content = document.getElementById('drawer-content');

    const avHtml = m.avatar
      ? `<img class="drawer-avatar" src="${m.avatar}" alt="${esc(m.fullName)}"/>`
      : `<div class="drawer-avatar" style="color:${m.gender === 'F' ? 'var(--female-accent)' : 'var(--male-accent)'}">${esc(treeUtils.getInitials(m.fullName))}</div>`;

    const tagsHtml = (m.tags || []).map((t) => `<span class="badge badge-tag">${esc(t)}</span>`).join(' ');

    // Cultural Age (Hưởng thọ / Hưởng dương) & Zodiac (Can Chi + Con Giáp)
    const ageInfo = lunar.computeAgeInfo(m);
    const birthLunarInfo = lunar.getBirthLunarInfo(m);

    // Upcoming Giỗ row for deceased
    let nextGioStr = '';
    if (m.isDeceased) {
      let lp = lunar.parseLunarDate(m.deathLunar);
      if ((!lp || !lp.day || !lp.month) && m.deathSolar) {
        const sp = lunar.parseSolarDate(m.deathSolar);
        if (sp && sp.day && sp.month && sp.year) {
          const conv = lunar.convertSolar2Lunar(sp.day, sp.month, sp.year);
          lp = { day: conv.day, month: conv.month };
        }
      }
      if (lp && lp.day && lp.month) {
        const occ = lunar.getNextLunarOccurrences(lp.day, lp.month, 1, new Date())[0];
        if (occ) {
          const days = lunar.diffDays(occ.solarDate, lunar.stripTime(new Date()));
          nextGioStr = lunar.formatSolar(occ.solarDay, occ.solarMonth, occ.solarYear) + (days === 0 ? ' (hôm nay!)' : days === 1 ? ' (ngày mai)' : ' (còn ' + days + ' ngày)');
        }
      }
    }

    // Automatic "Bạn gọi là..." pill if viewer pinned "Tôi là ai?"
    let meKinshipHtml = '';
    if (state.meId && state.data.members[state.meId] && !isMe) {
      const kin = graph.computeKinship(state.data, state.meId, id);
      if (kin) {
        meKinshipHtml =
          `<div class="me-kinship-pill">` +
          `<span>🤝 Bạn gọi là: <strong>${esc(kin.aCallsB)}</strong> &nbsp;•&nbsp; Gọi bạn là: <strong>${esc(kin.bCallsA)}</strong></span>` +
          `</div>`;
      }
    }

    // Relationships (with Admin child reorder controls & Union Manager modal)
    const pu = graph.getParentUnion(state.data, id);
    const parentsHtml = [];
    if (pu) {
      const mainParentUnions = pu.mainMemberId ? graph.getUnionsAsMain(state.data, pu.mainMemberId) : [];
      if (pu.mainMemberId && state.data.members[pu.mainMemberId]) {
        const p1 = state.data.members[pu.mainMemberId];
        parentsHtml.push(`<button type="button" class="rel-chip" data-jump="${esc(pu.mainMemberId)}">${p1.gender === 'F' ? 'Mẹ' : 'Cha'}: ${esc(p1.fullName)}</button>`);
      }
      if (pu.spouseId && state.data.members[pu.spouseId]) {
        const p2 = state.data.members[pu.spouseId];
        const branchNote = mainParentUnions.length >= 2 && pu.label ? ` (${pu.label})` : '';
        parentsHtml.push(`<button type="button" class="rel-chip" data-jump="${esc(pu.spouseId)}">${p2.gender === 'F' ? 'Mẹ' : 'Cha'}: ${esc(p2.fullName)}${esc(branchNote)}</button>`);
      }
    }

    const asMainUnions = graph.getUnionsAsMain(state.data, id);
    const asSpouseUnions = graph.getUnionsAsSpouse(state.data, id);
    const spousesHtml = [];
    const childrenHtml = [];

    asMainUnions.forEach((u) => {
      if (u.spouseId && state.data.members[u.spouseId]) {
        const sp = state.data.members[u.spouseId];
        spousesHtml.push(
          `<span class="rel-chip" data-jump="${esc(sp.id)}">${esc(u.label || (sp.gender === 'F' ? 'Vợ' : 'Chồng'))}: ${esc(sp.fullName)}` +
          (state.isAdmin ? ` <button type="button" data-edit-union="${esc(u.id)}" title="Quản lý nhánh hôn nhân" style="color:var(--crimson);font-weight:700;padding-left:4px">✎</button>` : '') +
          `</span>`
        );
      }
      const validKids = (u.childrenIds || []).filter((cid) => state.data.members[cid]);
      validKids.forEach((cid, kIdx) => {
        const lbl = asMainUnions.length >= 2 && u.label ? ` (${u.label})` : '';
        if (state.isAdmin && validKids.length >= 2) {
          childrenHtml.push(
            `<span class="child-chip-row">` +
            `<button type="button" data-jump="${esc(cid)}" style="font-weight:600;margin-right:4px">${esc(state.data.members[cid].fullName)}${esc(lbl)}</button>` +
            `<button type="button" class="reorder-mini" data-reorder-u="${esc(u.id)}" data-reorder-c="${esc(cid)}" data-reorder-d="-1" title="Đưa lên trước (con lớn)" ${kIdx === 0 ? 'disabled' : ''}>◀</button>` +
            `<button type="button" class="reorder-mini" data-reorder-u="${esc(u.id)}" data-reorder-c="${esc(cid)}" data-reorder-d="1" title="Đưa ra sau (con nhỏ)" ${kIdx === validKids.length - 1 ? 'disabled' : ''}>▶</button>` +
            `</span>`
          );
        } else {
          childrenHtml.push(`<button type="button" class="rel-chip" data-jump="${esc(cid)}">${esc(state.data.members[cid].fullName)}${esc(lbl)}</button>`);
        }
      });
    });

    asSpouseUnions.forEach((u) => {
      if (u.mainMemberId && state.data.members[u.mainMemberId]) {
        const mp = state.data.members[u.mainMemberId];
        spousesHtml.push(`<button type="button" class="rel-chip" data-jump="${esc(u.mainMemberId)}">${mp.gender === 'F' ? 'Vợ' : 'Chồng'}: ${esc(mp.fullName)}</button>`);
      }
      (u.childrenIds || []).forEach((cid) => {
        if (state.data.members[cid]) {
          childrenHtml.push(`<button type="button" class="rel-chip" data-jump="${esc(cid)}">${esc(state.data.members[cid].fullName)}</button>`);
        }
      });
    });

    const hasIcsDate = m.isDeceased
      ? !!(lunar.parseLunarDate(m.deathLunar) || (m.deathSolar && lunar.parseSolarDate(m.deathSolar)))
      : !!(m.birthSolar && lunar.parseSolarDate(m.birthSolar) && lunar.parseSolarDate(m.birthSolar).day);

    content.innerHTML =
      `<div class="drawer-header">` +
      `<div class="drawer-profile">${avHtml}` +
      `<div style="min-width:0">` +
      `<h2 class="drawer-name">${esc(m.fullName)}</h2>` +
      (m.alias ? `<div class="drawer-alias">${esc(m.alias)}</div>` : '') +
      `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">` +
      `<span class="badge badge-gen">${isRoot ? 'Cụ Tổ • Đời 1' : gen ? 'Đời ' + gen : 'Chưa nối nhánh'}</span>` +
      `<span class="badge ${m.isDeceased ? 'badge-deceased' : 'badge-alive'}">${m.isDeceased ? 'Đã khuất' : 'Còn sống'}</span>` +
      `<span class="badge badge-crimson">${m.gender === 'F' ? 'Nữ' : 'Nam'}</span>` +
      (ageInfo && m.isDeceased ? `<span class="badge badge-tag">${esc(ageInfo.label)}</span>` : '') +
      `</div></div></div>` +
      `<button type="button" class="drawer-close" id="drawer-close-btn" aria-label="Đóng">✕</button>` +
      `</div>` +
      `<div class="drawer-body">` +
      meKinshipHtml +
      (tagsHtml ? `<div class="detail-section" style="display:flex;flex-wrap:wrap;gap:5px">${tagsHtml}</div>` : '') +
      `<div class="detail-section"><h4 class="detail-section-title">Thông tin sinh - tử</h4><dl class="detail-kv">` +
      (birthLunarInfo ? `<dt>Tuổi âm / Giáp</dt><dd><strong>${esc(birthLunarInfo.label)}</strong></dd>` : '') +
      (ageInfo && !m.isDeceased ? `<dt>Tuổi hiện tại</dt><dd>${esc(ageInfo.label)}</dd>` : '') +
      (ageInfo && m.isDeceased ? `<dt>${ageInfo.age >= 60 ? 'Hưởng thọ' : 'Hưởng dương'}</dt><dd><strong>${ageInfo.age} tuổi</strong> (tuổi mụ)</dd>` : '') +
      `<dt>Sinh (DL)</dt><dd>${esc(m.birthSolar || 'Chưa rõ')}</dd>` +
      `<dt>Sinh (ÂL)</dt><dd>${esc(m.birthLunar || 'Chưa rõ')}</dd>` +
      (m.isDeceased
        ? `<dt>Mất (DL)</dt><dd>${esc(m.deathSolar || 'Chưa rõ')}</dd>` +
          `<dt>Ngày Giỗ (ÂL)</dt><dd><strong style="color:var(--crimson)">${esc(m.deathLunar || 'Chưa rõ')}</strong></dd>` +
          (nextGioStr ? `<dt>Giỗ sắp tới</dt><dd><strong>${esc(nextGioStr)}</strong></dd>` : '') +
          (m.tombLocation && m.tombLocation.address
            ? `<dt>An táng tại</dt><dd>${esc(m.tombLocation.address)}</dd>`
            : '')
        : '') +
      `</dl></div>` +
      (() => {
        const rawPhone = String(m.phone || '').trim();
        const cleanTel = rawPhone.replace(/[^\d+]/g, '');
        const memberZaloHref = modals.normalizeZaloHref ? modals.normalizeZaloHref(m.zalo) : '';
        const memberZaloPhone = modals.extractZaloPhone ? modals.extractZaloPhone(m.zalo) : '';
        const memberFbHref = modals.normalizeFacebookHref ? modals.normalizeFacebookHref(m.facebook) : '';
        if (!rawPhone && !memberZaloHref && !memberFbHref) return '';
        const fbLabel = (() => {
          const rawFb = String(m.facebook || '').trim();
          if (!rawFb) return '';
          if (/^https?:\/\//i.test(rawFb)) {
            const cleaned = rawFb.replace(/^https?:\/\/(?:www\.|m\.)?(?:facebook\.com|fb\.com)\/?/i, '').replace(/\/+$/, '');
            return cleaned && cleaned.length <= 32 ? cleaned : 'Trang cá nhân';
          }
          return rawFb.length <= 32 ? rawFb : 'Trang cá nhân';
        })();
        return (
          `<div class="detail-section"><h4 class="detail-section-title">Thông tin liên hệ</h4><dl class="detail-kv">` +
          (rawPhone ? `<dt>Điện thoại</dt><dd><a href="tel:${esc(cleanTel)}" style="color:var(--crimson);font-weight:600">${esc(rawPhone)}</a></dd>` : '') +
          (memberZaloHref ? `<dt>Zalo</dt><dd><a href="${esc(memberZaloHref)}" target="_blank" rel="noopener" style="color:var(--crimson);font-weight:600">${esc(memberZaloPhone || 'Mở trang Zalo')}</a></dd>` : '') +
          (memberFbHref ? `<dt>Facebook</dt><dd><a href="${esc(memberFbHref)}" target="_blank" rel="noopener" style="color:var(--crimson);font-weight:600">${esc(fbLabel || 'Trang cá nhân')}</a></dd>` : '') +
          `</dl><div class="action-grid" style="margin-top:8px">` +
          (cleanTel ? `<a class="btn btn-outline btn-sm" href="tel:${esc(cleanTel)}">📞 Gọi điện</a>` : '') +
          (cleanTel ? `<button type="button" class="btn btn-outline btn-sm" id="d-act-copy-phone">📋 Copy SĐT</button>` : '') +
          (memberZaloHref ? `<a class="btn btn-outline btn-sm" href="${esc(memberZaloHref)}" target="_blank" rel="noopener">💬 Zalo</a>` : '') +
          (memberFbHref ? `<a class="btn btn-outline btn-sm" href="${esc(memberFbHref)}" target="_blank" rel="noopener">📘 Facebook</a>` : '') +
          `</div></div>`
        );
      })() +
      (m.notes
        ? `<div class="detail-section"><h4 class="detail-section-title">Tiểu sử & Ghi chú</h4><div style="font-size:0.9rem;white-space:pre-line">${esc(m.notes)}</div></div>`
        : '') +
      (parentsHtml.length || spousesHtml.length || childrenHtml.length
        ? `<div class="detail-section"><h4 class="detail-section-title">Quan hệ gia đình</h4>` +
          (parentsHtml.length ? `<div style="margin-bottom:6px">${parentsHtml.join('')}</div>` : '') +
          (spousesHtml.length ? `<div style="margin-bottom:6px">${spousesHtml.join('')}</div>` : '') +
          (childrenHtml.length ? `<div><div style="font-size:0.78rem;color:var(--ink-muted);margin-bottom:4px">Con (${childrenHtml.length})${state.isAdmin && childrenHtml.length >= 2 ? ' — bấm ◀/▶ để sắp xếp thứ tự:' : ':'}</div>${childrenHtml.join('')}</div>` : '') +
          `</div>`
        : '') +
      `<div class="detail-section"><h4 class="detail-section-title">Tiện ích</h4><div class="action-grid">` +
      `<button type="button" class="btn ${isMe ? 'btn-gold' : 'btn-outline'} btn-sm" id="d-act-me">${isMe ? '✓ Đây là Tôi' : '👤 Đặt làm Tôi'}</button>` +
      `<button type="button" class="btn btn-outline btn-sm" id="d-act-share-member">🔗 Chia sẻ thẻ</button>` +
      (m.tombLocation && m.tombLocation.mapUrl
        ? `<a class="btn btn-outline btn-sm btn-full" href="${esc(m.tombLocation.mapUrl)}" target="_blank" rel="noopener">📍 Mở Google Maps chỉ đường phần mộ</a>`
        : '') +
      (m.albumUrl
        ? `<a class="btn btn-outline btn-sm btn-full" href="${esc(m.albumUrl)}" target="_blank" rel="noopener">🖼 Mở Album kỷ niệm (Photos / Drive)</a>`
        : '') +
      (hasIcsDate
        ? `<button type="button" class="btn btn-outline btn-sm btn-full" id="d-act-ics">📅 Thêm vào Lịch điện thoại (.ics 10 năm)</button>`
        : '') +
      `<button type="button" class="btn btn-outline btn-sm" id="d-act-branch">🌿 Chỉ xem nhánh này</button>` +
      `<button type="button" class="btn btn-outline btn-sm" id="d-act-kinship">🤝 Tra cứu vai vế</button>` +
      `<button type="button" class="btn btn-gold btn-sm btn-full" id="d-act-zalo">💬 Gửi thông tin bổ sung (Zalo)</button>` +
      `</div></div>` +
      (state.isAdmin
        ? `<div class="admin-box"><h4 class="detail-section-title" style="margin-top:0">Thao tác Quản trị (Admin)</h4>` +
          `<div class="action-grid">` +
          `<button type="button" class="btn btn-primary btn-sm" id="d-adm-edit">✎ Sửa thông tin</button>` +
          `<button type="button" class="btn btn-outline btn-sm" id="d-adm-spouse">+ Thêm Vợ / Chồng</button>` +
          `<button type="button" class="btn btn-outline btn-sm" id="d-adm-child">+ Thêm Con</button>` +
          `<button type="button" class="btn btn-outline btn-sm" id="d-adm-sibling">+ Thêm Anh/Chị/Em</button>` +
          (isRoot
            ? `<button type="button" class="btn btn-gold btn-sm btn-full" id="d-adm-addroot">⬆ + Thêm Tầng gốc (Đời trên)</button>`
            : '') +
          `<button type="button" class="btn btn-danger btn-sm btn-full" id="d-adm-del">🗑 Xóa thành viên này</button>` +
          `</div></div>`
        : '') +
      `<div class="drawer-id-foot">Mã tham chiếu: <code>${esc(m.id)}</code></div>` +
      `</div>`;

    backdrop.classList.add('open');
    drawer.classList.add('open');

    document.getElementById('drawer-close-btn').addEventListener('click', closeMemberDrawer);

    content.querySelectorAll('[data-jump]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-edit-union]') || e.target.closest('.reorder-mini')) return;
        const jid = el.getAttribute('data-jump');
        selectMember(jid);
        if (state.activeView === 'tree' && state.treeCanvas) state.treeCanvas.panToMember(jid, true);
      });
    });

    content.querySelectorAll('[data-edit-union]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const uId = btn.getAttribute('data-edit-union');
        const u = state.data.unions.find((x) => x.id === uId);
        if (!u) return;
        modals.openUnionEditModal({
          data: state.data,
          union: u,
          onRename: (lbl) => {
            mutateData(() => graph.updateUnionLabel(state.data, uId, lbl));
            modals.showToast('Đã cập nhật nhãn quan hệ.', 'success');
          },
          onReorder: (dir) => {
            mutateData(() => graph.reorderUnion(state.data, uId, dir));
            modals.showToast('Đã thay đổi thứ tự nhánh hôn nhân.', 'success');
          },
          onMoveChild: (cid, targetUId) => {
            mutateData(() => graph.moveChildToUnion(state.data, cid, targetUId));
            modals.showToast('Đã chuyển con sang nhánh hôn nhân mới.', 'success');
          }
        });
      });
    });

    content.querySelectorAll('.reorder-mini').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const uId = btn.getAttribute('data-reorder-u');
        const cId = btn.getAttribute('data-reorder-c');
        const dir = parseInt(btn.getAttribute('data-reorder-d'), 10);
        mutateData(() => graph.reorderChild(state.data, uId, cId, dir));
        modals.showToast('Đã cập nhật thứ tự con cái.');
      });
    });

    document.getElementById('d-act-me').addEventListener('click', () => {
      if (isMe) {
        state.meId = '';
        storage.setMeId('');
        modals.showToast('Đã bỏ ghim "Tôi".');
      } else {
        state.meId = id;
        storage.setMeId(id);
        modals.showToast('Đã đặt ' + m.fullName + ' làm "Tôi"! Khi xem người khác sẽ tự hiện cách xưng hô.', 'success');
      }
      openMemberDrawer(id);
    });

    document.getElementById('d-act-share-member').addEventListener('click', () => {
      modals.openQRModal({
        meta: state.data.meta,
        url: buildMemberShareUrl(id),
        label: m.fullName,
        passcode: state.encryptionEnabled ? state.passcode : ''
      });
    });

    const icsBtn = document.getElementById('d-act-ics');
    if (icsBtn) {
      icsBtn.addEventListener('click', () => {
        const cal = ics.generateMemberICS(m, state.data.meta.familyName, { years: 10 });
        if (!cal) {
          modals.showToast('Chưa đủ thông tin ngày/tháng để xuất .ics.', 'error');
          return;
        }
        ics.downloadICS(cal, (m.isDeceased ? 'gio-' : 'sinhnhat-') + m.id + '.ics');
        modals.showToast('Đã tạo file .ics 10 năm! Trên iPhone bấm "Thêm tất cả" để lưu vào Lịch.', 'success');
      });
    }

    document.getElementById('d-act-branch').addEventListener('click', () => {
      switchView('tree');
      if (state.treeCanvas) state.treeCanvas.setBranchFilter(id);
      updateHeaderAndBadges();
      closeMemberDrawer();
      modals.showToast('Đang lọc nhánh từ ' + m.fullName);
    });

    document.getElementById('d-act-kinship').addEventListener('click', () => {
      if (state.meId && state.meId !== id && state.data.members[state.meId]) {
        modals.openKinshipModal(state.data, state.meId, id);
      } else {
        modals.openKinshipModal(state.data, id);
      }
    });

    document.getElementById('d-act-zalo').addEventListener('click', () => {
      modals.openZaloSuggestionModal(m, state.data.meta.adminZalo);
    });

    const copyPhoneBtn = document.getElementById('d-act-copy-phone');
    if (copyPhoneBtn) {
      copyPhoneBtn.addEventListener('click', async () => {
        const phoneStr = String(m.phone || '').trim();
        if (!phoneStr) return;
        try {
          await navigator.clipboard.writeText(phoneStr);
        } catch (e) {
          const tmp = document.createElement('textarea');
          tmp.value = phoneStr;
          tmp.style.position = 'fixed';
          tmp.style.opacity = '0';
          document.body.appendChild(tmp);
          tmp.select();
          try {
            document.execCommand('copy');
          } catch (_) {}
          document.body.removeChild(tmp);
        }
        modals.showToast('Đã sao chép SĐT: ' + phoneStr, 'success');
      });
    }

    // Admin actions
    if (state.isAdmin) {
      document.getElementById('d-adm-edit').addEventListener('click', () => {
        modals.openMemberFormModal({
          mode: 'edit',
          member: m,
          data: state.data,
          onSubmit: (payload) => {
            mutateData(() => graph.updateMember(state.data, id, payload));
            modals.showToast('Đã cập nhật ' + payload.fullName, 'success');
          }
        });
      });

      document.getElementById('d-adm-spouse').addEventListener('click', () => {
        modals.openMemberFormModal({
          mode: 'spouse',
          targetMember: m,
          data: state.data,
          onSubmit: (payload, extra) => {
            const res = mutateData(() => graph.addSpouse(state.data, id, payload, extra.spouseLabel));
            modals.showToast('Đã thêm ' + (res.union.label || 'vợ/chồng') + ': ' + res.spouse.fullName, 'success');
          }
        });
      });

      document.getElementById('d-adm-child').addEventListener('click', () => {
        modals.openMemberFormModal({
          mode: 'child',
          targetMember: m,
          data: state.data,
          onSubmit: (payload, extra) => {
            try {
              const res = mutateData(() => graph.addChild(state.data, id, extra.unionId, payload));
              modals.showToast('Đã thêm con: ' + res.child.fullName + (extra.keepOpen ? ' — tiếp tục nhập người tiếp theo.' : ''), 'success');
            } catch (err) {
              modals.showToast(err.message, 'error');
            }
          }
        });
      });

      document.getElementById('d-adm-sibling').addEventListener('click', () => {
        if (!graph.getParentUnion(state.data, id)) {
          modals.showToast('Thành viên gốc chưa có cha/mẹ. Hãy dùng "+ Thêm Tầng gốc (Đời trên)".', 'error');
          return;
        }
        modals.openMemberFormModal({
          mode: 'sibling',
          targetMember: m,
          data: state.data,
          onSubmit: (payload, extra) => {
            try {
              const res = mutateData(() => graph.addSibling(state.data, id, payload));
              modals.showToast('Đã thêm anh/chị/em: ' + res.sibling.fullName + (extra.keepOpen ? ' — tiếp tục nhập.' : ''), 'success');
            } catch (err) {
              modals.showToast(err.message, 'error');
            }
          }
        });
      });

      const addRootBtn = document.getElementById('d-adm-addroot');
      if (addRootBtn) {
        addRootBtn.addEventListener('click', () => {
          modals.openAddRootModal(m, (father, mother) => {
            const res = mutateData(() => {
              const r = graph.addParentRoot(state.data, father, mother);
              state.selectedId = r.father.id;
              return r;
            });
            if (state.treeCanvas) state.treeCanvas.fitToScreen();
            modals.showToast('Đã thêm Tầng gốc mới (' + res.father.fullName + ')! Toàn cây tăng +1 Đời.', 'success');
          });
        });
      }

      document.getElementById('d-adm-del').addEventListener('click', () => {
        const subCount = Math.max(0, graph.getSubtreeMemberIds(state.data, id).size - 1);
        const warnText =
          subCount > 0 && !isRoot
            ? `<div class="alert-box alert-danger" style="margin-top:8px"><strong>Cảnh báo:</strong> Thành viên này đang có <strong>${subCount}</strong> người thuộc nhánh con cháu/vợ chồng bên dưới. Nếu xóa, các nhánh đó sẽ bị tách rời khỏi cây chính (có thể bấm <strong>↩ Hoàn tác</strong> nếu nhầm).</div>`
            : '';
        modals.openConfirmModal({
          title: 'Xóa thành viên',
          messageHtml: `Bạn có chắc muốn xóa <strong>${esc(m.fullName)}</strong> khỏi gia phả?${warnText}`,
          confirmText: 'Xóa thành viên',
          danger: true,
          onConfirm: () => {
            pushHistorySnapshot();
            const res = graph.deleteMember(state.data, id);
            if (!res.ok) {
              state.history.pop();
              modals.showToast(res.reason, 'error');
              return;
            }
            closeMemberDrawer();
            markDirtyAndSave({ skipDrawerRefresh: true });
            modals.showToast('Đã xóa thành viên (có thể bấm ↩ Hoàn tác nếu cần).', 'success');
          }
        });
      });
    }
  }

  // Swipe-to-close mobile Bottom Sheet
  function initBottomSheetSwipe() {
    const handle = document.getElementById('drawer-handle-area');
    const drawer = document.getElementById('member-drawer');
    if (!handle || !drawer) return;
    let startY = null;
    let dy = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth >= 768) return;
      startY = e.clientY;
      dy = 0;
      drawer.style.transition = 'none';
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (startY === null) return;
      dy = Math.max(0, e.clientY - startY);
      drawer.style.transform = `translateY(${dy}px)`;
    });
    const finish = () => {
      if (startY === null) return;
      drawer.style.transition = '';
      drawer.style.transform = '';
      if (dy > 90) closeMemberDrawer();
      startY = null;
      dy = 0;
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  }

  // --- Search (auto-expands collapsed gen in Sổ Gia Phả!) ---
  function initSearch() {
    const input = document.getElementById('search-input');
    const clearBtn = document.getElementById('search-clear');
    const dropdown = document.getElementById('search-dropdown');

    const doSearch = () => {
      const raw = input.value;
      clearBtn.classList.toggle('hidden', !raw);
      const q = normalizeVietnamese(raw);
      if (!q) {
        dropdown.classList.add('hidden');
        dropdown.innerHTML = '';
        return;
      }
      const gens = graph.computeGenerations(state.data);
      const qDigits = raw.replace(/\D/g, '');
      const matches = Object.values(state.data.members || {}).filter((m) => {
        const pRaw = String(m.phone || '');
        const pDigits = pRaw.replace(/\D/g, '');
        const zDigits = String(m.zalo || '').replace(/\D/g, '');
        return (
          normalizeVietnamese(m.fullName).includes(q) ||
          normalizeVietnamese(m.alias).includes(q) ||
          normalizeVietnamese(m.id).includes(q) ||
          (pRaw && normalizeVietnamese(pRaw).includes(q)) ||
          (qDigits.length >= 3 && (pDigits.includes(qDigits) || zDigits.includes(qDigits)))
        );
      });

      if (matches.length === 0) {
        dropdown.innerHTML = `<div style="padding:12px;text-align:center;color:var(--ink-muted);font-size:0.88rem">Không tìm thấy kết quả phù hợp.</div>`;
      } else {
        dropdown.innerHTML = matches
          .slice(0, 12)
          .map(
            (m) =>
              `<button type="button" class="search-item" data-search-id="${esc(m.id)}">` +
              `<div><div class="search-item-name">${esc(m.fullName)}</div>` +
              `<div class="search-item-meta">${esc(m.alias ? m.alias + ' • ' : '')}${esc(treeUtils.formatYearSpan(m))}</div></div>` +
              `<span class="badge badge-gen">Đời ${gens[m.id] || '?'}</span>` +
              `</button>`
          )
          .join('');
      }
      dropdown.classList.remove('hidden');

      dropdown.querySelectorAll('[data-search-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-search-id');
          dropdown.classList.add('hidden');
          input.blur();
          selectMember(id);
          if (state.activeView === 'tree' && state.treeCanvas) {
            state.treeCanvas.panToMember(id, true);
          } else if (state.activeView === 'book') {
            state.bookFilter = 'all';
            if (gens[id]) state.bookCollapsedGens.delete(gens[id]);
            renderBookView();
            setTimeout(() => {
              const row = document.querySelector(`[data-book-id="${id}"]`);
              if (row) {
                row.scrollIntoView({ behavior: 'smooth', block: 'center' });
                row.classList.add('search-flash');
                setTimeout(() => row.classList.remove('search-flash'), 1800);
              }
            }, 30);
          }
        });
      });
    };

    input.addEventListener('input', doSearch);
    input.addEventListener('focus', () => {
      if (input.value.trim()) doSearch();
    });
    clearBtn.addEventListener('click', () => {
      input.value = '';
      doSearch();
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-wrap')) dropdown.classList.add('hidden');
    });
  }

  // --- Owner Workflows ---
  function openFamilySettings() {
    modals.openFamilyMetaModal(state.data, (patch) => {
      mutateData(() => {
        state.data.meta = Object.assign({}, state.data.meta, patch);
        graph.touchMeta(state.data);
      });
      modals.showToast('Đã lưu cài đặt Dòng họ & Phả ký.', 'success');
    });
  }

  function openQuickSetup() {
    modals.openQuickSetupModal({
      onCreate: async (payload) => {
        pushHistorySnapshot();
        const fresh = graph.initFreshFamily(payload.meta, payload.father, payload.mother);
        state.data = fresh;
        state.selectedId = fresh.meta.rootId;
        state.meId = '';
        storage.setMeId('');
        if (payload.enableEncryption && payload.passcode) {
          const env = await crypto.encryptJSON(state.data, payload.passcode);
          state.encryptionEnabled = true;
          state.passcode = payload.passcode;
          state.rawEnvelope = env;
          storage.setSavedPasscode(payload.passcode);
        } else {
          state.encryptionEnabled = false;
          state.passcode = '';
        }
        await markDirtyAndSave();
        if (state.treeCanvas) state.treeCanvas.fitToScreen();
        modals.showToast('Đã tạo gia phả mới cho ' + fresh.meta.familyName + '!', 'success');
      }
    });
  }

  function openEncryptionSettings() {
    modals.openEncryptionModal({
      enabled: state.encryptionEnabled,
      passcode: state.passcode,
      onSave: async (res) => {
        if (res.enabled) {
          const env = await crypto.encryptJSON(state.data, res.passcode);
          state.encryptionEnabled = true;
          state.passcode = res.passcode;
          state.rawEnvelope = env;
          storage.setSavedPasscode(res.passcode);
          state.dirty = true;
          await storage.saveDraft(state.data, true, true);
          updateHeaderAndBadges();
          modals.showToast('Đã bật mã hóa AES-256-GCM! Hãy bấm "Lưu & Xuất bản" để cập nhật lên GitHub.', 'success');
        } else {
          state.encryptionEnabled = false;
          state.passcode = '';
          state.rawEnvelope = null;
          storage.clearSavedPasscode();
          state.dirty = true;
          await storage.saveDraft(state.data, true, false);
          updateHeaderAndBadges();
          modals.showToast('Đã tắt mã hóa. Bấm "Lưu & Xuất bản" để lưu thay đổi.');
        }
      }
    });
  }

  async function executePublish(cfg, commitMessage, forceOverwrite) {
    const btn = document.getElementById('btn-publish-github');
    if (btn) {
      btn.disabled = true;
      btn.textContent = state.encryptionEnabled ? 'Đang mã hóa…' : 'Đang xuất bản…';
    }
    try {
      const res = await exp.publishToGitHub(state.data, cfg, {
        enabled: state.encryptionEnabled,
        passcode: state.passcode,
        expectedSha: state.lastSyncedSha,
        forceOverwrite: Boolean(forceOverwrite),
        commitMessage
      });
      state.dirty = false;
      state.history = [];
      state.future = [];
      state.baselineData = storage.cloneData(state.data);
      state.lastSyncedSha = res.sha || state.lastSyncedSha;
      await storage.setBaselineMeta({ data: state.baselineData, sha: state.lastSyncedSha });
      if (res.encrypted && res.payload) {
        state.rawEnvelope = res.payload;
        await storage.saveRawCache(res.payload);
        await storage.clearDraftDirty();
      } else {
        state.rawEnvelope = null;
        await storage.saveRawCache(state.data);
        await storage.saveDraft(state.data, false, false);
      }
      updateHeaderAndBadges();
      modals.showToast(
        res.encrypted
          ? 'Đã mã hóa AES-256-GCM và xuất bản thành công lên GitHub Pages!'
          : 'Đã xuất bản thành công lên GitHub Pages!',
        'success'
      );
      modals.openModal(
        'Xuất bản thành công!',
        `<div class="alert-box alert-success">Dữ liệu ${res.encrypted ? '<strong>đã mã hóa AES-256-GCM</strong> ' : ''}đã được commit vào <code>${esc(cfg.owner)}/${esc(cfg.repo)}</code> (nhánh <code>${esc(cfg.branch || 'main')}</code>). GitHub Pages sẽ cập nhật sau khoảng 30–60 giây.</div>` +
        `<div style="font-size:0.86rem">Thời điểm: <strong>${new Date(res.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</strong></div>`,
        (res.commitUrl ? `<a class="btn btn-outline btn-sm" href="${esc(res.commitUrl)}" target="_blank" rel="noopener">Xem Commit</a>` : '') +
        `<button type="button" class="btn btn-gold btn-sm" id="pub-share">📤 Chia sẻ cho người thân</button>` +
        `<button type="button" class="btn btn-primary btn-sm" id="pub-ok">Hoàn tất</button>`
      );
      document.getElementById('pub-ok').addEventListener('click', modals.closeModal);
      document.getElementById('pub-share').addEventListener('click', () => {
        modals.openQRModal({
          meta: state.data.meta,
          url: getBaseShareUrl(),
          passcode: state.encryptionEnabled ? state.passcode : ''
        });
      });
    } catch (err) {
      if (err && err.code === 'SHA_CONFLICT') {
        modals.openConfirmModal({
          title: 'Phát hiện xung đột phiên bản',
          messageHtml:
            `<div class="alert-box alert-warn">File <code>${esc(cfg.path || 'data.json')}</code> trên GitHub đã được cập nhật từ thiết bị khác sau lần đồng bộ gần nhất của máy này.</div>` +
            `<p>Bạn muốn <strong>Ghi đè bằng bản hiện tại</strong> trên máy này hay <strong>Hủy</strong> để tải lại bản mới nhất?</p>`,
          confirmText: 'Vẫn ghi đè lên GitHub',
          danger: true,
          onConfirm: () => executePublish(cfg, commitMessage, true)
        });
      } else {
        modals.showToast(err.message, 'error');
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Lưu & Xuất bản';
      }
    }
  }

  function publishChanges() {
    if (state.encryptionEnabled && !state.passcode) {
      modals.showToast('Chế độ mã hóa đang bật nhưng chưa có Mã dòng họ. Vui lòng đặt mã trước.', 'error');
      openEncryptionSettings();
      return;
    }

    const cfg = storage.getGitHubConfig();
    if (!cfg || !cfg.owner || !cfg.repo || !cfg.pat) {
      modals.openAdminConfigModal(cfg, {
        isAdmin: state.isAdmin,
        onSaveConfig: (next) => {
          storage.setGitHubConfig(next);
          publishChanges();
        },
        onEnableLocal: () => {
          modals.showToast('Chưa có GitHub Token — bạn có thể xuất data.json thủ công.', 'warning');
        },
        onLogout: logoutAdmin
      });
      return;
    }

    const diff = graph.diffData(state.baselineData, state.data);
    const issues = graph.validateData(state.data);
    modals.openPublishReviewModal({
      diff,
      issues,
      encryptionEnabled: state.encryptionEnabled,
      onConfirm: (commitMessage) => executePublish(cfg, commitMessage, false)
    });
  }

  function wipeSensitiveDOM() {
    const ids = ['tree-viewport', 'book-content', 'calendar-content', 'phaky-content', 'search-dropdown', 'print-book', 'upcoming-banner'];
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
    const titleEl = document.getElementById('brand-title');
    const subEl = document.getElementById('brand-subtitle');
    if (titleEl) titleEl.textContent = 'Gia Phả Dòng Họ';
    if (subEl) subEl.textContent = 'Nội dung đang được khóa bảo mật';
    document.title = 'Gia Phả Dòng Họ';
    closeMemberDrawer();
    modals.closeModal();
  }

  function relockApp() {
    if (state.dirty && !confirm('Bạn có thay đổi chưa xuất bản. Khóa lại sẽ xóa Mã dòng họ đã lưu trên máy này (bản nháp vẫn được giữ trong trình duyệt). Tiếp tục?')) {
      return;
    }
    storage.clearSavedPasscode();
    storage.setPasscodeVerified('');
    state.passcode = '';
    state.selectedId = null;
    state.unlocked = false;
    wipeSensitiveDOM();
    location.reload();
  }

  function logoutAdmin() {
    storage.clearGitHubConfig();
    state.isAdmin = false;
    updateHeaderAndBadges();
    if (state.selectedId) openMemberDrawer(state.selectedId);
    renderPhakyView();
    modals.showToast('Đã xóa Token & đăng xuất khỏi chế độ Admin.');
  }

  function toggleAdminLock() {
    if (state.isAdmin) {
      const cfg = storage.getGitHubConfig();
      modals.openAdminConfigModal(cfg, {
        isAdmin: true,
        onSaveConfig: (next) => {
          storage.setGitHubConfig(next);
          storage.setSavedAdminFlag(true);
          state.isAdmin = true;
          updateHeaderAndBadges();
          modals.showToast('Đã lưu cấu hình GitHub.', 'success');
        },
        onEnableLocal: () => modals.showToast('Đang ở chế độ Admin chỉnh sửa nháp.'),
        onLogout: logoutAdmin
      });
      return;
    }

    if (location.protocol === 'file:') {
      state.isAdmin = true;
      storage.setSavedAdminFlag(true);
      updateHeaderAndBadges();
      renderPhakyView();
      if (state.selectedId) openMemberDrawer(state.selectedId);
      modals.showToast('Đã mở khóa chế độ Quản trị (Offline).', 'success');
      return;
    }

    const cfg = storage.getGitHubConfig();
    modals.openAdminConfigModal(cfg, {
      isAdmin: false,
      onSaveConfig: (next) => {
        storage.setGitHubConfig(next);
        storage.setSavedAdminFlag(true);
        state.isAdmin = true;
        updateHeaderAndBadges();
        renderPhakyView();
        if (state.selectedId) openMemberDrawer(state.selectedId);
        modals.showToast('Đã bật chế độ Quản trị (Admin).', 'success');
      },
      onEnableLocal: () => {
        state.isAdmin = true;
        storage.setSavedAdminFlag(true);
        updateHeaderAndBadges();
        renderPhakyView();
        if (state.selectedId) openMemberDrawer(state.selectedId);
        modals.showToast('Đã mở Admin (lưu nháp cục bộ trong IndexedDB).', 'success');
      },
      onLogout: logoutAdmin
    });
  }

  // --- Print Book Builder (A4) ---
  function buildAndPrintBook() {
    const target = document.getElementById('print-book');
    const meta = state.data.meta || {};
    const stats = graph.computeStats(state.data);
    const gens = graph.computeGenerations(state.data);
    const groups = {};
    Object.values(state.data.members || {}).forEach((m) => {
      const g = gens[m.id] || 0;
      if (!groups[g]) groups[g] = [];
      groups[g].push(m);
    });

    const genHtml = Object.keys(groups)
      .map(Number)
      .sort((a, b) => a - b)
      .map((g) => {
        const rows = groups[g]
          .map((m) => {
            const birth = [m.birthSolar, m.birthLunar].filter(Boolean).join(' / ');
            const death = m.isDeceased ? [m.deathSolar, m.deathLunar ? 'Giỗ ' + m.deathLunar : ''].filter(Boolean).join(' / ') : '';
            const ageInfo = lunar.computeAgeInfo(m);
            const tomb = m.isDeceased && m.tombLocation && m.tombLocation.address ? m.tombLocation.address : '';
            return (
              `<div class="print-member-entry">` +
              `<div class="print-member-name">${esc(m.fullName)}${m.alias ? ' (' + esc(m.alias) + ')' : ''}${m.tags && m.tags.length ? ' — [' + esc(m.tags.join(', ')) + ']' : ''}</div>` +
              `<div class="print-member-meta">` +
              (birth ? 'Sinh: ' + esc(birth) + '. ' : '') +
              (death ? 'Mất: ' + esc(death) + (ageInfo ? ' (' + esc(ageInfo.label) + ')' : '') + '. ' : '') +
              (tomb ? 'An táng: ' + esc(tomb) + '. ' : '') +
              (m.notes ? esc(m.notes) : '') +
              `</div></div>`
            );
          })
          .join('');
        return `<div class="print-gen-title">${g > 0 ? 'ĐỜI THỨ ' + g : 'CHƯA PHÂN ĐỜI'} (${groups[g].length} thành viên)</div>` + rows;
      })
      .join('');

    const currentYear = new Date().getFullYear();
    const annual = lunar.getAnnualCalendar(state.data, currentYear);
    const gioRows = [];
    annual.forEach((mo) => {
      mo.events
        .filter((e) => e.type === 'gio')
        .forEach((e) => {
          gioRows.push(`<tr><td>${esc(e.memberName)}</td><td>${esc(e.lunarStr)}</td><td>${esc(e.solarStr)}</td></tr>`);
        });
    });

    target.innerHTML =
      `<div class="print-cover">` +
      `<div class="print-cover-label">Gia Tộc Lưu Truyền</div>` +
      `<h1 class="print-cover-title">${esc(meta.familyName || 'Gia Phả Dòng Họ')}</h1>` +
      (meta.originPlace ? `<div class="print-cover-origin">${esc(meta.originPlace)}</div>` : '') +
      `<div class="print-cover-meta">` +
      `Tổng số Đời: ${stats.generations} &nbsp;|&nbsp; Tổng thành viên: ${stats.total} (Nam: ${stats.male}, Nữ: ${stats.female})<br/>` +
      `In ngày: ${new Date().toLocaleDateString('vi-VN')}` +
      `</div></div>` +
      `<div class="print-section"><h2 class="print-h2">Phả Ký Dòng Họ</h2><div class="print-phaky">${esc(meta.phaKy || '')}</div></div>` +
      `<div class="print-section"><h2 class="print-h2">Mục Lục Phả Hệ Theo Đời</h2>${genHtml}</div>` +
      `<div class="print-section"><h2 class="print-h2">Lịch Ngày Giỗ Năm ${currentYear}</h2>` +
      `<table class="print-table"><thead><tr><th>Họ tên</th><th>Ngày Giỗ Âm lịch</th><th>Quy đổi Dương lịch (${currentYear})</th></tr></thead>` +
      `<tbody>${gioRows.join('') || '<tr><td colspan="3">Chưa có dữ liệu ngày giỗ.</td></tr>'}</tbody></table></div>`;

    setTimeout(() => window.print(), 120);
  }

  // --- Unified Action Dispatcher ---
  function handleToolAction(act) {
    switch (act) {
      case 'quick-setup':
        openQuickSetup();
        break;
      case 'encryption':
        openEncryptionSettings();
        break;
      case 'meta':
        openFamilySettings();
        break;
      case 'check':
        modals.openIntegrityModal(state.data, (id) => {
          selectMember(id);
          if (state.activeView === 'tree' && state.treeCanvas) state.treeCanvas.panToMember(id, true);
        });
        break;
      case 'gh-config':
        toggleAdminLock();
        break;
      case 'discard-draft':
        discardDraft();
        break;
      case 'export-json':
        if (state.encryptionEnabled && state.passcode) {
          modals.openExportJsonModal({
            onExport: async (encrypted) => {
              try {
                await exp.exportJSON(state.data, { enabled: encrypted, passcode: state.passcode });
                modals.showToast(
                  encrypted ? 'Đã xuất data.json đã mã hóa AES-256-GCM.' : 'Đã xuất bản backup data.json gốc (chưa mã hóa).',
                  'success'
                );
              } catch (err) {
                modals.showToast(err.message, 'error');
              }
            }
          });
        } else {
          exp.exportJSON(state.data, { enabled: false })
            .then(() => modals.showToast('Đã tải file data.json.', 'success'))
            .catch((e) => modals.showToast(e.message, 'error'));
        }
        break;
      case 'import-json':
        document.getElementById('file-import-json').click();
        break;
      case 'export-html':
        modals.openOfflineSnapshotModal({
          passcode: state.passcode,
          onExport: async (opts) => {
            const res = await exp.exportOfflineHTML(state.data, opts);
            modals.showToast(
              res.encrypted ? 'Đã xuất file HTML đã mã hóa AES-256-GCM!' : 'Đã xuất file HTML mở trực tiếp (file://)!',
              'success'
            );
          }
        });
        break;
      case 'export-csv':
        exp.exportCSV(state.data);
        modals.showToast('Đã xuất file CSV chuẩn UTF-8 BOM (mở tốt trên Excel).', 'success');
        break;
      case 'csv-template':
        exp.exportCSVTemplate();
        modals.showToast('Đã tải file mẫu nhập CSV.', 'success');
        break;
      case 'import-csv':
        document.getElementById('file-import-csv').click();
        break;
      case 'ics-all': {
        const cal = ics.generateFamilyICS(state.data, { years: 10 });
        ics.downloadICS(cal, 'lich-gia-pha-10-nam.ics');
        modals.showToast('Đã tải file .ics 10 năm! Trên iPhone bấm "Thêm tất cả" để lưu vào Lịch.', 'success');
        break;
      }
      case 'export-png':
        if (state.treeCanvas) {
          state.treeCanvas.exportTreePNG()
            .then(() => modals.showToast('Đã xuất ảnh PNG sơ đồ cây!', 'success'))
            .catch((e) => modals.showToast('Lỗi xuất PNG: ' + e.message, 'error'));
        }
        break;
      case 'print':
        buildAndPrintBook();
        break;
      case 'qr':
        modals.openQRModal({
          meta: state.data.meta,
          url: getBaseShareUrl(),
          passcode: state.encryptionEnabled ? state.passcode : ''
        });
        break;
      case 'install':
        openInstallGuide();
        break;
      case 'kinship':
        modals.openKinshipModal(state.data, state.meId || state.selectedId, state.meId && state.selectedId !== state.meId ? state.selectedId : null);
        break;
    }
  }

  // --- Encrypted Envelope Unlock Flow (AES-256-GCM) ---
  async function unlockEncryptedEnvelope(envelope) {
    const gate = document.getElementById('passcode-gate');
    const input = document.getElementById('passcode-input');
    const errEl = document.getElementById('passcode-error');
    const warnEl = document.getElementById('passcode-crypto-warning');
    const form = document.getElementById('passcode-form');
    const submitBtn = document.getElementById('passcode-submit');
    const famName = document.getElementById('passcode-family-name');
    const subtitle = document.getElementById('passcode-subtitle');

    if (famName) famName.textContent = 'Gia Phả Dòng Họ';
    if (subtitle) subtitle.textContent = 'Dữ liệu đã được mã hóa AES-256-GCM. Vui lòng nhập Mã dòng họ để giải mã và xem.';
    if (warnEl) warnEl.classList.add('hidden');
    if (errEl) errEl.classList.add('hidden');
    if (input) input.disabled = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Mở khóa & Xem Gia Phả';
    }

    if (!crypto || !crypto.isSupported()) {
      if (warnEl) {
        warnEl.innerHTML =
          '<strong>Không thể giải mã trực tiếp trên giao thức <code>file://</code>.</strong><br/>' +
          'Trình duyệt tắt Web Crypto API (<code>window.crypto.subtle</code>) trong môi trường không bảo mật. ' +
          'Vui lòng mở gia phả qua đường link web <strong>HTTPS</strong> (GitHub Pages) hoặc máy chủ nội bộ (<strong>localhost</strong>).';
        warnEl.classList.remove('hidden');
      }
      if (input) input.disabled = true;
      if (submitBtn) submitBtn.disabled = true;
      gate.classList.remove('hidden');
      return new Promise(() => {});
    }

    const savedCode = storage.getSavedPasscode();
    if (savedCode) {
      try {
        const plain = await crypto.decryptJSON(envelope, savedCode);
        if (plain && plain.meta && plain.members) return { data: plain, passcode: savedCode };
      } catch (e) {
        storage.clearSavedPasscode();
      }
    }

    gate.classList.remove('hidden');
    setTimeout(() => { if (input) input.focus(); }, 60);

    return new Promise((resolve) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const code = input.value;
        errEl.classList.add('hidden');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang giải mã…';
        try {
          const plain = await crypto.decryptJSON(envelope, code);
          if (!plain || !plain.meta || !plain.members) throw new Error('Dữ liệu sau giải mã không hợp lệ.');
          storage.setSavedPasscode(code);
          input.value = '';
          gate.classList.add('hidden');
          resolve({ data: plain, passcode: code });
        } catch (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Mở khóa & Xem Gia Phả';
          errEl.textContent = (err && err.message) || 'Mã dòng họ chưa đúng, vui lòng kiểm tra lại';
          errEl.classList.remove('hidden');
          input.select();
        }
      };
    });
  }

  function checkPasscodeGate() {
    return new Promise((resolve) => {
      const code = (state.data.meta && state.data.meta.viewerPasscode) || '';
      if (!code || storage.isPasscodeVerified(code)) {
        resolve(true);
        return;
      }
      const gate = document.getElementById('passcode-gate');
      const input = document.getElementById('passcode-input');
      const err = document.getElementById('passcode-error');
      const warnEl = document.getElementById('passcode-crypto-warning');
      const form = document.getElementById('passcode-form');
      const famName = document.getElementById('passcode-family-name');
      const subtitle = document.getElementById('passcode-subtitle');
      const submitBtn = document.getElementById('passcode-submit');
      if (warnEl) warnEl.classList.add('hidden');
      if (subtitle) subtitle.textContent = 'Vui lòng nhập Mã dòng họ để xem gia phả.';
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Vào xem Gia Phả';
      }
      if (input) input.disabled = false;
      if (famName) famName.textContent = state.data.meta.familyName || 'Gia Phả Dòng Họ';
      gate.classList.remove('hidden');

      form.onsubmit = (e) => {
        e.preventDefault();
        if (input.value.trim() === code) {
          storage.setPasscodeVerified(code);
          input.value = '';
          gate.classList.add('hidden');
          resolve(true);
        } else {
          err.textContent = 'Mã dòng họ chưa đúng, vui lòng kiểm tra lại';
          err.classList.remove('hidden');
          input.select();
        }
      };
    });
  }

  // --- Deep-link Handler (?member= / #member= / ?branch= / ?view=) ---
  function applyDeepLinkFromURL() {
    if (typeof location === 'undefined') return false;
    const sp = new URLSearchParams(location.search);
    const hashStr = location.hash ? location.hash.replace(/^#/, '') : '';
    const hp = new URLSearchParams(hashStr.includes('=') ? hashStr : '');

    const view = sp.get('view') || hp.get('view');
    const branchId = sp.get('branch') || hp.get('branch');
    const memberId = sp.get('member') || hp.get('member');

    let handled = false;
    if (branchId && state.data.members[branchId] && state.treeCanvas) {
      state.treeCanvas.setBranchFilter(branchId);
      updateHeaderAndBadges();
      handled = true;
    }
    if (view && ['tree', 'book', 'calendar', 'phaky'].includes(view)) {
      switchView(view);
      handled = true;
    }
    if (memberId && state.data.members[memberId]) {
      setTimeout(() => {
        selectMember(memberId);
        if (state.activeView === 'tree' && state.treeCanvas) {
          state.treeCanvas.panToMember(memberId, true);
        }
      }, 80);
      handled = true;
    }
    return handled;
  }

  // --- Bootstrap ---
  async function init() {
    applyFontScale(storage.getFontScale(), false);
    state.meId = storage.getMeId();

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      updateInstallBanner();
    });
    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      updateInstallBanner();
      modals.showToast('Đã cài Gia Phả ra màn hình chính!', 'success');
    });
    window.addEventListener('beforeunload', (e) => {
      if (state.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') &&
      !storage.getEmbeddedData()
    ) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    const loaded = await storage.loadInitialData();
    state.source = loaded.source;
    state.dirty = Boolean(loaded.dirty);
    state.encryptionEnabled = Boolean(loaded.encryptionEnabled);
    state.rawEnvelope = loaded.rawEnvelope || null;

    if (loaded.encrypted && loaded.rawEnvelope) {
      const unlocked = await unlockEncryptedEnvelope(loaded.rawEnvelope);
      state.data = unlocked.data;
      state.passcode = unlocked.passcode;
      state.encryptionEnabled = true;
    } else {
      state.data = loaded.data;
      if (state.encryptionEnabled) state.passcode = storage.getSavedPasscode() || '';
      await checkPasscodeGate();
    }

    // Track baseline for diff preview & SHA conflict guard
    const savedBaseline = await storage.getBaselineMeta();
    if (!loaded.dirty) {
      state.baselineData = storage.cloneData(state.data);
      state.lastSyncedSha = savedBaseline ? savedBaseline.sha : null;
      await storage.setBaselineMeta({ data: state.baselineData, sha: state.lastSyncedSha });
    } else if (savedBaseline && savedBaseline.data) {
      state.baselineData = savedBaseline.data;
      state.lastSyncedSha = savedBaseline.sha || null;
    } else {
      state.baselineData = storage.cloneData(state.data);
    }

    state.unlocked = true;

    if (storage.getSavedAdminFlag() && (location.protocol === 'file:' || storage.getGitHubConfig())) {
      state.isAdmin = true;
    }

    // Initialize TreeCanvas
    const viewport = document.getElementById('tree-viewport');
    state.treeCanvas = new GiaPha.TreeCanvas(viewport, {
      onSelectMember: (id) => selectMember(id)
    });
    renderAllViews({ keepTransform: false });
    const deepLinked = applyDeepLinkFromURL();
    if (!deepLinked) {
      setTimeout(() => state.treeCanvas.fitToScreen(), 50);
    }
    updateInstallBanner();

    // Bind navigation tabs
    document.querySelectorAll('[data-view-btn]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.getAttribute('data-view-btn')));
    });

    // Calendar segmented tabs
    document.querySelectorAll('[data-cal-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.calendarTab = btn.getAttribute('data-cal-tab');
        renderCalendarView();
      });
    });

    // Book collapse/expand all toggle
    document.getElementById('btn-book-toggle-all').addEventListener('click', () => {
      const gens = graph.computeGenerations(state.data);
      const genSet = new Set(Object.values(gens).filter(Boolean));
      const allCollapsed = genSet.size > 0 && Array.from(genSet).every((g) => state.bookCollapsedGens.has(g));
      if (allCollapsed) state.bookCollapsedGens.clear();
      else genSet.forEach((g) => state.bookCollapsedGens.add(g));
      renderBookView();
    });

    // Font scale A- / A+
    document.getElementById('btn-font-dec').addEventListener('click', () => applyFontScale(state.fontScale - 0.1, true));
    document.getElementById('btn-font-inc').addEventListener('click', () => applyFontScale(state.fontScale + 0.1, true));

    // Header buttons
    document.getElementById('btn-admin-lock').addEventListener('click', toggleAdminLock);
    const relockBtn = document.getElementById('btn-relock');
    if (relockBtn) relockBtn.addEventListener('click', relockApp);
    document.getElementById('btn-tools-menu').addEventListener('click', () => {
      modals.openToolsModal({
        isAdmin: state.isAdmin,
        dirty: state.dirty,
        encryptionEnabled: state.encryptionEnabled,
        onAction: handleToolAction
      });
    });

    // Toolbar quick actions
    document.getElementById('btn-kinship-quick').addEventListener('click', () => handleToolAction('kinship'));
    document.getElementById('btn-fit-quick').addEventListener('click', () => state.treeCanvas && state.treeCanvas.fitToScreen());
    document.getElementById('btn-expand-all').addEventListener('click', () => {
      if (state.treeCanvas) {
        state.treeCanvas.expandAll();
        state.treeCanvas.fitToScreen();
      }
    });
    document.getElementById('btn-exit-branch').addEventListener('click', () => {
      if (state.treeCanvas) state.treeCanvas.setBranchFilter(null);
      updateHeaderAndBadges();
    });
    document.getElementById('btn-share-branch').addEventListener('click', () => {
      const bId = state.treeCanvas && state.treeCanvas.branchRootId;
      if (!bId || !state.data.members[bId]) return;
      modals.openQRModal({
        meta: state.data.meta,
        url: buildBranchShareUrl(bId),
        label: 'Nhánh ' + state.data.members[bId].fullName,
        passcode: state.encryptionEnabled ? state.passcode : ''
      });
    });

    // Empty tree overlay actions
    document.getElementById('btn-empty-setup').addEventListener('click', () => {
      if (!state.isAdmin) {
        toggleAdminLock();
      } else {
        openQuickSetup();
      }
    });
    document.getElementById('btn-empty-import').addEventListener('click', () => {
      if (!state.isAdmin) {
        toggleAdminLock();
      } else {
        document.getElementById('file-import-json').click();
      }
    });

    // Tree floating controls
    document.getElementById('tree-zoom-in').addEventListener('click', () => state.treeCanvas.zoomBy(1.2));
    document.getElementById('tree-zoom-out').addEventListener('click', () => state.treeCanvas.zoomBy(0.83));
    document.getElementById('tree-fit-btn').addEventListener('click', () => state.treeCanvas.fitToScreen());
    document.getElementById('tree-home-btn').addEventListener('click', () => {
      const rid = state.data.meta && state.data.meta.rootId;
      if (rid && state.data.members[rid]) {
        state.treeCanvas.setBranchFilter(null);
        state.treeCanvas.panToMember(rid, true);
        updateHeaderAndBadges();
      }
    });
    document.getElementById('tree-legend-btn').addEventListener('click', () => {
      document.getElementById('tree-legend').classList.toggle('mobile-open');
    });

    // Admin bar actions
    document.getElementById('btn-undo').addEventListener('click', performUndo);
    document.getElementById('btn-redo').addEventListener('click', performRedo);
    document.getElementById('btn-discard-draft').addEventListener('click', discardDraft);
    document.getElementById('btn-publish-github').addEventListener('click', publishChanges);
    document.getElementById('btn-admin-encryption').addEventListener('click', openEncryptionSettings);
    document.getElementById('btn-admin-share').addEventListener('click', () => handleToolAction('qr'));
    document.getElementById('btn-admin-check').addEventListener('click', () => handleToolAction('check'));
    document.getElementById('btn-admin-more').addEventListener('click', () => {
      modals.openToolsModal({
        isAdmin: true,
        dirty: state.dirty,
        encryptionEnabled: state.encryptionEnabled,
        onAction: handleToolAction
      });
    });

    // Calendar bulk .ics download
    document.getElementById('btn-cal-ics-all').addEventListener('click', () => handleToolAction('ics-all'));

    // Hidden file inputs for JSON / CSV import (with confirmation summary!)
    const applyImportedData = async (nextData, label, encInfo) => {
      const curCount = Object.keys(state.data.members || {}).length;
      const newCount = Object.keys(nextData.members || {}).length;
      modals.openConfirmModal({
        title: 'Xác nhận nhập ' + label,
        messageHtml: `Thao tác này sẽ thay thế <strong>${curCount}</strong> thành viên hiện tại bằng <strong>${newCount}</strong> thành viên từ file <strong>${esc(label)}</strong>.<br/>(Bạn vẫn có thể bấm <strong>↩ Hoàn tác</strong> nếu nhầm.)`,
        confirmText: 'Xác nhận nhập',
        onConfirm: async () => {
          pushHistorySnapshot();
          state.data = nextData;
          if (encInfo) {
            state.encryptionEnabled = true;
            state.passcode = encInfo.passcode;
            state.rawEnvelope = encInfo.envelope;
            storage.setSavedPasscode(encInfo.passcode);
          }
          closeMemberDrawer();
          await markDirtyAndSave({ skipDrawerRefresh: true });
          if (state.treeCanvas) state.treeCanvas.fitToScreen();
          modals.showToast('Đã nhập thành công ' + newCount + ' thành viên!', 'success');
        }
      });
    };

    document.getElementById('file-import-json').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const text = await f.text();
        const parsed = JSON.parse(text);
        if (crypto && crypto.isEncryptedEnvelope(parsed)) {
          modals.openDecryptFileModal(async (pass) => {
            const plain = await crypto.decryptJSON(parsed, pass);
            if (!plain || !plain.meta || !plain.members || !Array.isArray(plain.unions)) {
              throw new Error('Cấu trúc dữ liệu sau giải mã không hợp lệ.');
            }
            applyImportedData(plain, f.name, { passcode: pass, envelope: parsed });
          });
          return;
        }
        if (!parsed.meta || !parsed.members || !Array.isArray(parsed.unions)) {
          throw new Error('Cấu trúc data.json không hợp lệ (thiếu meta/members/unions).');
        }
        applyImportedData(parsed, f.name, null);
      } catch (err) {
        modals.showToast('Lỗi nhập JSON: ' + err.message, 'error');
      }
    });

    document.getElementById('file-import-csv').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const text = await f.text();
        const imported = exp.importCSV(text, state.data.meta);
        applyImportedData(imported, f.name, null);
      } catch (err) {
        modals.showToast('Lỗi nhập CSV: ' + err.message, 'error');
      }
    });

    // Drawer backdrop close + Swipe gesture
    document.getElementById('drawer-backdrop').addEventListener('click', closeMemberDrawer);
    initBottomSheetSwipe();
    initSearch();

    // Keyboard shortcuts (Escape, Ctrl/Cmd+Z, Ctrl/Cmd+Y)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const modalLayer = document.getElementById('modal-layer');
        if (modalLayer && modalLayer.innerHTML) modals.closeModal();
        else closeMemberDrawer();
        return;
      }
      if (!state.isAdmin) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        performUndo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        performRedo();
      }
    });

    if (loaded.source === 'draft' && loaded.dirty) {
      modals.showToast('Đã khôi phục bản nháp chưa xuất bản từ IndexedDB.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
