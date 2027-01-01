/* ============================================================================
 * js/graph.js — Flat Normalized Family Graph Engine
 * Lazy-add unions, multi-spouse routing, root prepend (+1 gen), LCA kinship,
 * direct lineage highlight, and Admin data integrity validator.
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  function nextId(prefix, existingSet) {
    let maxNum = 0;
    existingSet.forEach((id) => {
      const m = String(id).match(new RegExp('^' + prefix + '_(\\d+)$'));
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    const next = maxNum + 1;
    const padded = next < 10 ? '00' + next : next < 100 ? '0' + next : '' + next;
    let candidate = prefix + '_' + padded;
    while (existingSet.has(candidate)) {
      candidate = prefix + '_' + Date.now().toString(36) + Math.floor(Math.random() * 99);
    }
    return candidate;
  }

  function newMemberId(data) {
    return nextId('m', new Set(Object.keys((data && data.members) || {})));
  }

  function newUnionId(data) {
    const ids = new Set(((data && data.unions) || []).map((u) => u.id));
    return nextId('u', ids);
  }

  function normalizeMember(input, id) {
    const tags = Array.isArray(input.tags)
      ? input.tags.map((t) => String(t).trim()).filter(Boolean)
      : typeof input.tags === 'string'
      ? input.tags.split(',').map((t) => t.trim()).filter(Boolean)
      : [];

    const tomb = input.tombLocation || {};
    return {
      id: id || input.id,
      fullName: String(input.fullName || 'Chưa rõ tên').trim(),
      alias: String(input.alias || '').trim(),
      gender: input.gender === 'F' ? 'F' : 'M',
      avatar: String(input.avatar || ''),
      birthSolar: String(input.birthSolar || '').trim(),
      birthLunar: String(input.birthLunar || '').trim(),
      isDeceased: !!input.isDeceased,
      deathSolar: String(input.deathSolar || '').trim(),
      deathLunar: String(input.deathLunar || '').trim(),
      tombLocation: {
        address: String(tomb.address || '').trim(),
        mapUrl: String(tomb.mapUrl || '').trim()
      },
      tags,
      phone: String(input.phone || '').trim(),
      zalo: String(input.zalo || '').trim(),
      facebook: String(input.facebook || '').trim(),
      albumUrl: String(input.albumUrl || '').trim(),
      notes: String(input.notes || '').trim()
    };
  }

  function getUnionsAsMain(data, memberId) {
    return ((data && data.unions) || [])
      .filter((u) => u.mainMemberId === memberId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function getUnionsAsSpouse(data, memberId) {
    return ((data && data.unions) || [])
      .filter((u) => u.spouseId === memberId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function getAllUnionsForMember(data, memberId) {
    return ((data && data.unions) || [])
      .filter((u) => u.mainMemberId === memberId || u.spouseId === memberId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function getParentUnion(data, memberId) {
    const unions = (data && data.unions) || [];
    for (let i = 0; i < unions.length; i++) {
      if (Array.isArray(unions[i].childrenIds) && unions[i].childrenIds.includes(memberId)) {
        return unions[i];
      }
    }
    return null;
  }

  function getParentIds(data, memberId) {
    const u = getParentUnion(data, memberId);
    if (!u) return [];
    const res = [];
    if (u.mainMemberId && data.members[u.mainMemberId]) res.push(u.mainMemberId);
    if (u.spouseId && data.members[u.spouseId]) res.push(u.spouseId);
    return res;
  }

  function getSpouseLabelDefault(mainMember, order) {
    if (mainMember && mainMember.gender === 'F') {
      return order === 1 ? 'Chồng' : 'Chồng ' + order;
    }
    const vn = ['', 'Vợ cả', 'Vợ hai', 'Vợ ba', 'Vợ tư', 'Vợ năm'];
    return vn[order] || 'Vợ ' + order;
  }

  function touchMeta(data) {
    data.meta = data.meta || {};
    data.meta.updatedAt = new Date().toISOString();
    data.meta.version = (data.meta.version || 0) + 1;
  }

  // --- CRUD (Strict Lazy-add) ---
  function addMember(data, memberInput) {
    const id = newMemberId(data);
    const member = normalizeMember(memberInput, id);
    data.members[id] = member;
    touchMeta(data);
    return member;
  }

  function updateMember(data, id, patch) {
    const existing = data.members[id];
    if (!existing) throw new Error('Không tìm thấy thành viên: ' + id);
    const merged = Object.assign({}, existing, patch, {
      id,
      tombLocation: Object.assign({}, existing.tombLocation || {}, patch.tombLocation || {})
    });
    data.members[id] = normalizeMember(merged, id);
    touchMeta(data);
    return data.members[id];
  }

  function addSpouse(data, mainMemberId, spouseInput, label) {
    const main = data.members[mainMemberId];
    if (!main) throw new Error('Không tìm thấy thành viên chính');
    const spouse = addMember(data, spouseInput);
    const existingUnions = getUnionsAsMain(data, mainMemberId);

    // If there is an existing single-parent default union without spouseId, fill it first
    const emptyUnion = existingUnions.find((u) => !u.spouseId);
    if (emptyUnion) {
      emptyUnion.spouseId = spouse.id;
      emptyUnion.label = label && label.trim()
        ? label.trim()
        : getSpouseLabelDefault(main, emptyUnion.order || 1);
      touchMeta(data);
      return { spouse, union: emptyUnion };
    }

    const order = existingUnions.length > 0
      ? Math.max.apply(null, existingUnions.map((u) => u.order || 0)) + 1
      : 1;
    const union = {
      id: newUnionId(data),
      mainMemberId,
      spouseId: spouse.id,
      order,
      label: label && label.trim() ? label.trim() : getSpouseLabelDefault(main, order),
      childrenIds: []
    };
    data.unions.push(union);
    touchMeta(data);
    return { spouse, union };
  }

  function updateUnionLabel(data, unionId, newLabel) {
    const u = data.unions.find((x) => x.id === unionId);
    if (!u) return null;
    u.label = String(newLabel || '').trim();
    touchMeta(data);
    return u;
  }

  function addChild(data, mainMemberId, unionId, childInput) {
    const main = data.members[mainMemberId];
    if (!main) throw new Error('Không tìm thấy cha/mẹ');
    let targetUnion = null;

    if (unionId) {
      targetUnion = data.unions.find((u) => u.id === unionId);
    }
    if (!targetUnion) {
      // Check if mainMember is a spouse in another member's union
      const asMain = getUnionsAsMain(data, mainMemberId);
      const asSpouse = getUnionsAsSpouse(data, mainMemberId);
      if (asMain.length === 1) {
        targetUnion = asMain[0];
      } else if (asMain.length === 0 && asSpouse.length === 1) {
        targetUnion = asSpouse[0];
      } else if (asMain.length >= 2) {
        throw new Error('Vui lòng chọn nhánh Vợ/Chồng để thêm con.');
      } else {
        // Create default union without spouse
        targetUnion = {
          id: newUnionId(data),
          mainMemberId,
          spouseId: null,
          order: 1,
          label: '',
          childrenIds: []
        };
        data.unions.push(targetUnion);
      }
    }

    const child = addMember(data, childInput);
    if (!Array.isArray(targetUnion.childrenIds)) targetUnion.childrenIds = [];
    targetUnion.childrenIds.push(child.id);
    touchMeta(data);
    return { child, union: targetUnion };
  }

  function addSibling(data, memberId, siblingInput) {
    const parentUnion = getParentUnion(data, memberId);
    if (!parentUnion) {
      throw new Error('Thành viên này chưa có cha/mẹ (tầng gốc). Hãy dùng nút "Thêm Tầng gốc (Đời trên)" trước.');
    }
    const sibling = addMember(data, siblingInput);
    parentUnion.childrenIds.push(sibling.id);
    touchMeta(data);
    return { sibling, union: parentUnion };
  }

  function addParentRoot(data, fatherInput, motherInput) {
    const oldRootId = data.meta.rootId;
    if (!oldRootId || !data.members[oldRootId]) {
      throw new Error('Chưa xác định Cụ Tổ hiện tại.');
    }
    const father = addMember(data, Object.assign({}, fatherInput, { gender: fatherInput.gender || 'M' }));
    let mother = null;
    if (motherInput && motherInput.fullName && motherInput.fullName.trim()) {
      mother = addMember(data, Object.assign({}, motherInput, { gender: motherInput.gender || 'F' }));
    }
    const union = {
      id: newUnionId(data),
      mainMemberId: father.id,
      spouseId: mother ? mother.id : null,
      order: 1,
      label: mother ? 'Vợ cả' : '',
      childrenIds: [oldRootId]
    };
    data.unions.push(union);
    data.meta.rootId = father.id;
    touchMeta(data);
    return { father, mother, union };
  }

  function deleteMember(data, memberId) {
    if (!data.members[memberId]) return { ok: false, reason: 'Không tìm thấy thành viên.' };
    if (data.meta.rootId === memberId) {
      // Allow deleting root only if there is a single child who can become new root
      const unions = getUnionsAsMain(data, memberId);
      const totalChildren = unions.reduce((acc, u) => acc + (u.childrenIds ? u.childrenIds.length : 0), 0);
      if (totalChildren === 1) {
        const onlyChildId = unions.find((u) => u.childrenIds && u.childrenIds.length === 1).childrenIds[0];
        data.meta.rootId = onlyChildId;
        data.unions = data.unions.filter((u) => u.mainMemberId !== memberId);
        delete data.members[memberId];
        touchMeta(data);
        return { ok: true, newRootId: onlyChildId };
      }
      if (totalChildren > 1) {
        return { ok: false, reason: 'Không thể xóa Cụ Tổ khi đang có nhiều nhánh con trực tiếp. Hãy xóa hoặc điều chỉnh các nhánh con trước.' };
      }
    }

    // Remove from any parent union's childrenIds
    data.unions.forEach((u) => {
      if (Array.isArray(u.childrenIds)) {
        u.childrenIds = u.childrenIds.filter((cid) => cid !== memberId);
      }
      if (u.spouseId === memberId) {
        u.spouseId = null;
        if (!u.childrenIds || u.childrenIds.length === 0) {
          u._remove = true;
        } else {
          u.label = '';
        }
      }
    });

    // If member was mainMemberId of unions
    data.unions.forEach((u) => {
      if (u.mainMemberId === memberId) {
        u._remove = true;
      }
    });

    data.unions = data.unions.filter((u) => !u._remove);
    delete data.members[memberId];
    touchMeta(data);
    return { ok: true };
  }

  // --- Computations ---
  function computeGenerations(data) {
    const gens = {};
    const members = (data && data.members) || {};
    const rootId = data && data.meta && data.meta.rootId;
    if (!rootId || !members[rootId]) return gens;

    const queue = [{ id: rootId, gen: 1 }];
    gens[rootId] = 1;

    while (queue.length > 0) {
      const cur = queue.shift();
      // Assign same generation to spouses of cur
      const allUnions = getAllUnionsForMember(data, cur.id);
      allUnions.forEach((u) => {
        if (u.mainMemberId && members[u.mainMemberId] && gens[u.mainMemberId] === undefined) {
          gens[u.mainMemberId] = cur.gen;
          queue.push({ id: u.mainMemberId, gen: cur.gen });
        }
        if (u.spouseId && members[u.spouseId] && gens[u.spouseId] === undefined) {
          gens[u.spouseId] = cur.gen;
          queue.push({ id: u.spouseId, gen: cur.gen });
        }
        // Children are cur.gen + 1
        if (Array.isArray(u.childrenIds)) {
          u.childrenIds.forEach((cid) => {
            if (members[cid] && gens[cid] === undefined) {
              gens[cid] = cur.gen + 1;
              queue.push({ id: cid, gen: cur.gen + 1 });
            }
          });
        }
      });
    }
    return gens;
  }

  function isBloodline(data, memberId) {
    if (memberId === data.meta.rootId) return true;
    return !!getParentUnion(data, memberId);
  }

  function getBloodlineRepresentative(data, memberId) {
    if (isBloodline(data, memberId)) {
      return { id: memberId, isSpouse: false, spouseOf: null };
    }
    const asSpouse = getUnionsAsSpouse(data, memberId);
    if (asSpouse.length > 0 && isBloodline(data, asSpouse[0].mainMemberId)) {
      return { id: asSpouse[0].mainMemberId, isSpouse: true, spouseOf: asSpouse[0].mainMemberId };
    }
    const asMain = getUnionsAsMain(data, memberId);
    if (asMain.length > 0 && asMain[0].spouseId && isBloodline(data, asMain[0].spouseId)) {
      return { id: asMain[0].spouseId, isSpouse: true, spouseOf: asMain[0].spouseId };
    }
    return { id: memberId, isSpouse: false, spouseOf: null };
  }

  function getAncestorsPath(data, memberId) {
    const path = [];
    const seen = new Set();
    let cur = memberId;
    while (cur && data.members[cur] && !seen.has(cur)) {
      seen.add(cur);
      path.push(cur);
      const u = getParentUnion(data, cur);
      if (!u) break;
      // Prefer bloodline parent
      if (u.mainMemberId && isBloodline(data, u.mainMemberId)) {
        cur = u.mainMemberId;
      } else if (u.spouseId && isBloodline(data, u.spouseId)) {
        cur = u.spouseId;
      } else {
        cur = u.mainMemberId || u.spouseId;
      }
    }
    return path.reverse(); // [rootId, ..., memberId]
  }

  function getDirectLineage(data, targetId) {
    const memberIds = new Set();
    const unionIds = new Set();
    if (!targetId || !data.members[targetId]) return { memberIds, unionIds };

    const rep = getBloodlineRepresentative(data, targetId);
    memberIds.add(targetId);
    if (rep.isSpouse && rep.spouseOf) {
      memberIds.add(rep.spouseOf);
      const uSpouse = data.unions.find(
        (u) =>
          (u.mainMemberId === rep.spouseOf && u.spouseId === targetId) ||
          (u.spouseId === rep.spouseOf && u.mainMemberId === targetId)
      );
      if (uSpouse) unionIds.add(uSpouse.id);
    }

    const path = getAncestorsPath(data, rep.id);
    for (let i = 0; i < path.length; i++) {
      memberIds.add(path[i]);
      if (i > 0) {
        const pu = getParentUnion(data, path[i]);
        if (pu) unionIds.add(pu.id);
      }
    }
    return { memberIds, unionIds };
  }

  function getSubtreeMemberIds(data, rootMemberId) {
    const ids = new Set();
    const stack = [rootMemberId];
    while (stack.length) {
      const id = stack.pop();
      if (!id || ids.has(id) || !data.members[id]) continue;
      ids.add(id);
      const unions = getUnionsAsMain(data, id);
      unions.forEach((u) => {
        if (u.spouseId && data.members[u.spouseId]) ids.add(u.spouseId);
        (u.childrenIds || []).forEach((cid) => stack.push(cid));
      });
    }
    return ids;
  }

  function getSiblingOrderCompare(data, idX, idY) {
    const ux = getParentUnion(data, idX);
    const uy = getParentUnion(data, idY);
    if (!ux || !uy) return 0;
    // Different spouse branches of the same main parent -> compare union order
    if (ux.id !== uy.id && ux.mainMemberId === uy.mainMemberId) {
      if ((ux.order || 0) !== (uy.order || 0)) return (ux.order || 0) < (uy.order || 0) ? -1 : 1;
    }
    if (ux.id === uy.id) {
      const ix = ux.childrenIds.indexOf(idX);
      const iy = ux.childrenIds.indexOf(idY);
      const mx = data.members[idX];
      const my = data.members[idY];
      const yx = GiaPha.lunar ? GiaPha.lunar.extractYear(mx.birthSolar, mx.birthLunar) : null;
      const yy = GiaPha.lunar ? GiaPha.lunar.extractYear(my.birthSolar, my.birthLunar) : null;
      if (yx && yy && yx !== yy) return yx < yy ? -1 : 1;
      if (ix !== -1 && iy !== -1 && ix !== iy) return ix < iy ? -1 : 1;
    }
    return 0;
  }

  function computeKinship(data, idA, idB) {
    const mA = data.members[idA];
    const mB = data.members[idB];
    if (!mA || !mB) return null;
    if (idA === idB) {
      return {
        aCallsB: 'Chính mình',
        bCallsA: 'Chính mình',
        detail: 'Hai lựa chọn đều là cùng một người.',
        genDiff: 0,
        branchType: 'Cùng người',
        lca: mA,
        pathNames: [mA.fullName]
      };
    }

    // Direct spouse check
    const directSpouse = data.unions.find(
      (u) => (u.mainMemberId === idA && u.spouseId === idB) || (u.mainMemberId === idB && u.spouseId === idA)
    );
    if (directSpouse) {
      const aCallsB = mB.gender === 'F' ? 'Vợ' : 'Chồng';
      const bCallsA = mA.gender === 'F' ? 'Vợ' : 'Chồng';
      return {
        aCallsB,
        bCallsA,
        detail: 'Quan hệ vợ chồng' + (directSpouse.label ? ' (' + directSpouse.label + ')' : '') + '.',
        genDiff: 0,
        branchType: 'Vợ chồng',
        lca: null,
        pathNames: [mA.fullName, mB.fullName]
      };
    }

    const repA = getBloodlineRepresentative(data, idA);
    const repB = getBloodlineRepresentative(data, idB);

    const pathA = getAncestorsPath(data, repA.id);
    const pathB = getAncestorsPath(data, repB.id);

    // Find LCA
    let lcaIdx = -1;
    const minLen = Math.min(pathA.length, pathB.length);
    for (let i = 0; i < minLen; i++) {
      if (pathA[i] === pathB[i]) lcaIdx = i;
      else break;
    }

    if (lcaIdx === -1) {
      return {
        aCallsB: 'Chưa xác định rõ',
        bCallsA: 'Chưa xác định rõ',
        detail: 'Hai thành viên chưa nối cùng một tổ tiên chung trong cây.',
        genDiff: 0,
        branchType: 'Chưa nối nhánh',
        lca: null,
        pathNames: []
      };
    }

    const lca = data.members[pathA[lcaIdx]];
    const dA = pathA.length - 1 - lcaIdx; // steps down from LCA to repA
    const dB = pathB.length - 1 - lcaIdx; // steps down from LCA to repB
    const genDiff = dB - dA; // >0 means B is younger generation than A

    let branchType = 'Cùng nhánh';
    if (dA === 0 || dB === 0) branchType = 'Trực hệ';
    else if (dA >= 2 || dB >= 2) {
      const topA = data.members[pathA[lcaIdx + 1]];
      const topB = data.members[pathA.length > lcaIdx + 1 && pathB.length > lcaIdx + 1 ? pathB[lcaIdx + 1] : pathA[lcaIdx]];
      branchType = topA && topA.gender === 'F' ? 'Khác nhánh (họ ngoại)' : 'Khác nhánh (họ nội)';
      if (topB && topB.gender === 'F' && topA && topA.gender === 'M') {
        branchType = 'Nhánh nội - ngoại';
      }
    }

    // Determine core bloodline terms (A calls B, B calls A)
    let aCallsB = '';
    let bCallsA = '';
    const isBFemale = mB.gender === 'F';
    const isAFemale = mA.gender === 'F';

    // Helper for elder/younger comparison
    function getOrderFromLCA() {
      const childA = dA >= 1 ? pathA[lcaIdx + 1] : null;
      const childB = dB >= 1 ? pathB[lcaIdx + 1] : null;
      if (childA && childB && childA !== childB) {
        return getSiblingOrderCompare(data, childA, childB); // -1: A branch elder, +1: B branch elder
      }
      return 0;
    }

    function directTermOlder(targetGender, steps) {
      if (steps === 1) return targetGender === 'F' ? 'Mẹ' : 'Cha';
      if (steps === 2) return targetGender === 'F' ? 'Bà (Nội/Ngoại)' : 'Ông (Nội/Ngoại)';
      if (steps === 3) return targetGender === 'F' ? 'Cụ bà' : 'Cụ ông';
      if (steps === 4) return targetGender === 'F' ? 'Kỵ bà' : 'Kỵ ông';
      return 'Tổ tiên (đời trên ' + steps + ' bậc)';
    }

    function directTermYounger(steps) {
      if (steps === 1) return 'Con';
      if (steps === 2) return 'Cháu';
      if (steps === 3) return 'Chắt';
      if (steps === 4) return 'Chút (Chít)';
      return 'Hậu duệ (đời dưới ' + steps + ' bậc)';
    }

    if (dA === 0 && dB > 0) {
      // A is direct ancestor of B
      aCallsB = directTermYounger(dB);
      bCallsA = directTermOlder(mA.gender, dA === 0 ? dB : dA);
      // Refine Nội/Ngoại if dB === 2
      if (dB === 2) {
        const parentOfB = data.members[pathB[lcaIdx + 1]];
        const side = parentOfB && parentOfB.gender === 'F' ? 'Ngoại' : 'Nội';
        bCallsA = (mA.gender === 'F' ? 'Bà ' : 'Ông ') + side;
      }
    } else if (dB === 0 && dA > 0) {
      // B is direct ancestor of A
      bCallsA = directTermYounger(dA);
      aCallsB = directTermOlder(mB.gender, dA);
      if (dA === 2) {
        const parentOfA = data.members[pathA[lcaIdx + 1]];
        const side = parentOfA && parentOfA.gender === 'F' ? 'Ngoại' : 'Nội';
        aCallsB = (mB.gender === 'F' ? 'Bà ' : 'Ông ') + side;
      }
    } else if (dA === dB) {
      // Same generation
      const ord = getOrderFromLCA();
      const cousin = dA >= 2;
      if (ord < 0) {
        // A branch is elder
        aCallsB = cousin ? 'Em họ' : 'Em';
        bCallsA = (isAFemale ? 'Chị' : 'Anh') + (cousin ? ' họ' : '');
      } else if (ord > 0) {
        aCallsB = (isBFemale ? 'Chị' : 'Anh') + (cousin ? ' họ' : '');
        bCallsA = cousin ? 'Em họ' : 'Em';
      } else {
        aCallsB = cousin ? 'Anh/Chị/Em họ' : 'Anh/Chị/Em';
        bCallsA = cousin ? 'Anh/Chị/Em họ' : 'Anh/Chị/Em';
      }
    } else {
      // Different generation, collateral
      const absDiff = Math.abs(dB - dA);
      const aIsOlderGen = dA < dB;
      const ord = getOrderFromLCA();
      const olderMember = aIsOlderGen ? mA : mB;
      const olderPathParent = aIsOlderGen
        ? data.members[pathB[lcaIdx + 1]]
        : data.members[pathA[lcaIdx + 1]];
      const isMaternal = olderPathParent && olderPathParent.gender === 'F';
      const olderIsElderBranch = aIsOlderGen ? ord < 0 : ord > 0;
      const olderIsYoungerBranch = aIsOlderGen ? ord > 0 : ord < 0;

      let olderTitle = '';
      if (absDiff === 1) {
        if (isMaternal) {
          if (olderMember.gender === 'F') olderTitle = olderIsElderBranch ? 'Bác gái (bên ngoại)' : 'Dì';
          else olderTitle = olderIsElderBranch ? 'Bác trai (hoặc Cậu)' : 'Cậu';
        } else {
          if (olderMember.gender === 'F') olderTitle = olderIsElderBranch ? 'Bác gái' : 'Cô';
          else olderTitle = olderIsElderBranch ? 'Bác trai' : olderIsYoungerBranch ? 'Chú' : 'Bác / Chú';
        }
      } else if (absDiff === 2) {
        olderTitle = (olderMember.gender === 'F' ? 'Bà ' : 'Ông ') + (olderIsElderBranch ? 'Bác' : isMaternal ? 'Cậu/Dì' : 'Chú/Cô');
      } else if (absDiff === 3) {
        olderTitle = olderMember.gender === 'F' ? 'Cụ bà họ' : 'Cụ ông họ';
      } else {
        olderTitle = 'Bậc tiền bối họ (' + absDiff + ' đời trên)';
      }

      const youngerTitle = absDiff === 1 ? 'Cháu' : absDiff === 2 ? 'Cháu họ / Chắt' : 'Chắt / Chút họ';

      if (aIsOlderGen) {
        aCallsB = youngerTitle;
        bCallsA = olderTitle;
      } else {
        aCallsB = olderTitle;
        bCallsA = youngerTitle;
      }
    }

    // Annotate in-law (dâu / rể) only when NOT direct ancestor/descendant (so Mẹ / Bà Nội stay clean)
    const isDirectBOverA = dB === 0 && dA > 0;
    const isDirectAOverB = dA === 0 && dB > 0;
    if (repB.isSpouse && !isDirectBOverA) {
      aCallsB += mB.gender === 'F' ? ' (dâu)' : ' (rể)';
    }
    if (repA.isSpouse && !isDirectAOverB) {
      bCallsA += mA.gender === 'F' ? ' (dâu)' : ' (rể)';
    }

    // Build path breadcrumb from A up to LCA down to B
    const up = pathA.slice(lcaIdx).reverse();
    const down = pathB.slice(lcaIdx + 1);
    const fullIds = up.concat(down);
    const pathNames = fullIds.map((pid) => (data.members[pid] ? data.members[pid].fullName : pid));

    const genAbs = Math.abs(genDiff);
    const detailParts = [
      'Tổ tiên chung gần nhất: ' + lca.fullName + '.',
      genAbs === 0 ? 'Cùng vai vế (chênh 0 đời).' : 'Chênh lệch ' + genAbs + ' đời.',
      'Phân nhánh: ' + branchType + '.'
    ];
    if (repA.isSpouse || repB.isSpouse) {
      detailParts.push('Có tính theo vai vế bên vợ/chồng (dâu/rể).');
    }

    return {
      aCallsB,
      bCallsA,
      detail: detailParts.join(' '),
      genDiff,
      branchType,
      lca,
      pathNames
    };
  }

  // --- Admin Data Integrity Checker ---
  function validateData(data) {
    const issues = [];
    const members = (data && data.members) || {};
    const unions = (data && data.unions) || [];
    const gens = computeGenerations(data);
    const currentYear = new Date().getFullYear();

    function getYear(strSolar, strLunar) {
      return GiaPha.lunar ? GiaPha.lunar.extractYear(strSolar, strLunar) : null;
    }

    if (!data.meta || !data.meta.rootId || !members[data.meta.rootId]) {
      issues.push({
        severity: 'error',
        memberId: null,
        title: 'Chưa xác định Cụ Tổ (rootId)',
        detail: 'meta.rootId đang trống hoặc không tồn tại trong danh sách thành viên.'
      });
    }

    // Union integrity
    unions.forEach((u) => {
      if (!members[u.mainMemberId]) {
        issues.push({
          severity: 'error',
          memberId: u.mainMemberId,
          title: 'Liên kết hôn nhân lỗi (' + u.id + ')',
          detail: 'Không tìm thấy mainMemberId: ' + u.mainMemberId
        });
      }
      if (u.spouseId && !members[u.spouseId]) {
        issues.push({
          severity: 'error',
          memberId: u.spouseId,
          title: 'Liên kết vợ/chồng lỗi (' + u.id + ')',
          detail: 'Không tìm thấy spouseId: ' + u.spouseId
        });
      }
      (u.childrenIds || []).forEach((cid) => {
        if (!members[cid]) {
          issues.push({
            severity: 'error',
            memberId: cid,
            title: 'Liên kết con cái lỗi (' + u.id + ')',
            detail: 'Không tìm thấy childId: ' + cid
          });
          return;
        }
        const child = members[cid];
        const cBirth = getYear(child.birthSolar, child.birthLunar);
        if (cBirth) {
          [u.mainMemberId, u.spouseId].forEach((pid) => {
            if (!pid || !members[pid]) return;
            const parent = members[pid];
            const pBirth = getYear(parent.birthSolar, parent.birthLunar);
            if (pBirth && cBirth < pBirth) {
              issues.push({
                severity: 'error',
                memberId: cid,
                title: 'Con sinh trước cha/mẹ: ' + child.fullName,
                detail: child.fullName + ' (sinh ' + cBirth + ') sinh trước ' + parent.fullName + ' (sinh ' + pBirth + ').'
              });
            } else if (pBirth && cBirth - pBirth < 13) {
              issues.push({
                severity: 'warning',
                memberId: cid,
                title: 'Tuổi cha/mẹ khi sinh quá nhỏ: ' + child.fullName,
                detail: parent.fullName + ' (sinh ' + pBirth + ') và ' + child.fullName + ' (sinh ' + cBirth + ') chỉ cách nhau ' + (cBirth - pBirth) + ' năm.'
              });
            }
          });
        }
      });
    });

    // Member checks
    Object.keys(members).forEach((id) => {
      const m = members[id];
      const by = getYear(m.birthSolar, m.birthLunar);
      const dy = getYear(m.deathSolar, m.deathLunar);

      if (m.isDeceased) {
        if (by && dy && dy < by) {
          issues.push({
            severity: 'error',
            memberId: id,
            title: 'Ngày mất trước ngày sinh: ' + m.fullName,
            detail: 'Năm sinh ' + by + ' lớn hơn năm mất ' + dy + '.'
          });
        }
        const hasDeathLunarDate = GiaPha.lunar && GiaPha.lunar.parseLunarDate(m.deathLunar);
        const hasDeathSolarDate = GiaPha.lunar && GiaPha.lunar.parseSolarDate(m.deathSolar);
        if (!hasDeathLunarDate || !hasDeathLunarDate.day || !hasDeathLunarDate.month) {
          issues.push({
            severity: 'warning',
            memberId: id,
            title: 'Thiếu ngày Giỗ Âm lịch: ' + m.fullName,
            detail: hasDeathSolarDate && hasDeathSolarDate.day
              ? 'Chưa nhập ngày Giỗ Âm lịch (đang suy từ ngày mất Dương lịch).'
              : 'Đã đánh dấu đã khuất nhưng chưa có ngày/tháng Giỗ Âm lịch để tính lịch Giỗ.'
          });
        }
      } else {
        if (m.deathSolar || m.deathLunar) {
          issues.push({
            severity: 'warning',
            memberId: id,
            title: 'Có ngày mất nhưng chưa đánh dấu đã khuất: ' + m.fullName,
            detail: 'Kiểm tra lại trạng thái Còn sống / Đã khuất.'
          });
        }
        if (by && currentYear - by > 115) {
          issues.push({
            severity: 'warning',
            memberId: id,
            title: 'Tuổi rất cao (' + (currentYear - by) + '): ' + m.fullName,
            detail: 'Sinh năm ' + by + ' nhưng đang để trạng thái Còn sống.'
          });
        }
      }

      if (gens[id] === undefined && data.meta.rootId && members[data.meta.rootId]) {
        issues.push({
          severity: 'warning',
          memberId: id,
          title: 'Thành viên tách rời khỏi cây: ' + m.fullName,
          detail: 'Không có đường nối từ Cụ Tổ (' + members[data.meta.rootId].fullName + ') tới thành viên này.'
        });
      }
    });

    return issues;
  }

  function computeStats(data) {
    const members = Object.values((data && data.members) || {});
    const gens = computeGenerations(data);
    let maxGen = 0;
    const genCounts = {};
    let male = 0, female = 0, alive = 0, deceased = 0;

    members.forEach((m) => {
      if (m.gender === 'F') female++;
      else male++;
      if (m.isDeceased) deceased++;
      else alive++;
      const g = gens[m.id] || 0;
      if (g > maxGen) maxGen = g;
      if (g > 0) genCounts[g] = (genCounts[g] || 0) + 1;
    });

    return {
      total: members.length,
      totalUnions: ((data && data.unions) || []).length,
      generations: maxGen,
      genCounts,
      male,
      female,
      alive,
      deceased
    };
  }

  // --- Quick Setup: Replace sample data with a fresh family ---
  function initFreshFamily(metaPatch, fatherInput, motherInput) {
    const meta = Object.assign(
      {
        familyName: 'Gia Phả Dòng Họ',
        originPlace: '',
        adminZalo: '',
        phaKy: '',
        viewerPasscode: '',
        updatedAt: new Date().toISOString(),
        version: 1
      },
      metaPatch || {}
    );
    const data = { meta, members: {}, unions: [] };
    const father = normalizeMember(Object.assign({ gender: 'M' }, fatherInput || {}), 'm_001');
    data.members[father.id] = father;
    data.meta.rootId = father.id;

    if (motherInput && motherInput.fullName && motherInput.fullName.trim()) {
      const mother = normalizeMember(Object.assign({ gender: 'F' }, motherInput), 'm_002');
      data.members[mother.id] = mother;
      data.unions.push({
        id: 'u_001',
        mainMemberId: father.id,
        spouseId: mother.id,
        order: 1,
        label: father.gender === 'F' ? 'Chồng' : 'Vợ cả',
        childrenIds: []
      });
    }
    return data;
  }

  function reorderChild(data, unionId, childId, direction) {
    const u = (data.unions || []).find((x) => x.id === unionId);
    if (!u || !Array.isArray(u.childrenIds)) return false;
    const idx = u.childrenIds.indexOf(childId);
    if (idx === -1) return false;
    const target = idx + (direction < 0 ? -1 : 1);
    if (target < 0 || target >= u.childrenIds.length) return false;
    const tmp = u.childrenIds[idx];
    u.childrenIds[idx] = u.childrenIds[target];
    u.childrenIds[target] = tmp;
    touchMeta(data);
    return true;
  }

  function moveChildToUnion(data, childId, targetUnionId) {
    const target = (data.unions || []).find((u) => u.id === targetUnionId);
    if (!target || !data.members[childId]) return false;
    const current = getParentUnion(data, childId);
    if (current && current.id === target.id) return false;
    if (current && Array.isArray(current.childrenIds)) {
      current.childrenIds = current.childrenIds.filter((cid) => cid !== childId);
    }
    if (!Array.isArray(target.childrenIds)) target.childrenIds = [];
    if (!target.childrenIds.includes(childId)) {
      target.childrenIds.push(childId);
    }
    touchMeta(data);
    return true;
  }

  function reorderUnion(data, unionId, direction) {
    const u = (data.unions || []).find((x) => x.id === unionId);
    if (!u) return false;
    const siblings = getUnionsAsMain(data, u.mainMemberId);
    const idx = siblings.findIndex((x) => x.id === unionId);
    if (idx === -1) return false;
    const targetIdx = idx + (direction < 0 ? -1 : 1);
    if (targetIdx < 0 || targetIdx >= siblings.length) return false;
    // Swap order values and normalize 1..n
    const tmp = siblings[idx];
    siblings[idx] = siblings[targetIdx];
    siblings[targetIdx] = tmp;
    siblings.forEach((s, i) => {
      s.order = i + 1;
    });
    touchMeta(data);
    return true;
  }

  function diffData(baseline, current) {
    const baseM = (baseline && baseline.members) || {};
    const curM = (current && current.members) || {};
    const added = [];
    const updated = [];
    const removed = [];

    const memberSnapshot = (m) =>
      JSON.stringify({
        fullName: m.fullName,
        alias: m.alias,
        gender: m.gender,
        avatar: m.avatar,
        birthSolar: m.birthSolar,
        birthLunar: m.birthLunar,
        isDeceased: m.isDeceased,
        deathSolar: m.deathSolar,
        deathLunar: m.deathLunar,
        tombLocation: m.tombLocation,
        tags: m.tags,
        phone: m.phone || '',
        zalo: m.zalo || '',
        facebook: m.facebook || '',
        albumUrl: m.albumUrl,
        notes: m.notes
      });

    Object.keys(curM).forEach((id) => {
      if (!baseM[id]) {
        added.push({ id, fullName: curM[id].fullName });
      } else if (memberSnapshot(baseM[id]) !== memberSnapshot(curM[id])) {
        updated.push({ id, fullName: curM[id].fullName });
      }
    });

    Object.keys(baseM).forEach((id) => {
      if (!curM[id]) {
        removed.push({ id, fullName: baseM[id].fullName });
      }
    });

    const metaSnap = (meta) =>
      JSON.stringify({
        familyName: (meta && meta.familyName) || '',
        originPlace: (meta && meta.originPlace) || '',
        adminZalo: (meta && meta.adminZalo) || '',
        phaKy: (meta && meta.phaKy) || '',
        rootId: (meta && meta.rootId) || '',
        viewerPasscode: (meta && meta.viewerPasscode) || ''
      });
    const metaChanged = Boolean(baseline) && metaSnap(baseline.meta) !== metaSnap(current.meta);
    const unionsChanged =
      Boolean(baseline) &&
      JSON.stringify(baseline.unions || []) !== JSON.stringify(current.unions || []);

    return {
      added,
      updated,
      removed,
      metaChanged,
      unionsChanged,
      totalChanges: added.length + updated.length + removed.length + (metaChanged ? 1 : 0) + (unionsChanged ? 1 : 0)
    };
  }

  GiaPha.graph = {
    newMemberId,
    newUnionId,
    normalizeMember,
    initFreshFamily,
    getUnionsAsMain,
    getUnionsAsSpouse,
    getAllUnionsForMember,
    getParentUnion,
    getParentIds,
    getSpouseLabelDefault,
    addMember,
    updateMember,
    addSpouse,
    updateUnionLabel,
    reorderUnion,
    addChild,
    reorderChild,
    moveChildToUnion,
    addSibling,
    addParentRoot,
    deleteMember,
    computeGenerations,
    isBloodline,
    getBloodlineRepresentative,
    getAncestorsPath,
    getDirectLineage,
    getSubtreeMemberIds,
    computeKinship,
    validateData,
    diffData,
    computeStats,
    touchMeta
  };
})(typeof window !== 'undefined' ? window : globalThis);
