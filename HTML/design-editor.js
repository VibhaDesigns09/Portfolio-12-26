/*
 * EEZ case study: design editor.
 * Open the page with ?design added to the address. Then:
 *  - Hover over anything in the page to see its box. Click it to select it.
 *  - Drag the top edge of the box to change the space above it, the bottom edge
 *    for the space below, and the right edge for its maximum width.
 *  - The inspector sets size, weight, line height, colour, alignment, spacing and width.
 *  - Up and Down arrows change the space above by 1px (Shift: 10px). Alt with an
 *    arrow changes the space below. Escape deselects.
 *  - Edits are kept in this browser and reapplied on every visit, with or without ?design.
 *  - Export copies the edits as CSS rules and JSON. Reset element clears the
 *    selected one. Reset all clears every design edit.
 * Margins collapse at the edges of a section: where two margins meet, the larger
 * one sets the gap, so the space drawn on the first or last element can differ
 * from the gap that shows on the page.
 */
(function () {
  'use strict';

  var STORE = 'eez-design-v1';
  var on = new URLSearchParams(location.search).has('design');
  var sel = null, hov = null, drag = null, raf = 0;
  var root, box, hoverBox, tag, panel, status, selLine, out;

  var PROPS = [
    { k: 'size', label: 'Size', css: 'font-size', unit: 'px', type: 'num' },
    { k: 'weight', label: 'Weight', css: 'font-weight', type: 'sel', opts: ['300', '400', '500', '600', '700'] },
    { k: 'lh', label: 'Line height', css: 'line-height', unit: 'px', type: 'num' },
    { k: 'color', label: 'Colour', css: 'color', type: 'color' },
    { k: 'align', label: 'Align', css: 'text-align', type: 'sel', opts: ['left', 'center', 'right'] },
    { k: 'mt', label: 'Space above', css: 'margin-top', unit: 'px', type: 'num' },
    { k: 'mb', label: 'Space below', css: 'margin-bottom', unit: 'px', type: 'num' },
    { k: 'pt', label: 'Padding top', css: 'padding-top', unit: 'px', type: 'num' },
    { k: 'pb', label: 'Padding bottom', css: 'padding-bottom', unit: 'px', type: 'num' },
    { k: 'mw', label: 'Max width', css: 'max-width', unit: 'px', type: 'num' }
  ];

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }

  function save(m) {
    try { localStorage.setItem(STORE, JSON.stringify(m)); } catch (e) {}
  }

  // Same path rule as text-editor.js, so both tools name an element the same way.
  function cssPath(el) {
    var parts = [];
    while (el && el.nodeType === 1 && el.tagName !== 'BODY') {
      var tag = el.tagName.toLowerCase();
      var parent = el.parentElement;
      if (parent) {
        var sibs = Array.prototype.filter.call(parent.children, function (c) {
          return c.tagName === el.tagName && !c.classList.contains('te-ui');
        });
        if (sibs.length > 1) tag += ':nth-of-type(' + (sibs.indexOf(el) + 1) + ')';
      }
      parts.unshift(tag);
      el = parent;
    }
    return parts.join(' > ');
  }

  function find(key) {
    try { return document.querySelector(key); } catch (e) { return null; }
  }

  function applyStored() {
    var m = load();
    Object.keys(m).forEach(function (key) {
      var el = find(key);
      if (!el) return;
      Object.keys(m[key]).forEach(function (css) { el.style.setProperty(css, m[key][css]); });
    });
  }

  function setStyle(el, css, value) {
    var key = cssPath(el), m = load();
    if (value === '' || value === null) {
      el.style.removeProperty(css);
      if (m[key]) {
        delete m[key][css];
        if (!Object.keys(m[key]).length) delete m[key];
      }
    } else {
      el.style.setProperty(css, value);
      m[key] = m[key] || {};
      m[key][css] = value;
    }
    save(m);
  }

  function resetEl(el) {
    var key = cssPath(el), m = load();
    Object.keys(m[key] || {}).forEach(function (css) { el.style.removeProperty(css); });
    delete m[key];
    save(m);
    say('Reset this element.');
    render();
  }

  function hex(c) {
    var n = (c.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3);
    return '#' + n.map(function (v) { return ('0' + Math.round(+v).toString(16)).slice(-2); }).join('');
  }

  function readVal(el, p) {
    var v = getComputedStyle(el).getPropertyValue(p.css).trim();
    if (p.type === 'color') return hex(v);
    if (p.type === 'sel') return v === 'start' ? 'left' : v === 'end' ? 'right' : v;
    if (v === 'none' || v === 'normal' || v === 'auto') return '';
    var n = parseFloat(v);
    return isNaN(n) ? '' : String(Math.round(n * 10) / 10);
  }

  function describe(t) {
    var s = t.tagName.toLowerCase();
    if (t.classList.length) s += '.' + t.classList[0];
    return s;
  }

  function say(msg) {
    if (status) status.textContent = msg;
  }

  // Only elements inside the page can be selected: not the editor, the side nav or scripts.
  function pick(t) {
    if (!t || !t.closest) return null;
    if (t.closest('[data-dx], .side, script, style')) return null;
    if (!t.closest('.page')) return null;
    return t;
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(render);
  }

  function place(b, t) {
    if (!t) { b.style.display = 'none'; return false; }
    var r = t.getBoundingClientRect();
    if (!r.width && !r.height) { b.style.display = 'none'; return false; }
    b.style.display = 'block';
    b.style.left = r.left + 'px';
    b.style.top = r.top + 'px';
    b.style.width = r.width + 'px';
    b.style.height = r.height + 'px';
    return true;
  }

  function shade(t) {
    var cs = getComputedStyle(t);
    var mt = Math.max(0, parseFloat(cs.marginTop) || 0);
    var mb = Math.max(0, parseFloat(cs.marginBottom) || 0);
    var a = box.querySelector('.dx-m.t'), b = box.querySelector('.dx-m.b');
    a.style.top = (-mt) + 'px';
    a.style.height = mt + 'px';
    a.style.display = mt ? 'block' : 'none';
    b.style.top = '100%';
    b.style.height = mb + 'px';
    b.style.display = mb ? 'block' : 'none';
    box.querySelector('.dx-h.r').style.display = cs.display === 'inline' ? 'none' : 'block';
  }

  function placeTag(t) {
    if (!t) { tag.style.display = 'none'; return; }
    var r = t.getBoundingClientRect(), cs = getComputedStyle(t);
    tag.textContent = describe(t) + '  ' + Math.round(parseFloat(cs.marginTop) || 0) + ' above · ' +
      Math.round(parseFloat(cs.marginBottom) || 0) + ' below';
    tag.style.display = 'block';
    tag.style.left = Math.max(8, r.left) + 'px';
    tag.style.top = (r.top < 26 ? r.bottom + 4 : r.top - 24) + 'px';
  }

  function fill() {
    var txt = sel ? sel.textContent.trim() : '';
    selLine.textContent = sel
      ? describe(sel) + (txt ? '  "' + txt.slice(0, 40) + (txt.length > 40 ? '…' : '') + '"' : '')
      : 'Hover over the page and click an element to select it.';
    PROPS.forEach(function (p) {
      var input = panel.querySelector('[data-k="' + p.k + '"]');
      if (!input) return;
      input.disabled = !sel;
      if (input === document.activeElement) return;
      input.value = sel ? readVal(sel, p) : '';
    });
  }

  function render() {
    raf = 0;
    if (!on || !root) return;
    if (place(box, sel)) { shade(sel); placeTag(sel); } else { placeTag(null); }
    place(hoverBox, hov && hov !== sel ? hov : null);
    fill();
  }

  function onField(e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-k');
    if (!k || !sel) return;
    var p = PROPS.filter(function (x) { return x.k === k; })[0];
    var v = e.target.value;
    if (p.type === 'num') setStyle(sel, p.css, v === '' ? '' : v + p.unit);
    else setStyle(sel, p.css, v);
    say('Saved.');
    schedule();
  }

  function startDrag(e, h) {
    e.preventDefault();
    e.stopPropagation();
    var kind = h.getAttribute('data-h'), cs = getComputedStyle(sel);
    drag = {
      kind: kind, x: e.clientX, y: e.clientY, el: sel,
      start: kind === 't' ? parseFloat(cs.marginTop) || 0
        : kind === 'b' ? parseFloat(cs.marginBottom) || 0
        : sel.getBoundingClientRect().width
    };
    document.addEventListener('pointermove', onDrag, true);
    document.addEventListener('pointerup', endDrag, true);
  }

  function onDrag(e) {
    if (!drag) return;
    var dy = e.clientY - drag.y, dx = e.clientX - drag.x;
    if (drag.kind === 't') setStyle(drag.el, 'margin-top', Math.max(0, Math.round(drag.start + dy)) + 'px');
    else if (drag.kind === 'b') setStyle(drag.el, 'margin-bottom', Math.max(0, Math.round(drag.start + dy)) + 'px');
    else setStyle(drag.el, 'max-width', Math.max(60, Math.round(drag.start + dx)) + 'px');
    say('Dragging. Release to keep.');
    schedule();
  }

  function endDrag() {
    drag = null;
    document.removeEventListener('pointermove', onDrag, true);
    document.removeEventListener('pointerup', endDrag, true);
    say('Saved.');
    schedule();
  }

  function exportAll() {
    var m = load(), keys = Object.keys(m);
    var css = keys.map(function (k) {
      return k + ' {\n' + Object.keys(m[k]).map(function (p) { return '  ' + p + ': ' + m[k][p] + ';'; }).join('\n') + '\n}';
    }).join('\n\n');
    out.hidden = false;
    out.value = '/* CSS */\n' + css + '\n\n/* JSON */\n' + JSON.stringify(m, null, 2);
    out.select();
    say(keys.length + ' element' + (keys.length === 1 ? '' : 's') + ' changed. Copy the box below.');
    if (navigator.clipboard) navigator.clipboard.writeText(out.value).catch(function () {});
  }

  function buildUI() {
    var style = document.createElement('style');
    style.textContent =
      '.dx-ui{position:fixed;top:16px;right:16px;z-index:9999;width:272px;max-height:calc(100vh - 32px);overflow:auto;padding:12px;background:#fff;border:1px solid #d6d6d0;border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,.08);font:12px/1.5 "IBM Plex Mono",ui-monospace,monospace;color:#161616}' +
      '.dx-ui h4{margin:0 0 4px;font-size:12px;font-weight:600}' +
      '.dx-sel{color:#5a48b8;min-height:18px;margin:0 0 8px;word-break:break-word}' +
      '.dx-row{display:grid;grid-template-columns:104px 1fr;align-items:center;gap:6px;margin:4px 0}' +
      '.dx-ui input,.dx-ui select{font:inherit;width:100%;min-width:0;box-sizing:border-box;border:1px solid #d6d6d0;border-radius:4px;padding:2px 6px;background:#fff;color:#161616}' +
      '.dx-ui input[type=color]{height:24px;padding:2px}' +
      '.dx-ui input:disabled,.dx-ui select:disabled{opacity:.4}' +
      '.dx-ui button{font:inherit;background:#161616;color:#fff;border:0;border-radius:4px;padding:4px 8px;margin:8px 4px 0 0;cursor:pointer}' +
      '.dx-ui button.alt{background:#fff;color:#161616;border:1px solid #d6d6d0}' +
      '.dx-status{color:#77776f;min-height:18px;margin-top:4px}' +
      '.dx-ui textarea{width:100%;margin-top:6px;font:11px/1.4 "IBM Plex Mono",ui-monospace,monospace}' +
      '.dx-box{position:fixed;z-index:9998;display:none;border:1px solid #5a48b8;box-sizing:border-box;pointer-events:none}' +
      '.dx-box.hover{border:1px dashed rgba(90,72,184,.6)}' +
      '.dx-m{position:absolute;left:0;right:0;background:rgba(90,72,184,.12);pointer-events:none}' +
      '.dx-h{position:absolute;background:#5a48b8;border-radius:3px;pointer-events:auto}' +
      '.dx-h.t,.dx-h.b{left:50%;width:28px;height:6px;margin-left:-14px;cursor:ns-resize}' +
      '.dx-h.t{top:-4px}' +
      '.dx-h.b{bottom:-4px}' +
      '.dx-h.r{top:50%;right:-4px;width:6px;height:28px;margin-top:-14px;cursor:ew-resize}' +
      '.dx-tag{position:fixed;z-index:9998;display:none;background:#5a48b8;color:#fff;font:11px/1 "IBM Plex Mono",ui-monospace,monospace;padding:4px 6px;border-radius:3px;white-space:nowrap;pointer-events:none}';
    document.head.appendChild(style);

    var rows = PROPS.map(function (p) {
      var input;
      if (p.type === 'sel') {
        input = '<select data-k="' + p.k + '">' + p.opts.map(function (o) { return '<option>' + o + '</option>'; }).join('') + '</select>';
      } else if (p.type === 'color') {
        input = '<input type="color" data-k="' + p.k + '">';
      } else {
        input = '<input type="number" step="1" data-k="' + p.k + '">';
      }
      return '<label class="dx-row"><span>' + p.label + '</span>' + input + '</label>';
    }).join('');

    root = document.createElement('aside');
    root.className = 'dx-root';
    root.setAttribute('data-dx', '');
    root.innerHTML =
      '<div class="dx-box" data-dx>' +
        '<span class="dx-m t" data-dx></span><span class="dx-m b" data-dx></span>' +
        '<span class="dx-h t" data-dx data-h="t"></span><span class="dx-h b" data-dx data-h="b"></span><span class="dx-h r" data-dx data-h="r"></span>' +
      '</div>' +
      '<div class="dx-box hover" data-dx></div>' +
      '<div class="dx-tag" data-dx></div>' +
      '<div class="dx-ui" data-dx>' +
        '<h4>Design</h4>' +
        '<div class="dx-sel"></div>' +
        rows +
        '<div><button type="button" id="dx-reset-el">Reset element</button>' +
        '<button type="button" class="alt" id="dx-export">Export</button>' +
        '<button type="button" class="alt" id="dx-reset-all">Reset all</button></div>' +
        '<div class="dx-status"></div>' +
        '<textarea id="dx-out" rows="8" hidden></textarea>' +
      '</div>';
    document.body.appendChild(root);

    box = root.querySelector('.dx-box');
    hoverBox = root.querySelector('.dx-box.hover');
    tag = root.querySelector('.dx-tag');
    panel = root.querySelector('.dx-ui');
    selLine = panel.querySelector('.dx-sel');
    status = panel.querySelector('.dx-status');
    out = panel.querySelector('#dx-out');

    panel.addEventListener('input', onField);
    panel.addEventListener('change', onField);
    panel.querySelector('#dx-export').addEventListener('click', exportAll);
    panel.querySelector('#dx-reset-el').addEventListener('click', function () { if (sel) resetEl(sel); });
    panel.querySelector('#dx-reset-all').addEventListener('click', function () {
      if (confirm('Remove every design edit made in this browser?')) {
        localStorage.removeItem(STORE);
        location.reload();
      }
    });
  }

  document.addEventListener('pointermove', function (e) {
    if (!on || drag) return;
    var t = pick(e.target);
    if (t !== hov) { hov = t; schedule(); }
  }, true);

  document.addEventListener('pointerdown', function (e) {
    if (!on || !sel || e.button !== 0) return;
    var h = e.target.closest && e.target.closest('.dx-h');
    if (h) startDrag(e, h);
  }, true);

  document.addEventListener('click', function (e) {
    if (!on) return;
    var t = pick(e.target);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    sel = t;
    hov = null;
    say('');
    schedule();
  }, true);

  document.addEventListener('keydown', function (e) {
    if (!on) return;
    var a = document.activeElement;
    if (a && a.closest && a.closest('.dx-ui')) {
      if (e.key === 'Escape') a.blur();
      return;
    }
    if (!sel) return;
    if (e.key === 'Escape') {
      sel = null;
      say('');
      schedule();
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      var step = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1);
      var css = e.altKey ? 'margin-bottom' : 'margin-top';
      var cur = parseFloat(getComputedStyle(sel).getPropertyValue(css)) || 0;
      setStyle(sel, css, Math.max(0, cur + step) + 'px');
      say('Saved.');
      schedule();
    }
  });

  function init() {
    applyStored();
    if (!on) return;
    buildUI();
    document.body.classList.add('dx-on');
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
