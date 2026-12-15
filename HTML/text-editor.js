/*
 * EEZ case study: text editor.
 * Open the page with ?edit added to the address. Then:
 *  - Click any text to edit it.
 *  - Enter saves the text (Shift+Enter makes a line break). Escape reverts it.
 *  - On save the text is tidied: spacing collapsed, straight quotes made curly,
 *    pasted formatting removed. The element keeps its class, so its type style
 *    stays as set in the type guide.
 *  - Delete turns on delete mode. Click a paragraph, heading, list, card, image
 *    or table to remove it. Undo delete brings back the last one.
 *  - Edits and removals are kept in this browser and reapplied on every visit.
 *  - Export copies the text edits as JSON. Export deletes copies the removals.
 *    Reset removes all edits and removals.
 * Without ?edit the page shows the saved edits and removals, and no tools.
 */
(function () {
  'use strict';

  var STORE = 'eez-text-edits-v1';
  var DEL_STORE = 'eez-deleted-v1';
  var BLOCK = 'h1,h2,h3,h4,p,li,dt,dd,th,td,figcaption,blockquote,summary,label,button';
  var DEL = 'p,h1,h2,h3,h4,li,ul,ol,table,figure,img,.cap,.card,.shot,.row > div';
  var KEEP = { STRONG: 1, EM: 1, B: 1, I: 1, BR: 1, A: 1 };
  var params = new URLSearchParams(location.search);
  var editing = false;
  var deleting = false;
  var cands = [];
  var ui, status, toggleBtn, delBtn, out;

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }

  function save(map) {
    try { localStorage.setItem(STORE, JSON.stringify(map)); } catch (e) {}
  }

  function loadDel() {
    try { return JSON.parse(localStorage.getItem(DEL_STORE)) || []; } catch (e) { return []; }
  }

  function saveDel(list) {
    try { localStorage.setItem(DEL_STORE, JSON.stringify(list)); } catch (e) {}
  }

  // A path that picks out one element, so an edit can be found again on the next visit.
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

  function smart(s) {
    return s
      .replace(/(^|[\s(\[])"/g, '$1“')
      .replace(/"/g, '”')
      .replace(/(^|[\s(\[])'/g, '$1‘')
      .replace(/'/g, '’');
  }

  // Keeps only simple inline tags, drops any inline styles, collapses spacing.
  function clean(html) {
    var box = document.createElement('div');
    box.innerHTML = html;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 1) {
          if (!KEEP[c.tagName]) {
            walk(c);
            while (c.firstChild) node.insertBefore(c.firstChild, c);
            node.removeChild(c);
          } else {
            Array.prototype.slice.call(c.attributes).forEach(function (a) {
              if (!(c.tagName === 'A' && a.name === 'href')) c.removeAttribute(a.name);
            });
            walk(c);
          }
        } else if (c.nodeType === 3) {
          c.nodeValue = smart(c.nodeValue.replace(/\s+/g, ' '));
        }
      });
    })(box);
    return box.innerHTML.trim();
  }

  // Editable text: the lowest block-level text elements, links and spans outside blocks.
  function scan() {
    var found = [];
    document.querySelectorAll(BLOCK + ',a,span').forEach(function (el) {
      if (el.closest('.te-ui, script, style, noscript')) return;
      if (!el.textContent.trim()) return;
      if (el.tagName === 'A' || el.tagName === 'SPAN') {
        var host = el.parentElement && el.parentElement.closest(BLOCK + ',a');
        if (host) return;
        if (el.tagName === 'SPAN' && el.children.length) return;
      } else if (el.querySelector(BLOCK)) {
        return;
      }
      found.push(el);
    });
    return found;
  }

  function applyStored() {
    var map = load();
    Object.keys(map).forEach(function (key) {
      var el = null;
      try { el = document.querySelector(key); } catch (e) {}
      if (el) el.innerHTML = map[key];
    });
  }

  // Removed elements are hidden rather than taken out of the page, so the
  // paths of every other element stay the same and text edits still match.
  function applyDeleted() {
    loadDel().forEach(function (key) {
      var el = null;
      try { el = document.querySelector(key); } catch (e) {}
      if (el) el.classList.add('te-gone');
    });
  }

  function deleteEl(el) {
    var key = cssPath(el);
    var list = loadDel();
    if (list.indexOf(key) === -1) list.push(key);
    saveDel(list);
    el.classList.add('te-gone');
    if (status) status.textContent = 'Deleted. ' + list.length + ' removal' + (list.length === 1 ? '' : 's') + '. Undo delete brings back the last one.';
  }

  function undoDelete() {
    var list = loadDel();
    var key = list.pop();
    if (key === undefined) {
      if (status) status.textContent = 'Nothing to undo.';
      return;
    }
    saveDel(list);
    var el = null;
    try { el = document.querySelector(key); } catch (e) {}
    if (el) el.classList.remove('te-gone');
    if (status) status.textContent = 'Restored. ' + list.length + ' removal' + (list.length === 1 ? '' : 's') + ' left.';
  }

  function commit(el) {
    var html = clean(el.innerHTML);
    if (html !== el.innerHTML) el.innerHTML = html;
    var before = el._pre;
    if (html === before) return;
    var map = load();
    var key = cssPath(el);
    if (el._orig !== undefined && html === el._orig) delete map[key];
    else map[key] = html;
    save(map);
    var n = Object.keys(map).length;
    var msg = 'Saved. ' + n + ' edit' + (n === 1 ? '' : 's') + '.';
    if (/—/.test(el.textContent)) msg += ' Em dash found: check it.';
    if (status) status.textContent = msg;
  }

  function setEditable(on) {
    if (on) {
      cands = scan();
      cands.forEach(function (el) {
        el.setAttribute('data-te', '');
        el.setAttribute('contenteditable', 'true');
        el.setAttribute('spellcheck', 'true');
      });
    } else {
      document.querySelectorAll('[data-te]').forEach(function (el) {
        el.removeAttribute('data-te');
        el.removeAttribute('contenteditable');
        el.removeAttribute('spellcheck');
      });
      cands = [];
    }
    document.body.classList.toggle('te-on', on);
  }

  function setEditing(on) {
    if (on && deleting) setDeleting(false);
    editing = on;
    setEditable(on);
    if (toggleBtn) toggleBtn.textContent = 'Edit text: ' + (on ? 'on' : 'off');
    if (status) status.textContent = on ? 'Click any text to edit. Enter saves.' : '';
  }

  function setDeleting(on) {
    if (on && editing) setEditing(false);
    deleting = on;
    document.body.classList.toggle('te-del', on);
    if (delBtn) delBtn.textContent = 'Delete: ' + (on ? 'on' : 'off');
    if (status) status.textContent = on ? 'Click a paragraph, heading, list, card, image or table to delete it.' : '';
  }

  function exportEdits() {
    var map = load();
    var n = Object.keys(map).length;
    out.hidden = false;
    out.value = JSON.stringify(map, null, 2);
    out.select();
    status.textContent = n + ' edit' + (n === 1 ? '' : 's') + '. Copy the box below.';
    if (navigator.clipboard) navigator.clipboard.writeText(out.value).catch(function () {});
  }

  function exportDeletes() {
    var list = loadDel();
    out.hidden = false;
    out.value = JSON.stringify(list, null, 2);
    out.select();
    status.textContent = list.length + ' removal' + (list.length === 1 ? '' : 's') + '. Copy the box below.';
    if (navigator.clipboard) navigator.clipboard.writeText(out.value).catch(function () {});
  }

  function buildPanel() {
    var style = document.createElement('style');
    style.textContent =
      '.te-ui{position:fixed;right:16px;bottom:16px;z-index:9999;width:260px;padding:10px;background:#fff;border:1px solid #d6d6d0;border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,.08);font:12px/1.5 "IBM Plex Mono",ui-monospace,monospace;color:#161616}' +
      '.te-ui button{font:inherit;background:#161616;color:#fff;border:0;border-radius:4px;padding:4px 8px;margin:2px 4px 2px 0;cursor:pointer}' +
      '.te-ui button.alt{background:#fff;color:#161616;border:1px solid #d6d6d0}' +
      '.te-ui #te-status{color:#77776f;min-height:18px;margin:6px 0}' +
      '.te-ui textarea{width:100%;margin-top:6px;font:11px/1.4 "IBM Plex Mono",ui-monospace,monospace}' +
      'body.te-on [data-te]{outline:1px dashed rgba(90,72,184,.35);outline-offset:3px;cursor:text}' +
      'body.te-on [data-te]:hover{outline-color:#5a48b8}' +
      'body.te-on [data-te]:focus{outline:1px solid #5a48b8;outline-offset:3px}' +
      'body.te-del :is(p,h1,h2,h3,h4,li,ul,ol,table,figure,img,.cap,.card,.shot,.row>div):hover{outline:1px dashed #b3261e;outline-offset:3px;cursor:pointer}';
    document.head.appendChild(style);

    ui = document.createElement('div');
    ui.className = 'te-ui';
    ui.innerHTML =
      '<button type="button" id="te-toggle">Edit text</button>' +
      '<button type="button" class="alt" id="te-del-toggle">Delete: off</button>' +
      '<div id="te-status"></div>' +
      '<button type="button" class="alt" id="te-undo">Undo delete</button>' +
      '<button type="button" class="alt" id="te-export">Export</button>' +
      '<button type="button" class="alt" id="te-export-del">Export deletes</button>' +
      '<button type="button" class="alt" id="te-reset">Reset</button>' +
      '<textarea id="te-out" rows="8" hidden></textarea>';
    document.body.appendChild(ui);
    status = ui.querySelector('#te-status');
    toggleBtn = ui.querySelector('#te-toggle');
    delBtn = ui.querySelector('#te-del-toggle');
    out = ui.querySelector('#te-out');

    toggleBtn.addEventListener('click', function () { setEditing(!editing); });
    delBtn.addEventListener('click', function () { setDeleting(!deleting); });
    ui.querySelector('#te-undo').addEventListener('click', undoDelete);
    ui.querySelector('#te-export').addEventListener('click', exportEdits);
    ui.querySelector('#te-export-del').addEventListener('click', exportDeletes);
    ui.querySelector('#te-reset').addEventListener('click', function () {
      if (confirm('Remove all text edits and deletions made in this browser?')) {
        localStorage.removeItem(STORE);
        localStorage.removeItem(DEL_STORE);
        location.reload();
      }
    });
  }

  document.addEventListener('focusin', function (e) {
    var el = e.target.closest && e.target.closest('[data-te]');
    if (el) el._pre = el.innerHTML;
  });

  document.addEventListener('focusout', function (e) {
    var el = e.target.closest && e.target.closest('[data-te]');
    if (el && el._pre !== undefined) {
      commit(el);
      el._pre = undefined;
    }
  });

  document.addEventListener('keydown', function (e) {
    var el = e.target.closest && e.target.closest('[data-te]');
    if (!el) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commit(el);
      el._pre = undefined;
      el.blur();
    } else if (e.key === 'Escape') {
      if (el._pre !== undefined) el.innerHTML = el._pre;
      el._pre = undefined;
      el.blur();
    }
  });

  document.addEventListener('paste', function (e) {
    var el = e.target.closest && e.target.closest('[data-te]');
    if (!el) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text.replace(/\s+/g, ' '));
  });

  // While editing, a click on a link places the cursor instead of following the link.
  document.addEventListener('click', function (e) {
    if (editing && e.target.closest && e.target.closest('a')) e.preventDefault();
  }, true);

  // In delete mode a click removes the element under the pointer, and does not follow a link.
  document.addEventListener('click', function (e) {
    if (!deleting || !e.target.closest) return;
    if (e.target.closest('.te-ui')) return;
    var el = e.target.closest(DEL);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    deleteEl(el);
  }, true);

  function addBaseStyle() {
    var s = document.createElement('style');
    s.textContent = '.te-gone{display:none!important}';
    document.head.appendChild(s);
  }

  function init() {
    // Record the file's own text first, so reverting an edit removes it from storage.
    scan().forEach(function (el) { el._orig = el.innerHTML; });
    addBaseStyle();
    applyStored();
    applyDeleted();
    if (params.has('edit')) {
      buildPanel();
      setEditing(true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
