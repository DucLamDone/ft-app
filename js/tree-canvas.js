/* ============================================================================
 * js/tree-canvas.js — Interactive Pan/Zoom Family Tree Canvas + High-Res PNG
 * Horizontal multi-spouse layout with dedicated per-wife child connectors,
 * collapse/expand, Fit-to-screen, branch filter, lineage highlight,
 * 1-finger pan + 2-finger pinch-to-zoom (touch-action: none).
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  const CARD_W = 176;
  const CARD_H = 98;
  const SPOUSE_GAP = 40;
  const SIBLING_GAP = 26;
  const UNION_GROUP_GAP = 48;
  const GEN_GAP = 86;
  const PADDING = 72;

  const LOTUS_SVG =
    '<svg class="node-lotus" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 3c-1.8 2.8-2.6 5.6-2.4 8.2C7.4 9.7 5 9.1 2.8 9.6c1.2 3.1 3.6 5.4 6.8 6.4-1.7.4-3.4 1.1-4.8 2.2 2.4.8 5.2.6 7.2-.8 2 1.4 4.8 1.6 7.2.8-1.4-1.1-3.1-1.8-4.8-2.2 3.2-1 5.6-3.3 6.8-6.4-2.2-.5-4.6.1-6.8 1.6.2-2.6-.6-5.4-2.4-8.2z"/>' +
    '</svg>';

  function getInitials(name) {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function formatYearSpan(m) {
    const extract = (s, l) => {
      if (GiaPha.lunar) {
        const y = GiaPha.lunar.extractYear(s, l);
        if (y) return '' + y;
      }
      return '';
    };
    const by = extract(m.birthSolar, m.birthLunar) || (m.birthSolar ? m.birthSolar : '');
    if (m.isDeceased) {
      const dy = extract(m.deathSolar, m.deathLunar) || '';
      if (by && dy) return by + ' – ' + dy;
      if (by) return by + ' – †';
      if (dy) return '† ' + dy;
      return 'Đã khuất';
    }
    return by ? 'Sinh ' + by : 'Còn sống';
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  class TreeCanvas {
    constructor(viewportEl, options) {
      this.viewport = viewportEl;
      this.opts = options || {};
      this.data = null;
      this.gens = {};
      this.selectedId = null;
      this.branchRootId = null;
      this.collapsed = new Set();
      this.layout = null;

      this.tx = 0;
      this.ty = 0;
      this.scale = 1;
      this.minScale = 0.25;
      this.maxScale = 4.0;

      this.pointers = new Map();
      this.dragMoved = false;
      this.lastPinchDist = null;
      this.lastPinchCenter = null;

      this.supportsZoom =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('zoom', '1.5');
      this.committedScale = 1;
      this._zoomSettleTimer = null;

      this.panEl = document.createElement('div');
      this.panEl.className = 'tree-pan';

      this.stage = document.createElement('div');
      this.stage.className = 'tree-stage';
      this.panEl.appendChild(this.stage);
      this.viewport.appendChild(this.panEl);

      this._bindPointerEvents();
    }

    _bindPointerEvents() {
      const vp = this.viewport;

      vp.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.collapse-btn')) return;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 1) {
          this.dragMoved = false;
          this.dragStart = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty };
        } else if (this.pointers.size === 2) {
          this.dragMoved = true;
          const pts = Array.from(this.pointers.values());
          this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          this.lastPinchCenter = {
            x: (pts[0].x + pts[1].x) / 2,
            y: (pts[0].y + pts[1].y) / 2
          };
        }
        vp.classList.add('dragging');
      });

      window.addEventListener('pointermove', (e) => {
        if (!this.pointers.has(e.pointerId)) return;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size === 1 && this.dragStart) {
          const dx = e.clientX - this.dragStart.x;
          const dy = e.clientY - this.dragStart.y;
          if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
            this.dragMoved = true;
          }
          if (this.dragMoved) {
            this.tx = this.dragStart.tx + dx;
            this.ty = this.dragStart.ty + dy;
            this._applyTransform();
          }
        } else if (this.pointers.size === 2) {
          const pts = Array.from(this.pointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const center = {
            x: (pts[0].x + pts[1].x) / 2,
            y: (pts[0].y + pts[1].y) / 2
          };
          if (this.lastPinchDist && this.lastPinchCenter) {
            const rect = vp.getBoundingClientRect();
            const ratio = dist / this.lastPinchDist;
            const nextScale = Math.max(this.minScale, Math.min(this.maxScale, this.scale * ratio));
            const factor = nextScale / this.scale;
            const cx = center.x - rect.left;
            const cy = center.y - rect.top;
            this.tx = cx - (cx - this.tx) * factor + (center.x - this.lastPinchCenter.x);
            this.ty = cy - (cy - this.ty) * factor + (center.y - this.lastPinchCenter.y);
            this.scale = nextScale;
            this._applyTransform();
            this._scheduleCrispZoom(140);
          }
          this.lastPinchDist = dist;
          this.lastPinchCenter = center;
        }
      });

      const endPointer = (e) => {
        if (!this.pointers.has(e.pointerId)) return;
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) {
          this.lastPinchDist = null;
          this.lastPinchCenter = null;
          this._commitCrispZoom();
        }
        if (this.pointers.size === 1) {
          const rem = Array.from(this.pointers.values())[0];
          this.dragStart = { x: rem.x, y: rem.y, tx: this.tx, ty: this.ty };
          this.dragMoved = true;
        } else if (this.pointers.size === 0) {
          vp.classList.remove('dragging');
          this.dragStart = null;
        }
      };

      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);

      // Mouse wheel zoom
      vp.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const rect = vp.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const delta = e.deltaY < 0 ? 1.12 : 0.89;
          const nextScale = Math.max(this.minScale, Math.min(this.maxScale, this.scale * delta));
          const factor = nextScale / this.scale;
          this.tx = mx - (mx - this.tx) * factor;
          this.ty = my - (my - this.ty) * factor;
          this.scale = nextScale;
          this._applyTransform();
          this._scheduleCrispZoom(140);
        },
        { passive: false }
      );

      // Click empty space clears selection? Keep subtle — only drag ignored
    }

    _applyTransform() {
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      const rx = Math.round(this.tx * dpr) / dpr;
      const ry = Math.round(this.ty * dpr) / dpr;
      const ratio = this.supportsZoom ? this.scale / this.committedScale : this.scale;
      const r = Math.round(ratio * 10000) / 10000;
      if (Math.abs(r - 1) < 0.0005) {
        this.panEl.style.transform = `translate(${rx}px, ${ry}px)`;
      } else {
        this.panEl.style.transform = `translate(${rx}px, ${ry}px) scale(${r})`;
      }
    }

    _commitCrispZoom() {
      if (this._zoomSettleTimer) {
        clearTimeout(this._zoomSettleTimer);
        this._zoomSettleTimer = null;
      }
      if (!this.supportsZoom) {
        this._applyTransform();
        return;
      }
      if (this.pointers.size >= 2) return;
      const targetCommitted = this.scale > 1.001 ? Math.round(this.scale * 1000) / 1000 : 1;
      if (Math.abs(targetCommitted - this.committedScale) > 0.001) {
        this.committedScale = targetCommitted;
        this.stage.style.zoom = this.committedScale === 1 ? '' : String(this.committedScale);
      }
      this._applyTransform();
    }

    _scheduleCrispZoom(delayMs) {
      if (this._zoomSettleTimer) clearTimeout(this._zoomSettleTimer);
      this._zoomSettleTimer = setTimeout(() => {
        this._zoomSettleTimer = null;
        this._commitCrispZoom();
      }, delayMs || 140);
    }

    setData(data, options) {
      this.data = data;
      this.gens = GiaPha.graph.computeGenerations(data);
      const opts = options || {};
      this.render();
      if (opts.fit) {
        this.fitToScreen();
      }
    }

    setSelected(id) {
      this.selectedId = id;
      this._applyHighlights();
    }

    setBranchFilter(id) {
      this.branchRootId = id || null;
      this.render();
      this.fitToScreen();
    }

    toggleCollapse(memberId) {
      if (this.collapsed.has(memberId)) this.collapsed.delete(memberId);
      else this.collapsed.add(memberId);
      this.render();
    }

    expandAll() {
      this.collapsed.clear();
      this.render();
    }

    _countDescendants(memberId, visited) {
      const seen = visited || new Set();
      if (seen.has(memberId)) return 0;
      seen.add(memberId);
      let total = 0;
      const unions = GiaPha.graph.getUnionsAsMain(this.data, memberId);
      unions.forEach((u) => {
        (u.childrenIds || []).forEach((cid) => {
          if (this.data.members[cid] && !seen.has(cid)) {
            total += 1 + this._countDescendants(cid, seen);
          }
        });
      });
      return total;
    }

    _computeLayout() {
      const data = this.data;
      const graph = GiaPha.graph;
      const rootId =
        this.branchRootId && data.members[this.branchRootId]
          ? this.branchRootId
          : data.meta && data.meta.rootId;

      if (!rootId || !data.members[rootId]) {
        return { nodes: [], edges: [], badges: [], width: 400, height: 300, nodeMap: {} };
      }

      const nodes = [];
      const edges = [];
      const badges = [];
      const nodeMap = {};
      const placed = new Set();

      // Build tree representation recursively (safe against cycles)
      const measure = (memberId, guard) => {
        if (!memberId || !data.members[memberId] || guard.has(memberId)) return null;
        guard.add(memberId);

        const unions = graph.getUnionsAsMain(data, memberId);
        const spouses = unions.filter((u) => u.spouseId && data.members[u.spouseId]);
        const isCollapsed = this.collapsed.has(memberId);

        // Width of the horizontal parent row: main card + spouse cards
        const spouseCount = spouses.length;
        const rowW = CARD_W + spouseCount * (SPOUSE_GAP + CARD_W);

        // Measure children grouped by union (each wife keeps her own children cluster)
        const unionLayouts = [];
        let allChildrenW = 0;
        let maxExtraRail = 0;

        if (!isCollapsed) {
          unions.forEach((u, uIdx) => {
            const cids = (u.childrenIds || []).filter((cid) => data.members[cid] && !guard.has(cid));
            const childTrees = [];
            let groupW = 0;
            cids.forEach((cid, ci) => {
              const ct = measure(cid, guard);
              if (ct) {
                childTrees.push(ct);
                groupW += ct.subtreeW + (ci > 0 ? SIBLING_GAP : 0);
              }
            });
            if (childTrees.length > 0) {
              if (unionLayouts.length > 0) allChildrenW += UNION_GROUP_GAP;
              allChildrenW += groupW;
            }
            unionLayouts.push({ union: u, uIdx, childTrees, groupW });
          });
          if (unionLayouts.filter((ul) => ul.childTrees.length > 0).length > 1) {
            maxExtraRail = (unionLayouts.length - 1) * 14;
          }
        }

        const subtreeW = Math.max(rowW, allChildrenW);
        const totalChildrenCount = isCollapsed ? this._countDescendants(memberId) : 0;
        const hasAnyChildren = unions.some((u) => (u.childrenIds || []).some((cid) => data.members[cid]));

        return {
          memberId,
          unions,
          spouses,
          unionLayouts,
          rowW,
          allChildrenW,
          subtreeW,
          maxExtraRail,
          isCollapsed,
          hasAnyChildren,
          hiddenCount: totalChildrenCount
        };
      };

      const place = (tree, leftX, topY) => {
        if (!tree || placed.has(tree.memberId)) return;
        placed.add(tree.memberId);

        const rowLeft = leftX + (tree.subtreeW - tree.rowW) / 2;
        const mainNode = {
          id: tree.memberId,
          member: data.members[tree.memberId],
          x: rowLeft,
          y: topY,
          gen: this.gens[tree.memberId] || 1,
          isMain: true,
          isRoot: tree.memberId === data.meta.rootId,
          hasAnyChildren: tree.hasAnyChildren,
          isCollapsed: tree.isCollapsed,
          hiddenCount: tree.hiddenCount
        };
        nodes.push(mainNode);
        nodeMap[mainNode.id] = mainNode;

        // Place spouse cards horizontally on the same row
        const spouseNodeByUnion = {};
        let curSpouseX = rowLeft + CARD_W + SPOUSE_GAP;
        tree.spouses.forEach((u) => {
          if (placed.has(u.spouseId)) return;
          placed.add(u.spouseId);
          const spNode = {
            id: u.spouseId,
            member: data.members[u.spouseId],
            x: curSpouseX,
            y: topY,
            gen: this.gens[u.spouseId] || mainNode.gen,
            isMain: false,
            unionId: u.id,
            spouseLabel: u.label || ''
          };
          nodes.push(spNode);
          nodeMap[spNode.id] = spNode;
          spouseNodeByUnion[u.id] = spNode;

          // Marriage horizontal connector (from main card / previous spouse card? draw elevated marriage rail for 2nd+ spouse so it never crosses 1st spouse card!)
          const idx = tree.spouses.indexOf(u);
          if (idx === 0) {
            const my = topY + CARD_H * 0.48;
            edges.push({
              type: 'marriage',
              unionId: u.id,
              d: `M ${mainNode.x + CARD_W} ${my} L ${spNode.x} ${my}`,
              memberIds: [mainNode.id, spNode.id]
            });
            if (u.label) {
              badges.push({
                unionId: u.id,
                text: u.label,
                x: (mainNode.x + CARD_W + spNode.x) / 2,
                y: my - 12
              });
            }
          } else {
            // Arc nicely above the parent row from mainNode top-center to spouse top-center
            const arcY = topY - 14 - (idx - 1) * 14;
            const startX = mainNode.x + CARD_W / 2 + idx * 10;
            const endX = spNode.x + CARD_W / 2;
            edges.push({
              type: 'marriage',
              unionId: u.id,
              d: `M ${startX} ${topY} L ${startX} ${arcY} L ${endX} ${arcY} L ${endX} ${topY}`,
              memberIds: [mainNode.id, spNode.id]
            });
            if (u.label) {
              badges.push({
                unionId: u.id,
                text: u.label,
                x: endX,
                y: topY - 10
              });
            }
          }
          curSpouseX += CARD_W + SPOUSE_GAP;
        });

        // Place children clusters below, each wife dropping its own orthogonal rail!
        if (!tree.isCollapsed) {
          const activeGroups = tree.unionLayouts.filter((ul) => ul.childTrees.length > 0);
          const childTopY = topY + CARD_H + GEN_GAP + tree.maxExtraRail;
          let curGroupX = leftX + (tree.subtreeW - tree.allChildrenW) / 2;

          activeGroups.forEach((ul, gIdx) => {
            const u = ul.union;
            const spNode = spouseNodeByUnion[u.id];
            // Origin of vertical stem: spouse bottom-center (distinct per wife!), or main card bottom-center if no spouse
            const originX = spNode ? spNode.x + CARD_W / 2 : mainNode.x + CARD_W / 2;
            const originY = topY + CARD_H;

            // Staggered horizontal rail Y so separate wife lines never overlap
            const railY = topY + CARD_H + 28 + gIdx * 16;

            const childCenters = [];
            let cx = curGroupX;
            ul.childTrees.forEach((ct, ci) => {
              place(ct, cx, childTopY);
              const cn = nodeMap[ct.memberId];
              if (cn) childCenters.push(cn.x + CARD_W / 2);
              cx += ct.subtreeW + (ci < ul.childTrees.length - 1 ? SIBLING_GAP : 0);
            });

            if (childCenters.length > 0) {
              const minX = Math.min(originX, Math.min.apply(null, childCenters));
              const maxX = Math.max(originX, Math.max.apply(null, childCenters));

              // Stem from wife/main parent down to rail
              edges.push({
                type: 'parent',
                unionId: u.id,
                d: `M ${originX} ${originY} L ${originX} ${railY}`,
                memberIds: [mainNode.id, spNode ? spNode.id : null].filter(Boolean)
              });
              // Horizontal distribution rail
              if (maxX > minX) {
                edges.push({
                  type: 'parent',
                  unionId: u.id,
                  d: `M ${minX} ${railY} L ${maxX} ${railY}`,
                  memberIds: u.childrenIds || []
                });
              }
              // Vertical drops to each child card
              ul.childTrees.forEach((ct) => {
                const cn = nodeMap[ct.memberId];
                if (cn) {
                  const childX = cn.x + CARD_W / 2;
                  edges.push({
                    type: 'child',
                    unionId: u.id,
                    childId: cn.id,
                    d: `M ${childX} ${railY} L ${childX} ${cn.y}`,
                    memberIds: [cn.id]
                  });
                }
              });
            }

            curGroupX += ul.groupW + UNION_GROUP_GAP;
          });
        }
      };

      const tree = measure(rootId, new Set());
      place(tree, PADDING, PADDING);

      let maxX = 400;
      let maxY = 260;
      nodes.forEach((n) => {
        maxX = Math.max(maxX, n.x + CARD_W + PADDING);
        maxY = Math.max(maxY, n.y + CARD_H + PADDING);
      });

      // Adjust edges if any arc went negative Y
      const topPadOffset = 30;
      nodes.forEach((n) => (n.y += topPadOffset));
      badges.forEach((b) => (b.y += topPadOffset));
      edges.forEach((e) => {
        e.d = e.d.replace(/([ML]\s+[-\d.]+\s+)([-\d.]+)/g, (_, prefix, yVal) => {
          return prefix + (parseFloat(yVal) + topPadOffset);
        });
      });
      maxY += topPadOffset;

      return { nodes, edges, badges, width: maxX, height: maxY, nodeMap };
    }

    render() {
      if (!this.data) return;
      this.layout = this._computeLayout();
      const { nodes, edges, badges, width, height } = this.layout;

      this.stage.style.width = width + 'px';
      this.stage.style.height = height + 'px';

      const svgParts = [
        `<svg class="tree-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
      ];
      edges.forEach((e, idx) => {
        svgParts.push(
          `<path class="tree-connector ${e.type}" data-idx="${idx}" data-union="${e.unionId || ''}" data-child="${e.childId || ''}" d="${e.d}"></path>`
        );
      });
      svgParts.push('</svg>');

      const badgesHtml = badges
        .map(
          (b) =>
            `<div class="tree-union-badge" data-union="${b.unionId}" style="left:${b.x}px;top:${b.y}px">${escapeHtml(b.text)}</div>`
        )
        .join('');

      const cardsHtml = nodes
        .map((n) => {
          const m = n.member;
          const cls = [
            'node-card',
            m.gender === 'F' ? 'female' : 'male',
            m.isDeceased ? 'deceased' : '',
            n.isRoot ? 'is-root' : ''
          ]
            .filter(Boolean)
            .join(' ');
          const avatarHtml = m.avatar
            ? `<img class="node-avatar" src="${m.avatar}" alt="${escapeHtml(m.fullName)}"/>`
            : `<div class="node-avatar">${escapeHtml(getInitials(m.fullName))}</div>`;
          const genLabel = n.isRoot ? 'Cụ Tổ • Đời 1' : 'Đời ' + n.gen;
          const tagsShort = (m.tags || []).slice(0, 2);
          const tagsHtml = tagsShort
            .map((t) => `<span class="node-tag-dot">${escapeHtml(t)}</span>`)
            .join('');
          const collapseHtml =
            n.isMain && n.hasAnyChildren
              ? `<button class="collapse-btn" type="button" data-collapse="${n.id}" title="${
                  n.isCollapsed ? 'Mở rộng nhánh' : 'Thu gọn nhánh'
                }">${n.isCollapsed ? '+' + n.hiddenCount : '−'}</button>`
              : '';
          const deathHint =
            m.isDeceased && m.deathLunar
              ? 'Giỗ ' + escapeHtml(m.deathLunar.split(' ')[0])
              : '';
          return (
            `<div class="${cls}" data-id="${m.id}" style="left:${n.x}px;top:${n.y}px">` +
            `<div class="node-top">` +
            avatarHtml +
            `<div class="node-identity">` +
            `<div class="node-gen-row"><span>${genLabel}</span>${m.isDeceased ? LOTUS_SVG : ''}</div>` +
            `<div class="node-name">${escapeHtml(m.fullName)}</div>` +
            (m.alias ? `<div class="node-alias">${escapeHtml(m.alias)}</div>` : '') +
            `</div></div>` +
            `<div class="node-meta"><span>${escapeHtml(formatYearSpan(m))}</span><span>${deathHint}</span></div>` +
            (tagsHtml ? `<div class="node-tags">${tagsHtml}</div>` : '') +
            collapseHtml +
            `</div>`
          );
        })
        .join('');

      this.stage.innerHTML = svgParts.join('') + badgesHtml + cardsHtml;

      // Wire card clicks & collapse buttons
      this.stage.querySelectorAll('.node-card').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.collapse-btn')) return;
          if (this.dragMoved) return;
          const id = card.getAttribute('data-id');
          if (this.opts.onSelectMember) this.opts.onSelectMember(id);
        });
      });

      this.stage.querySelectorAll('.collapse-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-collapse');
          this.toggleCollapse(id);
        });
      });

      this._applyHighlights();
      this._commitCrispZoom();
    }

    _applyHighlights() {
      if (!this.data || !this.layout) return;
      const cards = this.stage.querySelectorAll('.node-card');
      const paths = this.stage.querySelectorAll('.tree-connector');
      const badges = this.stage.querySelectorAll('.tree-union-badge');

      if (!this.selectedId || !this.data.members[this.selectedId]) {
        cards.forEach((c) => c.classList.remove('selected', 'highlighted', 'dimmed'));
        paths.forEach((p) => p.classList.remove('highlighted', 'dimmed'));
        badges.forEach((b) => b.classList.remove('highlighted'));
        return;
      }

      const lineage = GiaPha.graph.getDirectLineage(this.data, this.selectedId);
      cards.forEach((c) => {
        const id = c.getAttribute('data-id');
        c.classList.remove('selected', 'highlighted', 'dimmed');
        if (id === this.selectedId) c.classList.add('selected');
        else if (lineage.memberIds.has(id)) c.classList.add('highlighted');
        else c.classList.add('dimmed');
      });

      paths.forEach((p) => {
        const uId = p.getAttribute('data-union');
        const cId = p.getAttribute('data-child');
        p.classList.remove('highlighted', 'dimmed');
        if (p.classList.contains('child')) {
          if (lineage.memberIds.has(cId)) p.classList.add('highlighted');
          else p.classList.add('dimmed');
        } else if (lineage.unionIds.has(uId)) {
          p.classList.add('highlighted');
        } else {
          p.classList.add('dimmed');
        }
      });

      badges.forEach((b) => {
        const uId = b.getAttribute('data-union');
        b.classList.toggle('highlighted', lineage.unionIds.has(uId));
      });
    }

    fitToScreen() {
      if (!this.layout) return;
      const vpW = this.viewport.clientWidth || 360;
      const rawH = this.viewport.clientHeight || 500;
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      const vpH = isMobile ? Math.max(240, rawH - 68) : rawH;
      const pad = isMobile ? 16 : 28;
      const scaleX = (vpW - pad * 2) / this.layout.width;
      const scaleY = (vpH - pad * 2) / this.layout.height;
      this.scale = Math.max(this.minScale, Math.min(1.08, Math.min(scaleX, scaleY)));
      this.tx = (vpW - this.layout.width * this.scale) / 2;
      const freeY = vpH - this.layout.height * this.scale;
      this.ty = isMobile ? Math.max(pad, Math.min(56, freeY * 0.25)) : Math.max(pad, freeY / 2);
      this._commitCrispZoom();
    }

    zoomBy(factor) {
      const vpW = this.viewport.clientWidth || 360;
      const vpH = this.viewport.clientHeight || 500;
      const cx = vpW / 2;
      const cy = vpH / 2;
      const nextScale = Math.max(this.minScale, Math.min(this.maxScale, this.scale * factor));
      const realFactor = nextScale / this.scale;
      this.tx = cx - (cx - this.tx) * realFactor;
      this.ty = cy - (cy - this.ty) * realFactor;
      this.scale = nextScale;
      this._commitCrispZoom();
    }

    panToMember(id, flash) {
      if (!this.layout) return;
      let node = this.layout.nodeMap[id];
      // Expand ancestors if hidden inside a collapsed node
      if (!node) {
        const path = GiaPha.graph.getAncestorsPath(this.data, id);
        path.forEach((pid) => this.collapsed.delete(pid));
        this.branchRootId = null;
        this.render();
        node = this.layout.nodeMap[id];
      }
      if (!node) return;

      const vpW = this.viewport.clientWidth || 360;
      const vpH = this.viewport.clientHeight || 500;
      this.scale = Math.max(this.scale, 0.92);
      this.tx = vpW / 2 - (node.x + CARD_W / 2) * this.scale;
      this.ty = vpH / 2 - (node.y + CARD_H / 2) * this.scale;
      this._commitCrispZoom();

      if (flash) {
        const card = this.stage.querySelector(`.node-card[data-id="${id}"]`);
        if (card) {
          card.classList.remove('search-flash');
          void card.offsetWidth;
          card.classList.add('search-flash');
        }
      }
    }

    // --- Ultra-HD PNG Export using offscreen Canvas (adaptive iOS/Android/Desktop limits, with avatars) ---
    async exportTreePNG() {
      if (!this.layout) this.render();
      const { nodes, edges, badges, width, height } = this.layout;
      const titleH = 82;
      const totalH = height + titleH;
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
      const isIOS =
        /iPhone|iPad|iPod/i.test(ua) ||
        (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isAndroid = /Android/i.test(ua);
      const maxDim = isIOS ? 4096 : isAndroid ? 8192 : 14000;
      const maxArea = isIOS ? 16000000 : isAndroid ? 33000000 : 64000000;
      const maxDpr = isIOS ? 3 : isAndroid ? 3.5 : 4;
      const scaleByDim = Math.min(maxDim / Math.max(1, width), maxDim / Math.max(1, totalH));
      const scaleByArea = Math.sqrt(maxArea / Math.max(1, width * totalH));
      const dpr = Math.max(1, Math.min(maxDpr, scaleByDim, scaleByArea));

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(totalH * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Preload unique avatar images safely (skip failed loads without blocking export)
      const avatarMap = new Map();
      await Promise.all(
        nodes.map((n) => {
          const src = n.member && n.member.avatar;
          if (!src) return Promise.resolve();
          return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              avatarMap.set(n.member.id, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = src;
          });
        })
      );

      // Helper for rounded rect
      const roundRect = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      // Helper to truncate text cleanly by rendered width
      const fitText = (text, maxW) => {
        const s = String(text || '');
        if (!s || ctx.measureText(s).width <= maxW) return s;
        let lo = 0;
        let hi = s.length;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (ctx.measureText(s.slice(0, mid) + '…').width <= maxW) lo = mid;
          else hi = mid - 1;
        }
        return lo > 0 ? s.slice(0, lo) + '…' : '';
      };

      // Warm parchment background
      ctx.fillStyle = '#FBF8F1';
      ctx.fillRect(0, 0, width, totalH);

      // Header band
      ctx.fillStyle = '#8B1E1E';
      ctx.fillRect(0, 0, width, titleH - 4);
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(0, titleH - 4, width, 4);

      const familyName = (this.data.meta && this.data.meta.familyName) || 'Gia Phả Dòng Họ';
      const origin = (this.data.meta && this.data.meta.originPlace) || '';
      ctx.fillStyle = '#FFFDF8';
      ctx.font = 'bold 26px "Palatino Linotype", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(familyName, width / 2, 38);
      if (origin) {
        ctx.fillStyle = 'rgba(251, 248, 241, 0.9)';
        ctx.font = '13.5px -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(origin, width / 2, 60);
      }

      ctx.save();
      ctx.translate(0, titleH);

      // Draw SVG connector paths
      edges.forEach((e) => {
        ctx.beginPath();
        const p = new Path2D(e.d);
        ctx.strokeStyle = e.type === 'marriage' ? '#B8860B' : '#A9967B';
        ctx.lineWidth = e.type === 'marriage' ? 2.4 : 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke(p);
      });

      // Draw cards with circular HD avatars
      nodes.forEach((n) => {
        const m = n.member;
        roundRect(n.x, n.y, CARD_W, CARD_H, 11);
        ctx.fillStyle = m.isDeceased ? '#F2ECE0' : m.gender === 'F' ? '#FCF6F7' : '#F6F9FB';
        ctx.fill();
        ctx.strokeStyle = n.isRoot ? '#B8860B' : m.isDeceased ? '#B8A889' : m.gender === 'F' ? '#D6A8B5' : '#9EB8CB';
        ctx.lineWidth = n.isRoot ? 2.2 : 1.5;
        ctx.stroke();

        // Top color bar
        ctx.fillStyle = m.isDeceased ? '#9B8765' : m.gender === 'F' ? '#8E3A51' : '#2C536E';
        ctx.fillRect(n.x + 12, n.y + 1, CARD_W - 24, 3);

        // Circular avatar (36x36) at (n.x + 10, n.y + 12)
        const avSize = 36;
        const avX = n.x + 10;
        const avY = n.y + 14;
        const avCx = avX + avSize / 2;
        const avCy = avY + avSize / 2;
        const avR = avSize / 2;
        const avImg = avatarMap.get(m.id);

        ctx.save();
        ctx.beginPath();
        ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.fillStyle = m.isDeceased ? '#E6DECE' : m.gender === 'F' ? '#F7EAEF' : '#EBF2F7';
        ctx.fill();
        ctx.clip();

        if (avImg && avImg.naturalWidth > 0 && avImg.naturalHeight > 0) {
          // Cover-crop preserving aspect ratio
          const iw = avImg.naturalWidth;
          const ih = avImg.naturalHeight;
          const scale = Math.max(avSize / iw, avSize / ih);
          const sw = avSize / scale;
          const sh = avSize / scale;
          const sx = (iw - sw) / 2;
          const sy = (ih - sh) / 2;
          ctx.drawImage(avImg, sx, sy, sw, sh, avX, avY, avSize, avSize);
        } else {
          ctx.fillStyle = m.isDeceased ? '#7A6852' : m.gender === 'F' ? '#8E3A51' : '#2C536E';
          ctx.font = 'bold 14px "Palatino Linotype", Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(getInitials(m.fullName), avCx, avCy + 0.5);
          ctx.textBaseline = 'alphabetic';
        }
        ctx.restore();

        // Avatar ring border
        ctx.beginPath();
        ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
        ctx.strokeStyle = m.isDeceased ? '#9C8B71' : m.gender === 'F' ? '#8E3A51' : '#2C536E';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Text next to avatar
        const textX = n.x + 54;
        const maxTextW = CARD_W - 62;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#8A796D';
        ctx.font = 'bold 9.5px -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(n.isRoot ? 'CỤ TỔ • ĐỜI 1' : 'ĐỜI ' + n.gen, textX, n.y + 22);

        ctx.fillStyle = '#2A1F1A';
        ctx.font = 'bold 12.5px -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(fitText(m.fullName, maxTextW), textX, n.y + 40);

        if (m.alias) {
          ctx.fillStyle = '#66564B';
          ctx.font = 'italic 10.5px -apple-system, "Segoe UI", sans-serif';
          ctx.fillText(fitText(m.alias, maxTextW), textX, n.y + 55);
        }

        // Subtle divider before bottom meta row
        ctx.strokeStyle = 'rgba(139, 117, 94, 0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(n.x + 10, n.y + 68);
        ctx.lineTo(n.x + CARD_W - 10, n.y + 68);
        ctx.stroke();

        // Bottom row: year span & Giỗ lunar date
        ctx.fillStyle = '#5C4C38';
        ctx.font = '10.5px -apple-system, "Segoe UI", sans-serif';
        const hasDeathLunar = Boolean(m.isDeceased && m.deathLunar);
        const yearMaxW = hasDeathLunar ? CARD_W - 88 : CARD_W - 20;
        ctx.fillText(fitText(formatYearSpan(m), yearMaxW), n.x + 10, n.y + 84);
        if (hasDeathLunar) {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#8B1E1E';
          ctx.font = 'bold 10.5px -apple-system, "Segoe UI", sans-serif';
          ctx.fillText('Giỗ ' + m.deathLunar.split(' ')[0], n.x + CARD_W - 10, n.y + 84);
        }
      });

      // Draw union label pills
      badges.forEach((b) => {
        ctx.font = 'bold 10.5px -apple-system, "Segoe UI", sans-serif';
        const tw = ctx.measureText(b.text).width + 14;
        roundRect(b.x - tw / 2, b.y - 9, tw, 18, 9);
        ctx.fillStyle = '#FAF2DC';
        ctx.fill();
        ctx.strokeStyle = '#DFC47B';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#6B4A06';
        ctx.textAlign = 'center';
        ctx.fillText(b.text, b.x, b.y + 4);
      });

      ctx.restore();

      // Trigger high-resolution PNG download via toBlob (with toDataURL fallback)
      const triggerHref = (href, revokeAfter) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = 'so-do-gia-pha-hd.png';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
          if (revokeAfter && typeof URL !== 'undefined' && URL.revokeObjectURL) {
            URL.revokeObjectURL(href);
          }
        }, 15000);
      };

      await new Promise((resolve) => {
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((blob) => {
            if (blob && typeof URL !== 'undefined' && URL.createObjectURL) {
              triggerHref(URL.createObjectURL(blob), true);
            } else {
              triggerHref(canvas.toDataURL('image/png'), false);
            }
            resolve();
          }, 'image/png');
        } else {
          triggerHref(canvas.toDataURL('image/png'), false);
          resolve();
        }
      });
      return true;
    }
  }

  GiaPha.TreeCanvas = TreeCanvas;
  GiaPha.treeUtils = { getInitials, formatYearSpan, escapeHtml, LOTUS_SVG };
})(typeof window !== 'undefined' ? window : globalThis);
