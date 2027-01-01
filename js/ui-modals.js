/* ============================================================================
 * js/ui-modals.js — All Drawers, Swipeable Bottom Sheets & Interactive Modals
 * Includes: Member Detail, Add/Edit Member (+ Canvas Avatar Compressor 240x240),
 * Add Root Parent, Kinship Lookup, Zalo Feedback, Data Integrity Checker,
 * Admin GitHub Config, Viewer Passcode Gate, QR Code, CSV Import, Family Meta.
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  const TAG_PRESETS = ['Chi trưởng', 'Đích tôn', 'Con nuôi', 'Ở rể', 'Người có công', 'Vô tự'];

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.22s ease';
      setTimeout(() => el.remove(), 240);
    }, 3000);
  }

  // Compress uploaded image via HTML5 Canvas to max 512x512 HD WebP/JPEG q=0.90
  function compressAvatarFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('File ảnh không hợp lệ.'));
        img.onload = () => {
          const maxDim = 512;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', 0.90);
          if (!out || out.indexOf('data:image/webp') !== 0) {
            out = canvas.toDataURL('image/jpeg', 0.90);
          }
          resolve(out);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openModal(title, bodyHtml, footerHtml, opts) {
    const o = opts || {};
    const layer = document.getElementById('modal-layer');
    layer.innerHTML =
      `<div class="modal-backdrop" id="active-modal-backdrop">` +
      `<div class="modal-card ${o.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">` +
      `<div class="modal-header">` +
      `<h3 class="modal-title">${esc(title)}</h3>` +
      `<button class="drawer-close" type="button" id="modal-close-x" aria-label="Đóng">✕</button>` +
      `</div>` +
      `<div class="modal-body" id="modal-body">${bodyHtml}</div>` +
      (footerHtml ? `<div class="modal-footer" id="modal-footer">${footerHtml}</div>` : '') +
      `</div></div>`;

    const backdrop = document.getElementById('active-modal-backdrop');
    const close = () => {
      layer.innerHTML = '';
      if (o.onClose) o.onClose();
    };
    document.getElementById('modal-close-x').addEventListener('click', close);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && !o.locked) close();
    });
    return { close, body: document.getElementById('modal-body'), footer: document.getElementById('modal-footer') };
  }

  function closeModal() {
    const layer = document.getElementById('modal-layer');
    if (layer) layer.innerHTML = '';
  }

  // --- Member Form Modal (Add / Edit / Add Spouse / Add Child / Add Sibling) ---
  function openMemberFormModal(config) {
    const mode = config.mode; // 'edit' | 'spouse' | 'child' | 'sibling'
    const existing = config.member || null;
    const targetMember = config.targetMember || null;
    const data = config.data;

    let title = 'Sửa thông tin thành viên';
    if (mode === 'spouse') title = 'Thêm Vợ / Chồng cho ' + targetMember.fullName;
    if (mode === 'child') title = 'Thêm Con cho ' + targetMember.fullName;
    if (mode === 'sibling') title = 'Thêm Anh / Chị / Em của ' + targetMember.fullName;

    let avatarData = (existing && existing.avatar) || '';
    const existingTags = new Set((existing && existing.tags) || []);

    let extraTopHtml = '';
    if (mode === 'spouse') {
      const unions = GiaPha.graph.getUnionsAsMain(data, targetMember.id);
      const nextOrder = unions.some((u) => !u.spouseId) ? 1 : unions.length + 1;
      const defaultLbl = GiaPha.graph.getSpouseLabelDefault(targetMember, nextOrder);
      extraTopHtml =
        `<div class="form-group">` +
        `<label class="form-label" for="mf-spouse-label">Nhãn quan hệ hôn nhân</label>` +
        `<input class="form-input" id="mf-spouse-label" type="text" value="${esc(defaultLbl)}" placeholder="VD: Vợ cả, Vợ hai, Vợ ba, Chồng"/>` +
        `<div class="form-hint">Tự động đánh số thứ tự, bạn có thể sửa lại nhãn tùy ý.</div>` +
        `</div>`;
    }

    if (mode === 'child') {
      const unions = GiaPha.graph.getUnionsAsMain(data, targetMember.id);
      if (unions.length >= 2) {
        const opts = unions
          .map((u) => {
            const sp = u.spouseId && data.members[u.spouseId];
            const txt = (u.label || 'Nhánh ' + u.order) + (sp ? ' — ' + sp.fullName : ' (Chưa rõ vợ/chồng)');
            return `<option value="${esc(u.id)}">${esc(txt)}</option>`;
          })
          .join('');
        extraTopHtml =
          `<div class="form-group">` +
          `<label class="form-label" for="mf-union-select">Chọn nhánh Vợ/Chồng (Bắt buộc) *</label>` +
          `<select class="form-select" id="mf-union-select">${opts}</select>` +
          `<div class="form-hint">Vì thành viên có từ 2 nhánh hôn nhân trở lên, vui lòng chọn đúng nhánh cho con.</div>` +
          `</div>`;
      }
    }

    const defaultGender =
      existing
        ? existing.gender
        : mode === 'spouse'
        ? targetMember.gender === 'M'
          ? 'F'
          : 'M'
        : 'M';

    const bodyHtml =
      extraTopHtml +
      `<div class="form-group">` +
      `<label class="form-label">Ảnh đại diện (tự nén 240×240px)</label>` +
      `<div class="avatar-upload-row">` +
      `<div class="avatar-preview" id="mf-avatar-preview">${
        avatarData
          ? `<img src="${avatarData}" style="width:100%;height:100%;border-radius:50%;object-fit:cover"/>`
          : esc(GiaPha.treeUtils.getInitials((existing && existing.fullName) || '?'))
      }</div>` +
      `<div style="display:flex;gap:8px;flex-wrap:wrap">` +
      `<label class="btn btn-outline btn-sm" for="mf-avatar-file">Chọn ảnh…</label>` +
      `<input id="mf-avatar-file" type="file" accept="image/*" class="hidden"/>` +
      `<button type="button" class="btn btn-ghost btn-sm" id="mf-avatar-clear">Xóa ảnh</button>` +
      `</div></div></div>` +
      `<div class="form-row">` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-name">Họ và tên *</label>` +
      `<input class="form-input" id="mf-name" type="text" required value="${esc(existing && existing.fullName)}" placeholder="VD: Nguyễn Văn An"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-alias">Tên tự / Tên thường gọi</label>` +
      `<input class="form-input" id="mf-alias" type="text" value="${esc(existing && existing.alias)}" placeholder="VD: Phúc An, Út An"/>` +
      `</div></div>` +
      `<div class="form-row">` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-gender">Giới tính</label>` +
      `<select class="form-select" id="mf-gender">` +
      `<option value="M" ${defaultGender === 'M' ? 'selected' : ''}>Nam</option>` +
      `<option value="F" ${defaultGender === 'F' ? 'selected' : ''}>Nữ</option>` +
      `</select></div>` +
      `<div class="form-group" style="display:flex;align-items:flex-end;padding-bottom:8px">` +
      `<label class="checkbox-row"><input type="checkbox" id="mf-deceased" ${existing && existing.isDeceased ? 'checked' : ''}/> Đã khuất</label>` +
      `</div></div>` +
      `<div class="form-row">` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-birth-solar">Ngày sinh Dương lịch</label>` +
      `<input class="form-input" id="mf-birth-solar" type="text" value="${esc(existing && existing.birthSolar)}" placeholder="DD/MM/YYYY hoặc YYYY"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-birth-lunar">Ngày sinh Âm lịch</label>` +
      `<input class="form-input" id="mf-birth-lunar" type="text" value="${esc(existing && existing.birthLunar)}" placeholder="VD: 15/08 Nhâm Thân"/>` +
      `</div></div>` +
      `<div id="mf-death-fields" class="${existing && existing.isDeceased ? '' : 'hidden'}">` +
      `<div class="form-row">` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-death-solar">Ngày mất Dương lịch</label>` +
      `<input class="form-input" id="mf-death-solar" type="text" value="${esc(existing && existing.deathSolar)}" placeholder="DD/MM/YYYY hoặc YYYY"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-death-lunar">Ngày Giỗ Âm lịch</label>` +
      `<input class="form-input" id="mf-death-lunar" type="text" value="${esc(existing && existing.deathLunar)}" placeholder="VD: 28/11 Tân Tỵ"/>` +
      `</div></div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-tomb-addr">Địa chỉ nơi an táng</label>` +
      `<input class="form-input" id="mf-tomb-addr" type="text" value="${esc(existing && existing.tombLocation && existing.tombLocation.address)}" placeholder="Nghĩa trang / khu mộ"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-tomb-url">Link Google Maps phần mộ</label>` +
      `<input class="form-input" id="mf-tomb-url" type="url" value="${esc(existing && existing.tombLocation && existing.tombLocation.mapUrl)}" placeholder="https://maps.google.com/?q=…"/>` +
      `</div></div>` +
      `<div id="mf-contact-fields" class="${existing && existing.isDeceased ? 'hidden' : ''}">` +
      `<div class="form-row">` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-phone">Số điện thoại</label>` +
      `<input class="form-input" id="mf-phone" type="tel" value="${esc(existing && existing.phone)}" placeholder="VD: 0912 345 678"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-zalo" style="display:flex;align-items:center;justify-content:space-between;gap:6px"><span>Zalo (SĐT hoặc link QR)</span><button type="button" class="btn btn-ghost btn-sm" id="mf-zalo-copy-phone" style="min-height:22px;padding:0 6px;font-size:0.74rem">Dùng SĐT</button></label>` +
      `<input class="form-input" id="mf-zalo" type="text" value="${esc(existing && existing.zalo)}" placeholder="VD: 0912345678 hoặc https://zaloapp.com/qr/p/…"/>` +
      `</div></div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-facebook">Facebook (Link trang cá nhân / tên tài khoản)</label>` +
      `<input class="form-input" id="mf-facebook" type="text" value="${esc(existing && existing.facebook)}" placeholder="VD: https://facebook.com/... hoặc username"/>` +
      `</div></div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-tags">Nhãn phân loại (cách nhau bằng dấu phẩy)</label>` +
      `<input class="form-input" id="mf-tags" type="text" value="${esc(existing && existing.tags ? existing.tags.join(', ') : '')}" placeholder="Chi trưởng, Đích tôn..."/>` +
      `<div class="tag-presets" id="mf-tag-presets">` +
      TAG_PRESETS.map(
        (t) => `<button type="button" class="tag-preset-btn ${existingTags.has(t) ? 'selected' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`
      ).join('') +
      `</div></div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-album">Link Album kỷ niệm (Google Photos / Drive)</label>` +
      `<input class="form-input" id="mf-album" type="url" value="${esc(existing && existing.albumUrl)}" placeholder="https://photos.google.com/..."/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="mf-notes">Tiểu sử & Ghi chú</label>` +
      `<textarea class="form-textarea" id="mf-notes" placeholder="Ghi chép cuộc đời, công lao, nơi sinh sống...">${esc(existing && existing.notes)}</textarea>` +
      `</div>`;

    const canAddMore = mode === 'child' || mode === 'sibling';
    const footerHtml =
      `<button type="button" class="btn btn-outline" id="mf-cancel">Hủy</button>` +
      (canAddMore ? `<button type="button" class="btn btn-gold" id="mf-save-more">Lưu &amp; Thêm tiếp</button>` : '') +
      `<button type="button" class="btn btn-primary" id="mf-save">Lưu thông tin</button>`;

    const modal = openModal(title, bodyHtml, footerHtml, { wide: true });

    // Auto-convert solar birth/death -> lunar hint
    const birthSolarEl = document.getElementById('mf-birth-solar');
    const birthLunarEl = document.getElementById('mf-birth-lunar');
    birthSolarEl.addEventListener('blur', () => {
      if (!birthLunarEl.value.trim()) {
        const sp = GiaPha.lunar.parseSolarDate(birthSolarEl.value);
        if (sp && sp.day && sp.month && sp.year) {
          const l = GiaPha.lunar.convertSolar2Lunar(sp.day, sp.month, sp.year);
          birthLunarEl.value = GiaPha.lunar.formatLunar(l);
        } else if (sp && sp.year) {
          birthLunarEl.value = GiaPha.lunar.getCanChiYear(sp.year);
        }
      }
    });

    const deathSolarEl = document.getElementById('mf-death-solar');
    const deathLunarEl = document.getElementById('mf-death-lunar');
    deathSolarEl.addEventListener('blur', () => {
      if (!deathLunarEl.value.trim()) {
        const sp = GiaPha.lunar.parseSolarDate(deathSolarEl.value);
        if (sp && sp.day && sp.month && sp.year) {
          const l = GiaPha.lunar.convertSolar2Lunar(sp.day, sp.month, sp.year);
          deathLunarEl.value = GiaPha.lunar.formatLunar(l);
        }
      }
    });

    // Toggle death & contact fields
    const decCheck = document.getElementById('mf-deceased');
    const decBox = document.getElementById('mf-death-fields');
    const contactBox = document.getElementById('mf-contact-fields');
    decCheck.addEventListener('change', () => {
      decBox.classList.toggle('hidden', !decCheck.checked);
      if (contactBox) contactBox.classList.toggle('hidden', decCheck.checked);
    });

    const phoneEl = document.getElementById('mf-phone');
    const zaloEl = document.getElementById('mf-zalo');
    const fbEl = document.getElementById('mf-facebook');
    const zaloCopyPhoneBtn = document.getElementById('mf-zalo-copy-phone');
    if (zaloCopyPhoneBtn) {
      zaloCopyPhoneBtn.addEventListener('click', () => {
        const p = phoneEl.value.trim();
        if (!p) {
          showToast('Vui lòng nhập Số điện thoại trước.', 'error');
          phoneEl.focus();
          return;
        }
        zaloEl.value = p;
        showToast('Đã điền SĐT vào ô Zalo.', 'success');
      });
    }

    // Tag presets
    const tagsInput = document.getElementById('mf-tags');
    modal.body.querySelectorAll('.tag-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-tag');
        const list = tagsInput.value
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        const idx = list.indexOf(tag);
        if (idx >= 0) {
          list.splice(idx, 1);
          btn.classList.remove('selected');
        } else {
          list.push(tag);
          btn.classList.add('selected');
        }
        tagsInput.value = list.join(', ');
      });
    });

    // Avatar upload & compression
    const fileInput = document.getElementById('mf-avatar-file');
    const preview = document.getElementById('mf-avatar-preview');
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        avatarData = await compressAvatarFile(file);
        preview.innerHTML = `<img src="${avatarData}" style="width:100%;height:100%;border-radius:50%;object-fit:cover"/>`;
        showToast('Đã tối ưu ảnh chân dung HD (≤512px, sắc nét).', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    document.getElementById('mf-avatar-clear').addEventListener('click', () => {
      avatarData = '';
      preview.innerHTML = '?';
      fileInput.value = '';
    });

    document.getElementById('mf-cancel').addEventListener('click', modal.close);
    const submitForm = (keepOpen) => {
      const fullName = document.getElementById('mf-name').value.trim();
      if (!fullName) {
        showToast('Vui lòng nhập Họ và tên.', 'error');
        document.getElementById('mf-name').focus();
        return;
      }
      const rawZaloVal = zaloEl.value.trim();
      const normZaloVal = normalizeZaloHref(rawZaloVal);
      const savedZaloVal = /https?:\/\/|zalo\.me|zaloapp\.com/i.test(rawZaloVal) && normZaloVal ? normZaloVal : rawZaloVal;
      const rawFbVal = fbEl.value.trim();
      const normFbVal = normalizeFacebookHref(rawFbVal);
      const savedFbVal = /https?:\/\/|facebook\.com|fb\.com/i.test(rawFbVal) && normFbVal ? normFbVal : rawFbVal;

      const payload = {
        fullName,
        alias: document.getElementById('mf-alias').value.trim(),
        gender: document.getElementById('mf-gender').value,
        avatar: avatarData,
        birthSolar: birthSolarEl.value.trim(),
        birthLunar: birthLunarEl.value.trim(),
        isDeceased: decCheck.checked,
        deathSolar: decCheck.checked ? deathSolarEl.value.trim() : '',
        deathLunar: decCheck.checked ? deathLunarEl.value.trim() : '',
        tombLocation: {
          address: decCheck.checked ? document.getElementById('mf-tomb-addr').value.trim() : '',
          mapUrl: decCheck.checked ? document.getElementById('mf-tomb-url').value.trim() : ''
        },
        tags: tagsInput.value
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        phone: phoneEl.value.trim(),
        zalo: savedZaloVal,
        facebook: savedFbVal,
        albumUrl: document.getElementById('mf-album').value.trim(),
        notes: document.getElementById('mf-notes').value.trim()
      };

      const spouseLabelEl = document.getElementById('mf-spouse-label');
      const unionSelectEl = document.getElementById('mf-union-select');
      config.onSubmit(payload, {
        spouseLabel: spouseLabelEl ? spouseLabelEl.value.trim() : '',
        unionId: unionSelectEl ? unionSelectEl.value : null,
        keepOpen
      });

      if (keepOpen) {
        document.getElementById('mf-name').value = '';
        document.getElementById('mf-alias').value = '';
        birthSolarEl.value = '';
        birthLunarEl.value = '';
        deathSolarEl.value = '';
        deathLunarEl.value = '';
        document.getElementById('mf-tomb-addr').value = '';
        document.getElementById('mf-tomb-url').value = '';
        phoneEl.value = '';
        zaloEl.value = '';
        fbEl.value = '';
        document.getElementById('mf-album').value = '';
        document.getElementById('mf-notes').value = '';
        tagsInput.value = '';
        decCheck.checked = false;
        decBox.classList.add('hidden');
        if (contactBox) contactBox.classList.remove('hidden');
        avatarData = '';
        preview.innerHTML = '?';
        fileInput.value = '';
        modal.body.querySelectorAll('.tag-preset-btn').forEach((b) => b.classList.remove('selected'));
        document.getElementById('mf-name').focus();
      } else {
        modal.close();
      }
    };

    document.getElementById('mf-save').addEventListener('click', () => submitForm(false));
    const saveMoreBtn = document.getElementById('mf-save-more');
    if (saveMoreBtn) {
      saveMoreBtn.addEventListener('click', () => submitForm(true));
    }
  }

  // --- Add Parent Root (Đời trên) ---
  function openAddRootModal(currentRoot, onSubmit) {
    const bodyHtml =
      `<div class="alert-box alert-info">` +
      `Tầng gốc mới sẽ trở thành <strong>Đời 1</strong>. Toàn bộ cây hiện tại (bắt đầu từ <strong>${esc(currentRoot.fullName)}</strong>) sẽ nối làm con và tự động tăng thêm <strong>+1 Đời</strong>.` +
      `</div>` +
      `<h4 style="margin:6px 0 8px;color:var(--crimson)">Thông tin Cha (Cụ Ông mới — Bắt buộc)</h4>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label">Họ và tên Cha *</label><input class="form-input" id="rf-name" placeholder="VD: Nguyễn Văn Tổ"/></div>` +
      `<div class="form-group"><label class="form-label">Tên tự</label><input class="form-input" id="rf-alias" placeholder="VD: Thượng Tổ"/></div>` +
      `</div>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label">Năm sinh (DL)</label><input class="form-input" id="rf-birth" placeholder="VD: 1890"/></div>` +
      `<div class="form-group"><label class="form-label">Ngày Giỗ Âm lịch</label><input class="form-input" id="rf-death" placeholder="VD: 10/10 Giáp Ngọ"/></div>` +
      `</div>` +
      `<hr style="border:none;border-top:1px dashed var(--border-strong);margin:12px 0"/>` +
      `<h4 style="margin:6px 0 8px;color:var(--crimson)">Thông tin Mẹ (Cụ Bà — Tùy chọn)</h4>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label">Họ và tên Mẹ</label><input class="form-input" id="rm-name" placeholder="Để trống nếu chưa rõ"/></div>` +
      `<div class="form-group"><label class="form-label">Ngày Giỗ Âm lịch</label><input class="form-input" id="rm-death" placeholder="VD: 05/04 Bính Thìn"/></div>` +
      `</div>`;
    const footerHtml =
      `<button type="button" class="btn btn-outline" id="rr-cancel">Hủy</button>` +
      `<button type="button" class="btn btn-primary" id="rr-save">Tạo tầng gốc mới</button>`;

    const modal = openModal('Thêm Tầng gốc (Đời trên)', bodyHtml, footerHtml);
    document.getElementById('rr-cancel').addEventListener('click', modal.close);
    document.getElementById('rr-save').addEventListener('click', () => {
      const fName = document.getElementById('rf-name').value.trim();
      if (!fName) {
        showToast('Vui lòng nhập họ tên Cha (Cụ Ông).', 'error');
        return;
      }
      const fDeath = document.getElementById('rf-death').value.trim();
      const mName = document.getElementById('rm-name').value.trim();
      const mDeath = document.getElementById('rm-death').value.trim();

      onSubmit(
        {
          fullName: fName,
          alias: document.getElementById('rf-alias').value.trim(),
          gender: 'M',
          birthSolar: document.getElementById('rf-birth').value.trim(),
          isDeceased: true,
          deathLunar: fDeath
        },
        mName
          ? {
              fullName: mName,
              gender: 'F',
              isDeceased: true,
              deathLunar: mDeath
            }
          : null
      );
      modal.close();
    });
  }

  // --- Kinship Lookup ("Gọi nhau là gì?") ---
  function openKinshipModal(data, initialIdA, initialIdB) {
    const gens = GiaPha.graph.computeGenerations(data);
    const list = Object.values(data.members || {}).sort(
      (a, b) => (gens[a.id] || 99) - (gens[b.id] || 99) || a.fullName.localeCompare(b.fullName, 'vi')
    );
    const norm = (s) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd');

    const buildOpts = (selId, filter) => {
      const q = norm(filter);
      const filtered = q
        ? list.filter((m) => m.id === selId || norm(m.fullName).includes(q) || norm(m.alias).includes(q))
        : list;
      return filtered
        .map(
          (m) =>
            `<option value="${esc(m.id)}" ${m.id === selId ? 'selected' : ''}>Đời ${gens[m.id] || '?'} — ${esc(m.fullName)}</option>`
        )
        .join('');
    };

    const idA = initialIdA && data.members[initialIdA] ? initialIdA : (list[0] && list[0].id) || '';
    const idB = initialIdB && data.members[initialIdB]
      ? initialIdB
      : (list.find((m) => m.id !== idA) && list.find((m) => m.id !== idA).id) || idA;

    const showFilter = list.length > 10;
    const bodyHtml =
      (showFilter
        ? `<div class="form-group"><input class="form-input" id="kin-filter" type="search" placeholder="Gõ tên để lọc nhanh danh sách…" autocomplete="off"/></div>`
        : '') +
      `<div class="form-group">` +
      `<label class="form-label" for="kin-a">Người thứ nhất (A)</label>` +
      `<select class="form-select" id="kin-a">${buildOpts(idA, '')}</select>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="kin-b">Người thứ hai (B)</label>` +
      `<select class="form-select" id="kin-b">${buildOpts(idB, '')}</select>` +
      `</div>` +
      `<div id="kin-output"></div>`;

    const modal = openModal('Tra cứu vai vế (“Gọi nhau là gì?”)', bodyHtml,
      `<button type="button" class="btn btn-outline" id="kin-swap">Đổi vị trí A ↔ B</button>` +
      `<button type="button" class="btn btn-primary" id="kin-done">Đóng</button>`
    );

    const selA = document.getElementById('kin-a');
    const selB = document.getElementById('kin-b');
    const filterEl = document.getElementById('kin-filter');
    const out = document.getElementById('kin-output');

    if (filterEl) {
      filterEl.addEventListener('input', () => {
        const curA = selA.value;
        const curB = selB.value;
        selA.innerHTML = buildOpts(curA, filterEl.value);
        selB.innerHTML = buildOpts(curB, filterEl.value);
      });
    }

    const update = () => {
      const a = selA.value;
      const b = selB.value;
      const res = GiaPha.graph.computeKinship(data, a, b);
      if (!res) {
        out.innerHTML = '';
        return;
      }
      const mA = data.members[a];
      const mB = data.members[b];
      out.innerHTML =
        `<div class="kinship-result">` +
        `<div class="kinship-pair">` +
        `<div class="kinship-call"><div style="font-size:0.78rem;color:var(--ink-muted)"><strong>${esc(mA.fullName)}</strong> gọi ${esc(mB.fullName)} là</div><div class="kinship-call-term">${esc(res.aCallsB)}</div></div>` +
        `<div class="kinship-call"><div style="font-size:0.78rem;color:var(--ink-muted)"><strong>${esc(mB.fullName)}</strong> gọi ${esc(mA.fullName)} là</div><div class="kinship-call-term">${esc(res.bCallsA)}</div></div>` +
        `</div>` +
        `<div style="font-size:0.86rem">${esc(res.detail)}</div>` +
        (res.pathNames && res.pathNames.length
          ? `<div class="kinship-path"><strong>Mạch kết nối:</strong> ${res.pathNames.map(esc).join(' → ')}</div>`
          : '') +
        `</div>`;
    };

    selA.addEventListener('change', update);
    selB.addEventListener('change', update);
    document.getElementById('kin-swap').addEventListener('click', () => {
      const tmp = selA.value;
      selA.value = selB.value;
      selB.value = tmp;
      update();
    });
    document.getElementById('kin-done').addEventListener('click', modal.close);
    update();
  }

  // --- Zalo URL / Phone Normalizer ---
  function normalizeZaloHref(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    // 1. Extract explicit http(s):// URL even if user pasted extra text around it
    const urlMatch = s.match(/https?:\/\/[^\s"'<>]+/i);
    if (urlMatch) {
      return urlMatch[0].replace(/[.,;!?)]+$/, '');
    }
    // 2. Bare zalo.me / zaloapp.com domain without https://
    const bareMatch = s.match(/(?:zalo\.me|zaloapp\.com)\/[^\s"'<>]+/i);
    if (bareMatch) {
      return 'https://' + bareMatch[0].replace(/[.,;!?)]+$/, '');
    }
    // 3. Phone number: strip non-digits (removes '+' from +84...), normalize 84xxxxxxxxx -> 0xxxxxxxxx
    let digits = s.replace(/\D/g, '');
    if (digits.startsWith('84') && digits.length === 11) {
      digits = '0' + digits.slice(2);
    }
    if (digits.length >= 8) {
      return 'https://zalo.me/' + digits;
    }
    return '';
  }

  function extractZaloPhone(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/zalo\.me\/g\/|zaloapp\.com\/qr\//i.test(s)) return '';
    const zaloNumMatch = s.match(/zalo\.me\/(\+?[\d.\-\s]{8,15})/i);
    const candidate = zaloNumMatch ? zaloNumMatch[1] : (/https?:\/\//i.test(s) ? '' : s);
    if (!candidate) return '';
    let digits = candidate.replace(/\D/g, '');
    if (digits.startsWith('84') && digits.length === 11) {
      digits = '0' + digits.slice(2);
    }
    return digits.length >= 8 && digits.length <= 12 ? digits : '';
  }

  function normalizeFacebookHref(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const urlMatch = s.match(/https?:\/\/[^\s"'<>]+/i);
    if (urlMatch) return urlMatch[0].replace(/[.,;!?)]+$/, '');
    const bareMatch = s.match(/(?:(?:www\.|m\.)?facebook\.com|fb\.com)\/[^\s"'<>]+/i);
    if (bareMatch) return 'https://' + bareMatch[0].replace(/[.,;!?)]+$/, '');
    const handle = s.replace(/^@/, '');
    if (/^[A-Za-z0-9._-]{3,80}$/.test(handle)) {
      return 'https://www.facebook.com/' + handle;
    }
    return '';
  }

  // --- Zalo Suggestion Modal (for viewers) ---
  function openZaloSuggestionModal(member, adminZalo) {
    const saved = (GiaPha.storage && GiaPha.storage.getZaloSender && GiaPha.storage.getZaloSender()) || { name: '', phone: '' };
    const zaloHref = normalizeZaloHref(adminZalo);
    const isZaloGroup = /zalo\.me\/g\//i.test(zaloHref);
    const adminPhone = isZaloGroup ? '' : extractZaloPhone(adminZalo);
    const zaloBtnLabel = isZaloGroup ? '💬 Mở Nhóm Zalo gia đình' : '💬 Nhắn tin Zalo cho Admin';

    const friendWarnHtml =
      zaloHref && !isZaloGroup
        ? `<div class="alert-box alert-warn" style="margin-bottom:10px;font-size:0.84rem">` +
          (adminPhone
            ? `⚠️ <strong>Chưa kết bạn Zalo với Admin?</strong> Nếu bấm mở Zalo báo không tìm thấy hoặc không nhắn tin được, vui lòng mở app Zalo tìm số <strong><code>${esc(adminPhone)}</code></strong> để <strong>Kết bạn</strong> với Admin trước, rồi dán tin nhắn góp ý gửi nhé!` +
              `<div style="margin-top:6px"><button type="button" class="btn btn-outline btn-sm" id="zl-copy-admin-phone">📋 Sao chép SĐT Admin (${esc(adminPhone)})</button></div>`
            : `⚠️ <strong>Chưa kết bạn Zalo với Admin?</strong> Nếu bấm mở Zalo mà không nhắn tin được, vui lòng bấm <strong>Kết bạn</strong> với Admin trên Zalo trước, rồi dán tin nhắn góp ý gửi nhé!`) +
          `</div>`
        : '';

    const bodyHtml =
      `<div class="alert-box alert-info">Điền thông tin cần sửa hoặc bổ sung cho <strong>${esc(member.fullName)}</strong> (mã <code>${esc(member.id)}</code>), sau đó gửi trực tiếp hoặc sao chép gửi Zalo cho Admin duyệt.</div>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label">Tên của bạn</label><input class="form-input" id="zl-name" value="${esc(saved.name)}" placeholder="VD: Anh Minh (chi trưởng)"/></div>` +
      `<div class="form-group"><label class="form-label">SĐT / Zalo (tùy chọn)</label><input class="form-input" id="zl-phone" value="${esc(saved.phone)}" placeholder="09xx..."/></div>` +
      `</div>` +
      `<div class="form-group"><label class="form-label">Mục cần bổ sung</label>` +
      `<select class="form-select" id="zl-field">` +
      `<option>Cập nhật ngày sinh / ngày giỗ</option>` +
      `<option>Thêm con cháu / vợ chồng</option>` +
      `<option>Cập nhật SĐT / Zalo / Facebook</option>` +
      `<option>Cập nhật nơi an táng / tọa độ mộ</option>` +
      `<option>Sửa họ tên / tiểu sử</option>` +
      `<option>Gửi ảnh đại diện / Album</option>` +
      `</select></div>` +
      `<div class="form-group"><label class="form-label">Nội dung chi tiết *</label>` +
      `<textarea class="form-textarea" id="zl-msg" placeholder="Ghi rõ thông tin chính xác cần bổ sung..."></textarea></div>` +
      (zaloHref
        ? `<div class="form-group" style="margin-bottom:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap"><a class="btn btn-outline btn-sm" id="zl-open-zalo" href="${esc(zaloHref)}" target="_blank" rel="noopener">${zaloBtnLabel}</a><span class="form-hint" style="margin:0">Nếu đã nhập nội dung, bấm mở Zalo sẽ tự sao chép tin nhắn sẵn để bạn dán.</span></div>`
        : '') +
      friendWarnHtml +
      `<div id="zl-preview-wrap" class="hidden form-group"><label class="form-label">Tin nhắn chuẩn hóa</label><textarea class="form-textarea" id="zl-preview" readonly style="min-height:110px;font-size:0.86rem"></textarea></div>`;

    const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const modal = openModal(
      'Gửi thông tin bổ sung (Zalo)',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="zl-cancel">Đóng</button>` +
      (canShare ? `<button type="button" class="btn btn-gold" id="zl-share">📤 Gửi ngay</button>` : '') +
      `<button type="button" class="btn btn-primary" id="zl-copy">Sao chép tin nhắn</button>`
    );

    const buildAndSave = () => {
      const message = document.getElementById('zl-msg').value.trim();
      if (!message) {
        showToast('Vui lòng nhập nội dung cần bổ sung.', 'error');
        return null;
      }
      const senderName = document.getElementById('zl-name').value.trim();
      const senderPhone = document.getElementById('zl-phone').value.trim();
      if (GiaPha.storage && GiaPha.storage.setZaloSender) {
        GiaPha.storage.setZaloSender({ name: senderName, phone: senderPhone });
      }
      const txt = GiaPha.export.buildZaloMessage(member, {
        senderName,
        senderPhone,
        field: document.getElementById('zl-field').value,
        message
      });
      const prevWrap = document.getElementById('zl-preview-wrap');
      const prev = document.getElementById('zl-preview');
      prevWrap.classList.remove('hidden');
      prev.value = txt;
      return txt;
    };

    document.getElementById('zl-cancel').addEventListener('click', modal.close);
    const copyAdminPhoneBtn = document.getElementById('zl-copy-admin-phone');
    if (copyAdminPhoneBtn && adminPhone) {
      copyAdminPhoneBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(adminPhone);
        } catch (e) {
          const tmp = document.createElement('textarea');
          tmp.value = adminPhone;
          tmp.style.position = 'fixed';
          tmp.style.opacity = '0';
          document.body.appendChild(tmp);
          tmp.select();
          try {
            document.execCommand('copy');
          } catch (_) {}
          document.body.removeChild(tmp);
        }
        showToast('Đã sao chép SĐT Admin (' + adminPhone + ') — hãy dán vào ô Tìm kiếm Zalo để Kết bạn!', 'success');
      });
    }
    const openZaloBtn = document.getElementById('zl-open-zalo');
    if (openZaloBtn) {
      openZaloBtn.addEventListener('click', () => {
        const msgInput = document.getElementById('zl-msg');
        if (msgInput && msgInput.value.trim()) {
          const txt = buildAndSave();
          if (txt && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(txt).catch(() => {});
          }
          showToast('Đã sao chép nội dung — bạn chỉ cần Dán & Gửi trong Zalo!', 'success');
        }
      });
    }
    const shareBtn = document.getElementById('zl-share');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        const txt = buildAndSave();
        if (!txt) return;
        try {
          await navigator.share({ title: 'Bổ sung thông tin Gia Phả', text: txt });
        } catch (e) {}
      });
    }
    document.getElementById('zl-copy').addEventListener('click', async () => {
      const txt = buildAndSave();
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Đã sao chép! Bạn hãy dán gửi vào Zalo cho Admin.', 'success');
      } catch (e) {
        const prev = document.getElementById('zl-preview');
        prev.select();
        document.execCommand('copy');
        showToast('Đã chọn sẵn nội dung để bạn sao chép.', 'success');
      }
    });
  }

  // --- Data Integrity Checker Modal ---
  function openIntegrityModal(data, onJumpMember) {
    const issues = GiaPha.graph.validateData(data);
    let bodyHtml = '';
    if (issues.length === 0) {
      bodyHtml = `<div class="alert-box alert-success"><strong>Tuyệt vời!</strong> Không phát hiện lỗi logic nào trong toàn bộ gia phả (${Object.keys(data.members).length} thành viên).</div>`;
    } else {
      const errs = issues.filter((i) => i.severity === 'error').length;
      const warns = issues.length - errs;
      bodyHtml =
        `<div class="alert-box alert-warn">Phát hiện <strong>${errs}</strong> lỗi nghiêm trọng và <strong>${warns}</strong> cảnh báo cần lưu ý:</div>` +
        issues
          .map(
            (it) =>
              `<div class="issue-item ${it.severity}">` +
              `<div><strong>${esc(it.title)}</strong><div style="font-size:0.82rem;color:var(--ink-muted)">${esc(it.detail)}</div></div>` +
              (it.memberId && data.members[it.memberId]
                ? `<button type="button" class="btn btn-outline btn-sm" data-jump="${esc(it.memberId)}">Xem</button>`
                : '') +
              `</div>`
          )
          .join('');
    }
    const modal = openModal(
      'Kiểm tra tính toàn vẹn dữ liệu',
      bodyHtml,
      `<button type="button" class="btn btn-primary" id="ic-close">Đóng</button>`,
      { wide: true }
    );
    modal.body.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-jump');
        modal.close();
        if (onJumpMember) onJumpMember(id);
      });
    });
    document.getElementById('ic-close').addEventListener('click', modal.close);
  }

  // --- Unified Share & QR Modal (Zalo/SMS Invite Card + QR Code) ---
  function openQRModal(arg) {
    const ctx =
      typeof arg === 'string'
        ? { familyName: arg, meta: { familyName: arg } }
        : arg || {};
    const meta = ctx.meta || { familyName: ctx.familyName || 'Gia Phả Dòng Họ' };
    const familyName = meta.familyName || ctx.familyName || 'Gia Phả Dòng Họ';
    const basePage =
      typeof location !== 'undefined' && location.protocol !== 'file:'
        ? location.href.split('#')[0].split('?')[0]
        : 'https://ten-tai-khoan.github.io/gia-pha/';
    const defaultUrl = ctx.url || basePage;
    const hasPass = Boolean(ctx.passcode);
    const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    const bodyHtml =
      `<div class="qr-container">` +
      `<canvas id="qr-canvas"></canvas>` +
      `<div id="qr-error" class="alert-box alert-danger hidden"></div>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="qr-url">Đường link chia sẻ${ctx.label ? ' (' + esc(ctx.label) + ')' : ''}</label>` +
      `<input class="form-input" id="qr-url" type="url" value="${esc(defaultUrl)}"/>` +
      `<div class="form-hint">Quét mã QR bằng camera điện thoại để mở nhanh.</div>` +
      `</div>` +
      (hasPass
        ? `<div class="form-group"><label class="checkbox-row" style="font-size:0.86rem"><input type="checkbox" id="qr-inc-pass"/> Kèm Mã dòng họ vào lời mời (chỉ gửi trong nhóm gia đình riêng tư)</label></div>`
        : '') +
      `<div class="form-group" style="margin-bottom:0">` +
      `<label class="form-label" for="qr-invite-preview">Lời mời mẫu (Zalo / SMS)</label>` +
      `<textarea class="form-textarea" id="qr-invite-preview" readonly style="min-height:92px;font-size:0.84rem"></textarea>` +
      `</div>`;

    const modal = openModal(
      ctx.label ? 'Chia sẻ: ' + ctx.label : 'Chia sẻ Gia Phả & Mã QR',
      bodyHtml,
      `<button type="button" class="btn btn-outline btn-sm" id="qr-dl">Tải ảnh QR</button>` +
      `<button type="button" class="btn btn-outline btn-sm" id="qr-copy">Chép link</button>` +
      (canShare ? `<button type="button" class="btn btn-gold btn-sm" id="qr-native-share">📤 Chia sẻ</button>` : '') +
      `<button type="button" class="btn btn-primary btn-sm" id="qr-copy-invite">Chép lời mời</button>`,
      { wide: true }
    );

    const canvas = document.getElementById('qr-canvas');
    const urlInput = document.getElementById('qr-url');
    const errEl = document.getElementById('qr-error');
    const incPassEl = document.getElementById('qr-inc-pass');
    const inviteEl = document.getElementById('qr-invite-preview');

    const getInviteText = () =>
      GiaPha.export.buildShareInviteMessage(meta, urlInput.value.trim() || defaultUrl, {
        label: ctx.label || '',
        includePasscode: Boolean(incPassEl && incPassEl.checked),
        passcode: ctx.passcode || ''
      });

    const draw = () => {
      const targetUrl = urlInput.value.trim() || defaultUrl;
      inviteEl.value = getInviteText();
      try {
        errEl.classList.add('hidden');
        canvas.classList.remove('hidden');
        GiaPha.qr.renderToCanvas(canvas, targetUrl, {
          size: 220,
          foreground: '#2A1F1A',
          background: '#FFFFFF'
        });
      } catch (e) {
        canvas.classList.add('hidden');
        errEl.classList.remove('hidden');
        errEl.textContent = e.message;
      }
    };

    urlInput.addEventListener('input', draw);
    if (incPassEl) incPassEl.addEventListener('change', draw);
    document.getElementById('qr-dl').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = 'ma-qr-gia-pha.png';
      a.click();
    });
    document.getElementById('qr-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(urlInput.value.trim());
        showToast('Đã sao chép đường link!', 'success');
      } catch (e) {
        urlInput.select();
        document.execCommand('copy');
        showToast('Đã sao chép đường link!', 'success');
      }
    });
    document.getElementById('qr-copy-invite').addEventListener('click', async () => {
      const txt = getInviteText();
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Đã sao chép lời mời! Bạn dán gửi nhóm Zalo dòng họ nhé.', 'success');
      } catch (e) {
        inviteEl.select();
        document.execCommand('copy');
        showToast('Đã chọn sẵn lời mời để bạn sao chép.', 'success');
      }
    });
    const nativeBtn = document.getElementById('qr-native-share');
    if (nativeBtn) {
      nativeBtn.addEventListener('click', async () => {
        try {
          await navigator.share({
            title: familyName,
            text: getInviteText(),
            url: urlInput.value.trim() || defaultUrl
          });
        } catch (e) {}
      });
    }
    draw();
  }

  // --- Admin Login / GitHub Config Modal (Auto-detect + Connection Test) ---
  function openAdminConfigModal(currentCfg, callbacks) {
    const autoRepo = GiaPha.export.detectGitHubRepoFromLocation ? GiaPha.export.detectGitHubRepoFromLocation() : null;
    const cfg = Object.assign(
      { owner: '', repo: '', branch: 'main', path: 'data.json', pat: '' },
      currentCfg || {}
    );
    if (!cfg.owner && autoRepo) cfg.owner = autoRepo.owner;
    if (!cfg.repo && autoRepo) cfg.repo = autoRepo.repo;
    const isOffline = typeof location !== 'undefined' && location.protocol === 'file:';

    const bodyHtml =
      `<div class="alert-box alert-info">` +
      (isOffline
        ? 'Đang chạy ngoại tuyến (<code>file://</code>). Bạn có thể chỉnh sửa và lưu nháp cục bộ ngay, hoặc nhập cấu hình GitHub để đồng bộ khi có mạng.'
        : 'Thông tin GitHub &amp; Token chỉ lưu cục bộ trong trình duyệt này (<code>localStorage</code>), tuyệt đối không ghi vào mã nguồn.') +
      (autoRepo && !(currentCfg && currentCfg.owner)
        ? `<div style="margin-top:4px">✨ Đã tự điền Owner/Repo từ đường link GitHub Pages hiện tại.</div>`
        : '') +
      `</div>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label">GitHub Owner (Tài khoản)</label><input class="form-input" id="gh-owner" value="${esc(cfg.owner)}" placeholder="vd: nguyenvanminh"/></div>` +
      `<div class="form-group"><label class="form-label">Repository</label><input class="form-input" id="gh-repo" value="${esc(cfg.repo)}" placeholder="vd: gia-pha"/></div>` +
      `</div>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label">Branch</label><input class="form-input" id="gh-branch" value="${esc(cfg.branch || 'main')}" placeholder="main"/></div>` +
      `<div class="form-group"><label class="form-label">Đường dẫn file</label><input class="form-input" id="gh-path" value="${esc(cfg.path || 'data.json')}" placeholder="data.json"/></div>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label">Fine-grained Personal Access Token (quyền Contents: Read &amp; Write)</label>` +
      `<input class="form-input" id="gh-pat" type="password" value="${esc(cfg.pat)}" placeholder="github_pat_..." autocomplete="off"/>` +
      `<div class="form-hint"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Mở trang tạo Token GitHub →</a> (chỉ cấp quyền <em>Contents: Read &amp; write</em> cho đúng Repo gia phả).</div>` +
      `</div>` +
      `<div id="gh-test-result" class="hidden"></div>`;

    const footerHtml =
      (cfg.pat || callbacks.isAdmin
        ? `<button type="button" class="btn btn-danger btn-sm" id="gh-logout" style="margin-right:auto">Xóa Token / Đăng xuất</button>`
        : '') +
      `<button type="button" class="btn btn-outline btn-sm" id="gh-test">🔍 Kiểm tra kết nối</button>` +
      `<button type="button" class="btn btn-outline btn-sm" id="gh-local-only">Chỉ sửa nháp</button>` +
      `<button type="button" class="btn btn-primary btn-sm" id="gh-save">Lưu &amp; Mở Admin</button>`;

    const modal = openModal('Cấu hình Quản trị (Admin)', bodyHtml, footerHtml, { wide: true });

    const readForm = () => ({
      owner: document.getElementById('gh-owner').value.trim(),
      repo: document.getElementById('gh-repo').value.trim(),
      branch: document.getElementById('gh-branch').value.trim() || 'main',
      path: document.getElementById('gh-path').value.trim() || 'data.json',
      pat: document.getElementById('gh-pat').value.trim()
    });

    const testBtn = document.getElementById('gh-test');
    const testOut = document.getElementById('gh-test-result');
    testBtn.addEventListener('click', async () => {
      testBtn.disabled = true;
      testBtn.textContent = 'Đang kiểm tra…';
      testOut.className = 'hidden';
      try {
        const res = await GiaPha.export.testGitHubConnection(readForm());
        testOut.className = 'alert-box ' + (res.ok ? 'alert-success' : 'alert-danger');
        testOut.textContent = res.message;
      } catch (e) {
        testOut.className = 'alert-box alert-danger';
        testOut.textContent = 'Lỗi mạng: ' + e.message;
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = '🔍 Kiểm tra kết nối';
      }
    });

    const logoutBtn = document.getElementById('gh-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        callbacks.onLogout();
        modal.close();
      });
    }
    document.getElementById('gh-local-only').addEventListener('click', () => {
      callbacks.onEnableLocal();
      modal.close();
    });
    document.getElementById('gh-save').addEventListener('click', () => {
      callbacks.onSaveConfig(readForm());
      modal.close();
    });
  }

  // --- Family Metadata & Phả ký Settings Modal (Admin) ---
  function openFamilyMetaModal(data, onSave) {
    const meta = data.meta || {};
    const initialHref = normalizeZaloHref(meta.adminZalo || '');
    const bodyHtml =
      `<div class="form-group"><label class="form-label">Tên dòng họ / Tiêu đề Gia phả</label><input class="form-input" id="fm-name" value="${esc(meta.familyName)}"/></div>` +
      `<div class="form-group"><label class="form-label">Quê quán / Nơi phát tích</label><input class="form-input" id="fm-origin" value="${esc(meta.originPlace)}" placeholder="VD: Làng ..., Huyện ..., Tỉnh ..."/></div>` +
      `<div class="form-group"><label class="form-label">Link Nhóm Zalo / Link QR hoặc SĐT Zalo Admin (tùy chọn)</label><input class="form-input" id="fm-zalo" value="${esc(meta.adminZalo || '')}" placeholder="VD: https://zalo.me/g/... hoặc https://zaloapp.com/qr/p/... hoặc 0912345678"/>` +
      `<div class="form-hint">Khuyên dùng <strong>Link Nhóm Zalo gia đình</strong> (<code>https://zalo.me/g/...</code>) hoặc <strong>Link Mã QR Zalo</strong> (<code>https://zaloapp.com/qr/p/...</code>) vì Zalo trên iPhone đôi khi chặn mở trực tiếp theo SĐT.</div>` +
      `<div id="fm-zalo-test-wrap" class="${initialHref ? '' : 'hidden'}" style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">` +
      `<a class="btn btn-outline btn-sm" id="fm-zalo-test" href="${esc(initialHref || '#')}" target="_blank" rel="noopener">Mở thử link Zalo</a>` +
      `<code id="fm-zalo-preview" style="font-size:0.78rem;word-break:break-all">${esc(initialHref)}</code>` +
      `</div></div>` +
      `<div class="form-group"><label class="form-label">Mã khóa giao diện (tùy chọn khi KHÔNG mã hóa AES-256)</label><input class="form-input" id="fm-pass" value="${esc(meta.viewerPasscode)}" placeholder="Để trống nếu dùng mã hóa đầu cuối AES-256 hoặc mở tự do"/>` +
      `<div class="form-hint">Để bảo vệ tuyệt đối dữ liệu trên Repo Public, hãy dùng mục <strong>Mã hóa dữ liệu (AES-256-GCM)</strong> trong thanh Admin.</div></div>` +
      `<div class="form-group"><label class="form-label">Nội dung Phả ký</label><textarea class="form-textarea" id="fm-phaky" style="min-height:170px">${esc(meta.phaKy)}</textarea></div>`;

    const modal = openModal(
      'Cài đặt Gia Phả & Phả ký',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="fm-cancel">Hủy</button>` +
      `<button type="button" class="btn btn-primary" id="fm-save">Lưu thay đổi</button>`,
      { wide: true }
    );
    const zaloInput = document.getElementById('fm-zalo');
    const zaloTestWrap = document.getElementById('fm-zalo-test-wrap');
    const zaloTestLink = document.getElementById('fm-zalo-test');
    const zaloPreview = document.getElementById('fm-zalo-preview');
    const syncZaloPreview = () => {
      const normalized = normalizeZaloHref(zaloInput.value);
      if (normalized) {
        zaloTestWrap.classList.remove('hidden');
        zaloTestLink.href = normalized;
        zaloPreview.textContent = normalized;
      } else {
        zaloTestWrap.classList.add('hidden');
        zaloTestLink.href = '#';
        zaloPreview.textContent = '';
      }
    };
    zaloInput.addEventListener('input', syncZaloPreview);

    document.getElementById('fm-cancel').addEventListener('click', modal.close);
    document.getElementById('fm-save').addEventListener('click', () => {
      const name = document.getElementById('fm-name').value.trim();
      if (!name) {
        showToast('Tên dòng họ không được để trống.', 'error');
        return;
      }
      const rawZalo = zaloInput.value.trim();
      const normZalo = normalizeZaloHref(rawZalo);
      const savedZalo = /https?:\/\/|zalo\.me|zaloapp\.com/i.test(rawZalo) && normZalo ? normZalo : rawZalo;
      onSave({
        familyName: name,
        originPlace: document.getElementById('fm-origin').value.trim(),
        adminZalo: savedZalo,
        viewerPasscode: document.getElementById('fm-pass').value.trim(),
        phaKy: document.getElementById('fm-phaky').value
      });
      modal.close();
    });
  }

  // --- Encryption Settings Modal (AES-256-GCM / PBKDF2-SHA256 200,000 rounds) ---
  function openEncryptionModal(ctx) {
    const supported = GiaPha.crypto && GiaPha.crypto.isSupported();
    const isEnabled = Boolean(ctx.enabled);
    const currentCode = ctx.passcode || '';

    const statusHtml = supported
      ? isEnabled
        ? `<div class="alert-box alert-success"><strong>🔒 Đang BẬT mã hóa AES-256-GCM</strong> (PBKDF2-SHA256, 200.000 vòng lặp). Mỗi lần xuất bản sẽ tự sinh mới <code>salt</code> (16 byte) &amp; <code>iv</code> (12 byte).</div>`
        : `<div class="alert-box alert-warn"><strong>Chưa bật mã hóa đầu cuối.</strong> File <code>data.json</code> đang lưu dạng văn bản thường. Hãy bật mã hóa nếu bạn đặt GitHub Repo ở chế độ Public.</div>`
      : `<div class="alert-box alert-danger"><strong>Web Crypto API không khả dụng</strong> (do đang mở qua giao thức không bảo mật như <code>file://</code>). Vui lòng mở qua link <strong>HTTPS</strong> hoặc <strong>localhost</strong> để bật mã hóa AES-256-GCM.</div>`;

    const bodyHtml =
      statusHtml +
      `<div class="form-group">` +
      `<label class="checkbox-row">` +
      `<input type="checkbox" id="enc-toggle" ${isEnabled ? 'checked' : ''} ${supported ? '' : 'disabled'}/>` +
      `Bật mã hóa đầu cuối AES-256-GCM cho <code>data.json</code>` +
      `</label>` +
      `</div>` +
      `<div id="enc-fields" class="${isEnabled ? '' : 'hidden'}">` +
      `<div class="form-group">` +
      `<label class="form-label" for="enc-pass1">${isEnabled ? 'Mã dòng họ (giữ nguyên hoặc nhập mã mới để đổi)' : 'Đặt Mã dòng họ *'}</label>` +
      `<input class="form-input" id="enc-pass1" type="password" value="${esc(currentCode)}" placeholder="Nhập Mã dòng họ bí mật…" autocomplete="new-password"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="form-label" for="enc-pass2">Nhập lại Mã dòng họ *</label>` +
      `<input class="form-input" id="enc-pass2" type="password" value="${esc(currentCode)}" placeholder="Xác nhận lại Mã dòng họ…" autocomplete="new-password"/>` +
      `</div>` +
      `<div class="form-group">` +
      `<label class="checkbox-row" style="font-weight:400;font-size:0.86rem"><input type="checkbox" id="enc-show"/> Hiện mã để kiểm tra</label>` +
      `</div>` +
      `<div class="alert-box alert-info" style="font-size:0.82rem;margin-bottom:0">` +
      `<strong>Lưu ý quan trọng:</strong> Vì không có server riêng, nếu quên Mã dòng họ sẽ <strong>không thể khôi phục</strong> file <code>data.json</code> đã mã hóa. Hãy cất giữ bản sao mật khẩu ở nơi an toàn (và nên lưu thêm 1 bản backup chưa mã hóa ở máy cá nhân).` +
      `</div></div>`;

    const footerHtml =
      `<button type="button" class="btn btn-outline" id="enc-cancel">Đóng</button>` +
      `<button type="button" class="btn btn-primary" id="enc-save" ${supported ? '' : 'disabled'}>Áp dụng cài đặt</button>`;

    const modal = openModal('Bật/Tắt mã hóa & Đổi Mã dòng họ', bodyHtml, footerHtml);
    const toggle = document.getElementById('enc-toggle');
    const fields = document.getElementById('enc-fields');
    const p1 = document.getElementById('enc-pass1');
    const p2 = document.getElementById('enc-pass2');
    const showChk = document.getElementById('enc-show');

    toggle.addEventListener('change', () => {
      fields.classList.toggle('hidden', !toggle.checked);
    });
    showChk.addEventListener('change', () => {
      const t = showChk.checked ? 'text' : 'password';
      p1.type = t;
      p2.type = t;
    });
    document.getElementById('enc-cancel').addEventListener('click', modal.close);
    document.getElementById('enc-save').addEventListener('click', async () => {
      const wantEnc = toggle.checked;
      if (wantEnc) {
        const v1 = p1.value;
        const v2 = p2.value;
        if (!v1 || !v1.trim()) {
          showToast('Vui lòng nhập Mã dòng họ.', 'error');
          p1.focus();
          return;
        }
        if (v1 !== v2) {
          showToast('Hai lần nhập Mã dòng họ chưa khớp nhau.', 'error');
          p2.focus();
          return;
        }
        const btn = document.getElementById('enc-save');
        btn.disabled = true;
        btn.textContent = 'Đang mã hóa…';
        try {
          await ctx.onSave({ enabled: true, passcode: v1 });
          modal.close();
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Áp dụng cài đặt';
          showToast(err.message || 'Lỗi khi mã hóa dữ liệu.', 'error');
        }
      } else {
        await ctx.onSave({ enabled: false, passcode: '' });
        modal.close();
      }
    });
  }

  // --- Offline HTML Snapshot Choice Modal ---
  function openOfflineSnapshotModal(ctx) {
    const supported = GiaPha.crypto && GiaPha.crypto.isSupported();
    const defaultPass = ctx.passcode || '';
    const bodyHtml =
      `<div class="alert-box alert-info" style="font-size:0.86rem">Chọn định dạng cho file HTML độc lập (nhúng trọn giao diện và dữ liệu gia phả):</div>` +
      `<div class="form-group" style="padding:12px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface)">` +
      `<div style="font-weight:700;color:var(--crimson);margin-bottom:4px">1. Xuất bản đã mã hóa (AES-256-GCM)</div>` +
      `<div style="font-size:0.82rem;color:var(--ink-muted);margin-bottom:8px">Bảo mật toàn bộ họ tên &amp; ảnh đại diện. Người xem cần nhập Mã dòng họ và mở qua đường link <strong>HTTPS</strong> hoặc <strong>localhost</strong>.</div>` +
      (supported
        ? `<div id="snap-pass-wrap" class="form-group" style="margin-bottom:8px">` +
          `<input class="form-input" id="snap-pass" type="password" value="${esc(defaultPass)}" placeholder="Nhập Mã dòng họ để mã hóa file HTML…" autocomplete="new-password"/>` +
          `</div>` +
          `<button type="button" class="btn btn-primary btn-sm" id="snap-btn-enc">🔒 Tải bản HTML đã mã hóa</button>`
        : `<div class="alert-box alert-danger" style="margin-bottom:0;font-size:0.8rem">Trình duyệt đang tắt <code>crypto.subtle</code> (file://), không thể mã hóa tại đây.</div>`) +
      `</div>` +
      `<div class="form-group" style="padding:12px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);margin-bottom:0">` +
      `<div style="font-weight:700;color:var(--ink);margin-bottom:4px">2. Xuất bản mở trực tiếp (Không mã hóa)</div>` +
      `<div style="font-size:0.82rem;color:var(--ink-muted);margin-bottom:8px">Dùng để gửi riêng cho máy tính cá nhân — nhấp đúp mở xem ngay qua <code>file://</code>, không cần mạng hay server.</div>` +
      `<button type="button" class="btn btn-outline btn-sm" id="snap-btn-plain">📄 Tải bản HTML mở trực tiếp</button>` +
      `</div>`;

    const modal = openModal(
      'Xuất 1 file HTML độc lập (Offline Snapshot)',
      bodyHtml,
      `<button type="button" class="btn btn-ghost" id="snap-cancel">Đóng</button>`
    );

    document.getElementById('snap-cancel').addEventListener('click', modal.close);
    const encBtn = document.getElementById('snap-btn-enc');
    if (encBtn) {
      encBtn.addEventListener('click', async () => {
        const code = document.getElementById('snap-pass').value;
        if (!code || !code.trim()) {
          showToast('Vui lòng nhập Mã dòng họ để mã hóa bản HTML.', 'error');
          document.getElementById('snap-pass').focus();
          return;
        }
        encBtn.disabled = true;
        encBtn.textContent = 'Đang mã hóa…';
        try {
          await ctx.onExport({ encrypted: true, passcode: code });
          modal.close();
        } catch (err) {
          encBtn.disabled = false;
          encBtn.textContent = '🔒 Tải bản HTML đã mã hóa';
          showToast(err.message, 'error');
        }
      });
    }
    document.getElementById('snap-btn-plain').addEventListener('click', async () => {
      const btn = document.getElementById('snap-btn-plain');
      btn.disabled = true;
      try {
        await ctx.onExport({ encrypted: false, passcode: '' });
        modal.close();
      } catch (err) {
        btn.disabled = false;
        showToast(err.message, 'error');
      }
    });
  }

  // --- Export data.json Choice Modal (when encryption is active) ---
  function openExportJsonModal(ctx) {
    const bodyHtml =
      `<div class="alert-box alert-info" style="font-size:0.86rem">Chế độ mã hóa <strong>AES-256-GCM</strong> đang bật. Bạn muốn tải file <code>data.json</code> ở dạng nào?</div>` +
      `<div class="menu-list">` +
      `<button type="button" class="menu-item-btn" id="ej-enc"><span><strong>🔒 Xuất bản đã mã hóa (Khuyên dùng cho GitHub)</strong><span class="sub">An toàn khi đưa lên Repo Public, cần Mã dòng họ để mở</span></span></button>` +
      `<button type="button" class="menu-item-btn" id="ej-plain"><span><strong>📄 Xuất bản gốc chưa mã hóa (Backup cá nhân)</strong><span class="sub">Chỉ lưu trữ riêng tư trên máy tính an toàn để phòng quên mã</span></span></button>` +
      `</div>`;
    const modal = openModal(
      'Xuất file data.json',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="ej-cancel">Hủy</button>`
    );
    document.getElementById('ej-cancel').addEventListener('click', modal.close);
    document.getElementById('ej-enc').addEventListener('click', async () => {
      await ctx.onExport(true);
      modal.close();
    });
    document.getElementById('ej-plain').addEventListener('click', async () => {
      await ctx.onExport(false);
      modal.close();
    });
  }

  // --- Decrypt Imported Encrypted File Modal ---
  function openDecryptFileModal(onSubmit) {
    const supported = GiaPha.crypto && GiaPha.crypto.isSupported();
    const bodyHtml = supported
      ? `<div class="alert-box alert-info" style="font-size:0.86rem">File <code>data.json</code> này đã được mã hóa <strong>AES-256-GCM</strong>. Vui lòng nhập Mã dòng họ để giải mã và nạp vào ứng dụng.</div>` +
        `<div class="form-group"><label class="form-label" for="df-pass">Mã dòng họ *</label><input class="form-input" id="df-pass" type="password" placeholder="Nhập Mã dòng họ…" autocomplete="off"/></div>` +
        `<div id="df-err" class="alert-box alert-danger hidden" style="margin-bottom:0"></div>`
      : `<div class="alert-box alert-danger">File này đã được mã hóa AES-256-GCM nhưng trình duyệt đang tắt <code>crypto.subtle</code> (giao thức <code>file://</code>). Vui lòng mở ứng dụng qua <strong>HTTPS</strong> hoặc <strong>localhost</strong> để giải mã.</div>`;

    const modal = openModal(
      'Giải mã file data.json',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="df-cancel">Hủy</button>` +
      (supported ? `<button type="button" class="btn btn-primary" id="df-ok">Giải mã &amp; Nhập</button>` : '')
    );

    document.getElementById('df-cancel').addEventListener('click', modal.close);
    const okBtn = document.getElementById('df-ok');
    if (okBtn) {
      const submit = async () => {
        const passEl = document.getElementById('df-pass');
        const errEl = document.getElementById('df-err');
        errEl.classList.add('hidden');
        okBtn.disabled = true;
        okBtn.textContent = 'Đang giải mã…';
        try {
          await onSubmit(passEl.value);
          modal.close();
        } catch (err) {
          okBtn.disabled = false;
          okBtn.textContent = 'Giải mã & Nhập';
          errEl.textContent = err.message || 'Mã dòng họ chưa đúng, vui lòng kiểm tra lại';
          errEl.classList.remove('hidden');
          passEl.select();
        }
      };
      okBtn.addEventListener('click', submit);
      document.getElementById('df-pass').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      });
    }
  }

  // --- Generic Confirm Modal (for safe Delete / Import / Discard) ---
  function openConfirmModal(opts) {
    const o = opts || {};
    const modal = openModal(
      o.title || 'Xác nhận thao tác',
      `<div style="font-size:0.92rem;line-height:1.55">${o.messageHtml || esc(o.message || '')}</div>`,
      `<button type="button" class="btn btn-outline" id="cf-cancel">${esc(o.cancelText || 'Hủy')}</button>` +
      `<button type="button" class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" id="cf-ok">${esc(o.confirmText || 'Đồng ý')}</button>`
    );
    document.getElementById('cf-cancel').addEventListener('click', modal.close);
    document.getElementById('cf-ok').addEventListener('click', async () => {
      modal.close();
      if (o.onConfirm) await o.onConfirm();
    });
  }

  // --- Quick Setup Wizard ("Thiết lập dòng họ mới" / Replace Sample Data) ---
  function openQuickSetupModal(ctx) {
    const supported = GiaPha.crypto && GiaPha.crypto.isSupported();
    const bodyHtml =
      `<div class="alert-box alert-info" style="font-size:0.86rem">Tạo nhanh cây gia phả mới cho dòng họ của bạn. (Bạn vẫn có thể bấm <strong>↩ Hoàn tác</strong> nếu muốn quay lại bản trước.)</div>` +
      `<div class="form-group"><label class="form-label" for="qs-fam">Tên dòng họ / Tiêu đề Gia phả *</label><input class="form-input" id="qs-fam" placeholder="VD: Gia Phả Họ Trần — Chi Trưởng"/></div>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label" for="qs-origin">Quê quán / Nơi phát tích</label><input class="form-input" id="qs-origin" placeholder="VD: Xã ..., Huyện ..., Tỉnh ..."/></div>` +
      `<div class="form-group"><label class="form-label" for="qs-zalo">Zalo Admin (tùy chọn)</label><input class="form-input" id="qs-zalo" placeholder="SĐT để người thân gửi góp ý"/></div>` +
      `</div>` +
      `<hr style="border:none;border-top:1px dashed var(--border-strong);margin:10px 0"/>` +
      `<h4 style="margin:6px 0 8px;color:var(--crimson)">Cụ Tổ (Đời 1) *</h4>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label" for="qs-f-name">Họ và tên Cụ Tổ *</label><input class="form-input" id="qs-f-name" placeholder="VD: Trần Văn Tổ"/></div>` +
      `<div class="form-group"><label class="form-label" for="qs-f-alias">Tên tự / Hiệu</label><input class="form-input" id="qs-f-alias" placeholder="VD: Cụ Phúc Đức"/></div>` +
      `</div>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label" for="qs-f-birth">Năm sinh (DL)</label><input class="form-input" id="qs-f-birth" placeholder="VD: 1920"/></div>` +
      `<div class="form-group"><label class="form-label" for="qs-f-death">Ngày Giỗ Âm lịch</label><input class="form-input" id="qs-f-death" placeholder="VD: 15/08 Nhâm Dần"/></div>` +
      `</div>` +
      `<div class="form-group"><label class="checkbox-row" style="font-size:0.88rem"><input type="checkbox" id="qs-f-dec" checked/> Cụ Tổ đã khuất</label></div>` +
      `<h4 style="margin:10px 0 8px;color:var(--crimson)">Cụ Bà (Tùy chọn)</h4>` +
      `<div class="form-row">` +
      `<div class="form-group"><label class="form-label" for="qs-m-name">Họ và tên Cụ Bà</label><input class="form-input" id="qs-m-name" placeholder="Để trống nếu thêm sau"/></div>` +
      `<div class="form-group"><label class="form-label" for="qs-m-death">Ngày Giỗ Âm lịch</label><input class="form-input" id="qs-m-death" placeholder="VD: 10/03 Ất Dậu"/></div>` +
      `</div>` +
      (supported
        ? `<hr style="border:none;border-top:1px dashed var(--border-strong);margin:10px 0"/>` +
          `<div class="form-group"><label class="checkbox-row" style="font-size:0.88rem"><input type="checkbox" id="qs-enc"/> Bật luôn mã hóa AES-256-GCM cho <code>data.json</code></label></div>` +
          `<div class="form-group hidden" id="qs-pass-wrap"><label class="form-label" for="qs-pass">Đặt Mã dòng họ</label><input class="form-input" id="qs-pass" type="password" placeholder="Nhập Mã dòng họ bí mật…" autocomplete="new-password"/></div>`
        : '');

    const modal = openModal(
      '✨ Thiết lập dòng họ mới',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="qs-cancel">Hủy</button>` +
      `<button type="button" class="btn btn-primary" id="qs-submit">Tạo gia phả của tôi</button>`,
      { wide: true }
    );

    const encChk = document.getElementById('qs-enc');
    const passWrap = document.getElementById('qs-pass-wrap');
    if (encChk && passWrap) {
      encChk.addEventListener('change', () => passWrap.classList.toggle('hidden', !encChk.checked));
    }

    document.getElementById('qs-cancel').addEventListener('click', modal.close);
    document.getElementById('qs-submit').addEventListener('click', async () => {
      const fam = document.getElementById('qs-fam').value.trim();
      const fName = document.getElementById('qs-f-name').value.trim();
      if (!fam || !fName) {
        showToast('Vui lòng nhập Tên dòng họ và Họ tên Cụ Tổ.', 'error');
        return;
      }
      const wantEnc = Boolean(encChk && encChk.checked);
      const pass = wantEnc ? document.getElementById('qs-pass').value : '';
      if (wantEnc && !pass.trim()) {
        showToast('Vui lòng nhập Mã dòng họ khi bật mã hóa.', 'error');
        return;
      }
      const mName = document.getElementById('qs-m-name').value.trim();
      await ctx.onCreate({
        meta: {
          familyName: fam,
          originPlace: document.getElementById('qs-origin').value.trim(),
          adminZalo: document.getElementById('qs-zalo').value.trim(),
          phaKy: 'Gia phả ' + fam + (document.getElementById('qs-origin').value.trim() ? ' — quê quán tại ' + document.getElementById('qs-origin').value.trim() : '') + '.',
          viewerPasscode: ''
        },
        father: {
          fullName: fName,
          alias: document.getElementById('qs-f-alias').value.trim(),
          gender: 'M',
          birthSolar: document.getElementById('qs-f-birth').value.trim(),
          isDeceased: document.getElementById('qs-f-dec').checked,
          deathLunar: document.getElementById('qs-f-dec').checked ? document.getElementById('qs-f-death').value.trim() : ''
        },
        mother: mName
          ? {
              fullName: mName,
              gender: 'F',
              isDeceased: true,
              deathLunar: document.getElementById('qs-m-death').value.trim()
            }
          : null,
        enableEncryption: wantEnc,
        passcode: pass
      });
      modal.close();
    });
  }

  // --- Pre-Publish Review Modal (Diff Summary + Integrity Warnings + Commit Message) ---
  function openPublishReviewModal(ctx) {
    const diff = ctx.diff || { added: [], updated: [], removed: [], metaChanged: false, unionsChanged: false, totalChanges: 0 };
    const issues = ctx.issues || [];
    const errors = issues.filter((i) => i.severity === 'error');
    const warns = issues.filter((i) => i.severity === 'warning');

    const pills = [];
    if (diff.added.length) pills.push(`<span class="diff-pill add">+${diff.added.length} thành viên mới</span>`);
    if (diff.updated.length) pills.push(`<span class="diff-pill mod">✎ ${diff.updated.length} chỉnh sửa</span>`);
    if (diff.removed.length) pills.push(`<span class="diff-pill del">🗑 ${diff.removed.length} đã xóa</span>`);
    if (diff.metaChanged) pills.push(`<span class="diff-pill mod">Thông tin dòng họ / Phả ký</span>`);
    if (diff.unionsChanged) pills.push(`<span class="diff-pill mod">Quan hệ / Thứ tự nhánh</span>`);

    const detailLines = [];
    if (diff.added.length) detailLines.push('<strong>Thêm mới:</strong> ' + diff.added.map((m) => esc(m.fullName)).slice(0, 8).join(', ') + (diff.added.length > 8 ? '…' : ''));
    if (diff.updated.length) detailLines.push('<strong>Chỉnh sửa:</strong> ' + diff.updated.map((m) => esc(m.fullName)).slice(0, 8).join(', ') + (diff.updated.length > 8 ? '…' : ''));
    if (diff.removed.length) detailLines.push('<strong>Đã xóa:</strong> ' + diff.removed.map((m) => esc(m.fullName)).slice(0, 8).join(', ') + (diff.removed.length > 8 ? '…' : ''));

    const partsMsg = [];
    if (diff.added.length) partsMsg.push('thêm ' + diff.added.length);
    if (diff.updated.length) partsMsg.push('sửa ' + diff.updated.length);
    if (diff.removed.length) partsMsg.push('xóa ' + diff.removed.length);
    const encTag = ctx.encryptionEnabled ? ' (mã hóa AES-256)' : '';
    const defaultCommit = 'Cập nhật gia phả' + encTag + (partsMsg.length ? ': ' + partsMsg.join(', ') : '') + ' — ' + new Date().toLocaleDateString('vi-VN');

    const bodyHtml =
      (ctx.encryptionEnabled
        ? `<div class="alert-box alert-success" style="font-size:0.84rem">🔒 Dữ liệu sẽ được <strong>tự động mã hóa AES-256-GCM</strong> (salt &amp; iv mới hoàn toàn) trước khi đẩy lên GitHub.</div>`
        : `<div class="alert-box alert-info" style="font-size:0.84rem">📄 Đang xuất bản dạng <code>data.json</code> chưa mã hóa. (Bật <strong>🔒 Mã hóa</strong> nếu Repo đặt Public.)</div>`) +
      (pills.length
        ? `<div class="diff-pills">${pills.join('')}</div>` +
          (detailLines.length ? `<div style="font-size:0.84rem;color:var(--ink-muted);margin-bottom:12px">${detailLines.join('<br/>')}</div>` : '')
        : `<div style="font-size:0.86rem;color:var(--ink-muted);margin-bottom:12px">Xuất bản lại toàn bộ dữ liệu hiện tại lên GitHub Pages.</div>`) +
      (errors.length
        ? `<div class="alert-box alert-danger" style="font-size:0.84rem"><strong>⚠ Có ${errors.length} lỗi logic dữ liệu:</strong> ${errors.slice(0, 3).map((e) => esc(e.title)).join('; ')}${errors.length > 3 ? '…' : ''}</div>`
        : warns.length
        ? `<div class="alert-box alert-warn" style="font-size:0.84rem">Có ${warns.length} cảnh báo nhẹ (VD: thiếu ngày giỗ Âm lịch). Bạn vẫn có thể xuất bản.</div>`
        : `<div class="alert-box alert-success" style="font-size:0.82rem;padding:7px 10px">✓ Kiểm tra logic: không có lỗi dữ liệu.</div>`) +
      `<div class="form-group" style="margin-bottom:0">` +
      `<label class="form-label" for="pr-commit-msg">Ghi chú phiên bản (Commit message)</label>` +
      `<input class="form-input" id="pr-commit-msg" value="${esc(defaultCommit)}"/>` +
      `</div>`;

    const modal = openModal(
      'Xem lại & Xuất bản lên Web',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="pr-cancel">Hủy</button>` +
      `<button type="button" class="btn btn-primary" id="pr-confirm">🚀 Xác nhận Xuất bản</button>`,
      { wide: true }
    );
    document.getElementById('pr-cancel').addEventListener('click', modal.close);
    document.getElementById('pr-confirm').addEventListener('click', () => {
      const msg = document.getElementById('pr-commit-msg').value.trim();
      modal.close();
      ctx.onConfirm(msg);
    });
  }

  // --- Union Manager Modal (Edit label, Reorder Vợ cả ↔ Vợ hai, Move child to another union) ---
  function openUnionEditModal(ctx) {
    const data = ctx.data;
    const union = ctx.union;
    const siblingUnions = GiaPha.graph.getUnionsAsMain(data, union.mainMemberId);
    const uIdx = siblingUnions.findIndex((u) => u.id === union.id);
    const spouse = union.spouseId ? data.members[union.spouseId] : null;
    const otherUnions = siblingUnions.filter((u) => u.id !== union.id);

    const childrenMoveHtml =
      otherUnions.length > 0 && (union.childrenIds || []).length > 0
        ? `<hr style="border:none;border-top:1px dashed var(--border-strong);margin:12px 0"/>` +
          `<div class="form-label">Chuyển con sang nhánh hôn nhân khác (nếu thêm nhầm)</div>` +
          union.childrenIds
            .filter((cid) => data.members[cid])
            .map((cid) => {
              const opts = otherUnions
                .map((ou) => {
                  const sp = ou.spouseId && data.members[ou.spouseId];
                  return `<option value="${esc(ou.id)}">${esc(ou.label || 'Nhánh ' + ou.order)}${sp ? ' — ' + esc(sp.fullName) : ''}</option>`;
                })
                .join('');
              return (
                `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">` +
                `<span style="flex:1;font-size:0.86rem;font-weight:600">${esc(data.members[cid].fullName)}</span>` +
                `<select class="form-select" data-move-sel="${esc(cid)}" style="width:auto;min-height:34px;font-size:0.84rem;padding:4px 8px">${opts}</select>` +
                `<button type="button" class="btn btn-outline btn-sm" data-move-btn="${esc(cid)}">Chuyển</button>` +
                `</div>`
              );
            })
            .join('')
        : '';

    const bodyHtml =
      `<div class="form-group">` +
      `<label class="form-label" for="ue-label">Nhãn quan hệ (${spouse ? esc(spouse.fullName) : 'Nhánh hôn nhân'})</label>` +
      `<input class="form-input" id="ue-label" value="${esc(union.label || '')}" placeholder="VD: Vợ cả, Vợ hai, Vợ ba, Chồng"/>` +
      `</div>` +
      (siblingUnions.length >= 2
        ? `<div class="form-group"><label class="form-label">Thứ tự nhánh hôn nhân (hiện thứ ${uIdx + 1} / ${siblingUnions.length})</label>` +
          `<div style="display:flex;gap:8px">` +
          `<button type="button" class="btn btn-outline btn-sm" id="ue-left" ${uIdx <= 0 ? 'disabled' : ''}>◀ Đưa lên trước</button>` +
          `<button type="button" class="btn btn-outline btn-sm" id="ue-right" ${uIdx >= siblingUnions.length - 1 ? 'disabled' : ''}>Đưa ra sau ▶</button>` +
          `</div></div>`
        : '') +
      childrenMoveHtml;

    const modal = openModal(
      'Quản lý nhánh hôn nhân',
      bodyHtml,
      `<button type="button" class="btn btn-outline" id="ue-cancel">Đóng</button>` +
      `<button type="button" class="btn btn-primary" id="ue-save">Lưu nhãn</button>`
    );

    document.getElementById('ue-cancel').addEventListener('click', modal.close);
    document.getElementById('ue-save').addEventListener('click', () => {
      ctx.onRename(document.getElementById('ue-label').value.trim());
      modal.close();
    });
    const leftBtn = document.getElementById('ue-left');
    if (leftBtn) {
      leftBtn.addEventListener('click', () => {
        ctx.onReorder(-1);
        modal.close();
      });
    }
    const rightBtn = document.getElementById('ue-right');
    if (rightBtn) {
      rightBtn.addEventListener('click', () => {
        ctx.onReorder(1);
        modal.close();
      });
    }
    modal.body.querySelectorAll('[data-move-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-move-btn');
        const sel = modal.body.querySelector(`[data-move-sel="${cid}"]`);
        if (sel && sel.value) {
          ctx.onMoveChild(cid, sel.value);
          modal.close();
        }
      });
    });
  }

  // --- PWA Install Guide Modal (iOS Safari, Android Chrome, Zalo WebView) ---
  function openInstallGuideModal(ctx) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isInApp = /Zalo|FBAN|FBAV|Messenger/i.test(ua);
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    const hasPrompt = Boolean(ctx && ctx.deferredPrompt);

    let html = '';
    if (isInApp) {
      html +=
        `<div class="alert-box alert-warn"><strong>Bạn đang mở link bên trong Zalo / Facebook:</strong><br/>` +
        `Để cài ứng dụng ra màn hình chính và tải lịch Giỗ (.ics) ổn định, hãy bấm nút <strong>⋯</strong> ở góc trên bên phải → chọn <strong>“Mở bằng Safari”</strong> (iPhone) hoặc <strong>“Mở bằng Chrome”</strong> (Android).</div>`;
    }
    if (hasPrompt) {
      html +=
        `<div class="alert-box alert-success">Thiết bị hỗ trợ cài đặt nhanh 1 chạm!</div>` +
        `<button type="button" class="btn btn-primary" id="ig-install-now" style="width:100%;margin-bottom:14px">📲 Cài đặt Gia Phả vào màn hình chính</button>`;
    }
    html +=
      `<div style="font-size:0.9rem;line-height:1.6">` +
      `<h4 style="margin:6px 0 4px;color:var(--crimson)">${isIOS ? '👉 ' : ''}Trên iPhone / iPad (Safari)</h4>` +
      `<ol style="margin:0 0 12px 18px;padding:0">` +
      `<li>Bấm biểu tượng <strong>Chia sẻ</strong> (ô vuông có mũi tên hướng lên) ở thanh dưới trình duyệt Safari.</li>` +
      `<li>Cuộn xuống chọn <strong>“Thêm vào MH chính” (Add to Home Screen)</strong>.</li>` +
      `<li>Bấm <strong>Thêm</strong> → biểu tượng Gia Phả sẽ hiện ngay trên màn hình iPhone và mở được cả khi mất mạng.</li>` +
      `</ol>` +
      `<h4 style="margin:6px 0 4px;color:var(--crimson)">Trên Android (Chrome)</h4>` +
      `<ol style="margin:0 0 6px 18px;padding:0">` +
      `<li>Bấm biểu tượng <strong>⋮</strong> (góc trên bên phải Chrome).</li>` +
      `<li>Chọn <strong>“Cài đặt ứng dụng”</strong> hoặc <strong>“Thêm vào màn hình chính”</strong>.</li>` +
      `</ol></div>`;

    const modal = openModal(
      'Cài Gia Phả như App trên điện thoại',
      html,
      `<button type="button" class="btn btn-primary" id="ig-close">Đã hiểu</button>`
    );
    document.getElementById('ig-close').addEventListener('click', modal.close);
    const instBtn = document.getElementById('ig-install-now');
    if (instBtn && ctx.onPromptInstall) {
      instBtn.addEventListener('click', async () => {
        await ctx.onPromptInstall();
        modal.close();
      });
    }
  }

  // --- Admin Backup & Tools Menu Modal ---
  function openToolsModal(ctx) {
    const isAdmin = ctx.isAdmin;
    const encSub = ctx.encryptionEnabled
      ? 'Đang BẬT (AES-256-GCM, PBKDF2 200.000 vòng) — bấm để đổi mã hoặc tắt'
      : 'Đang tắt — khuyên bật khi đặt Repo GitHub Public';
    let bodyHtml = `<div class="menu-list">`;

    if (isAdmin) {
      bodyHtml +=
        `<button type="button" class="menu-item-btn" data-act="quick-setup"><span><strong>✨ Thiết lập dòng họ mới (Thay dữ liệu mẫu)</strong><span class="sub">Tạo nhanh tên họ, quê quán &amp; Cụ Tổ của riêng gia đình bạn</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="encryption"><span><strong>🔒 Mã hóa dữ liệu (Bật/Tắt &amp; Đổi Mã dòng họ)</strong><span class="sub">${esc(encSub)}</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="meta"><span><strong>Cài đặt Dòng họ, Zalo Admin &amp; Phả ký</strong><span class="sub">Sửa tên họ, quê quán, SĐT Zalo liên hệ, Phả ký</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="check"><span><strong>Kiểm tra dữ liệu (Rà soát lỗi logic)</strong><span class="sub">Phát hiện con sinh trước cha mẹ, thiếu ngày giỗ, nhánh tách rời</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="gh-config"><span><strong>Cấu hình GitHub / Kiểm tra kết nối / Đăng xuất</strong><span class="sub">Quản lý Token xuất bản 1 chạm</span></span></button>` +
        (ctx.dirty
          ? `<button type="button" class="menu-item-btn" data-act="discard-draft"><span><strong>↩ Hủy bản nháp chưa xuất bản</strong><span class="sub">Xóa các chỉnh sửa tạm và tải lại dữ liệu gốc</span></span></button>`
          : '') +
        `<button type="button" class="menu-item-btn" data-act="export-json"><span><strong>Xuất data.json</strong><span class="sub">Tải file dữ liệu phẳng (mã hóa hoặc backup gốc)</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="import-json"><span><strong>Nhập data.json</strong><span class="sub">Hỗ trợ tự nhận diện cả file thường lẫn file mã hóa</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="export-html"><span><strong>Xuất 1 file HTML độc lập (Offline Snapshot)</strong><span class="sub">Chọn bản đã mã hóa hoặc bản mở trực tiếp trên máy tính</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="export-csv"><span><strong>Xuất Excel / CSV (UTF-8 BOM)</strong><span class="sub">Mở trực tiếp tiếng Việt chuẩn bằng Microsoft Excel</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="csv-template"><span><strong>Tải file mẫu nhập CSV</strong><span class="sub">Định dạng chuẩn để nhập hàng loạt thành viên</span></span></button>` +
        `<button type="button" class="menu-item-btn" data-act="import-csv"><span><strong>Nhập danh sách từ CSV</strong><span class="sub">Tự dựng lại cấu trúc phẳng từ file bảng tính</span></span></button>`;
    }

    bodyHtml +=
      `<button type="button" class="menu-item-btn" data-act="qr"><span><strong>📤 Chia sẻ cho người thân &amp; Mã QR</strong><span class="sub">Tạo lời mời Zalo/SMS kèm mã QR quét mở ngay</span></span></button>` +
      `<button type="button" class="menu-item-btn" data-act="install"><span><strong>📲 Hướng dẫn cài App ra màn hình điện thoại</strong><span class="sub">Mở như ứng dụng gốc trên iPhone / Android, xem khi mất mạng</span></span></button>` +
      `<button type="button" class="menu-item-btn" data-act="ics-all"><span><strong>Tải Lịch Giỗ &amp; Sinh nhật (.ics 10 năm)</strong><span class="sub">Nhập vào Apple Calendar (iPhone) hoặc Google Calendar</span></span></button>` +
      `<button type="button" class="menu-item-btn" data-act="export-png"><span><strong>Xuất ảnh Sơ đồ cây (PNG nét cao)</strong><span class="sub">Tải ảnh để in ấn hoặc gửi qua Zalo</span></span></button>` +
      `<button type="button" class="menu-item-btn" data-act="print"><span><strong>In “Sách Gia Phả” khổ A4</strong><span class="sub">Gồm bìa trang trọng, Phả ký, mục lục Đời &amp; bảng Giỗ</span></span></button>` +
      `<button type="button" class="menu-item-btn" data-act="kinship"><span><strong>Tra cứu vai vế (“Gọi nhau là gì?”)</strong><span class="sub">Tìm tổ tiên chung và cách xưng hô hai chiều</span></span></button>` +
      `</div>`;

    const modal = openModal(isAdmin ? 'Công cụ Quản trị & Tiện ích' : 'Tiện ích Gia Phả', bodyHtml,
      `<button type="button" class="btn btn-outline" id="tools-close">Đóng</button>`
    );

    modal.body.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        modal.close();
        if (ctx.onAction) ctx.onAction(act);
      });
    });
    document.getElementById('tools-close').addEventListener('click', modal.close);
  }

  GiaPha.modals = {
    openModal,
    closeModal,
    openConfirmModal,
    showToast,
    compressAvatarFile,
    openMemberFormModal,
    openAddRootModal,
    openQuickSetupModal,
    openPublishReviewModal,
    openUnionEditModal,
    openInstallGuideModal,
    openKinshipModal,
    openZaloSuggestionModal,
    normalizeZaloHref,
    extractZaloPhone,
    normalizeFacebookHref,
    openIntegrityModal,
    openQRModal,
    openAdminConfigModal,
    openFamilyMetaModal,
    openEncryptionModal,
    openOfflineSnapshotModal,
    openExportJsonModal,
    openDecryptFileModal,
    openToolsModal,
    esc
  };
})(typeof window !== 'undefined' ? window : globalThis);
