/*
 * EEZ case study: design critique overlay.
 * Open the page with ?critique added to the address. Ten numbered pins sit on the
 * page. Click a pin to read the remark. Click the toggle at bottom left to hide
 * or show all pins. Escape closes an open remark.
 * Nothing here changes the page itself. Without ?critique this file does nothing.
 */
(function () {
  'use strict';
  if (!new URLSearchParams(location.search).has('critique')) return;

  var REMARKS = [
    {
      sel: '.hero h1',
      who: 'Principal designer, product',
      title: 'The headline is the wrong size for the hero',
      body: 'It is set at 24px, the size of a card title, above a 985px photo. The first thing a reader sees asks for trust before it has earned attention. The page has no entry point.',
      fix: 'Set the headline at 48 to 56px Inter SemiBold with tight leading, three lines at most. Keep 24px for card titles only.'
    },
    {
      sel: '#context .ctx-stats',
      who: 'Research lead',
      title: 'The statistics have no context',
      body: '85% of what, over what period, and from which source? 2.6M+, 85% and $90B carry equal weight. Numbers without a denominator read as decoration. The sources sit in a separate footnote.',
      fix: 'Give each number a one-line denominator with its source, for example “of cyber-enabled fraud losses, social engineering (FTC, 2025)”. Cut $90B, or give it the year it is projected for.'
    },
    {
      sel: '[data-carousel]',
      who: 'Interaction designer',
      title: 'Four research slides with no sign they exist',
      body: 'The arrows are bare 28px glyphs over photos, with no container, no dots and no count. The captions are 12px over bright images and fail contrast. Most readers will never reach slides two to four.',
      fix: 'Add a counter (1 / 4) and dots. Put captions on a solid bar at 80% opacity with at least 4.5:1 contrast. Give the arrows a 42px circular background so they read as controls.'
    },
    {
      sel: '.feat-row',
      who: 'Accessibility lead',
      title: 'Half of each feature is hidden behind a hover',
      body: 'The description is invisible until a pointer hovers or a keyboard user focuses the card. Touch users only see it by tapping, and nothing on the card says so. The boxes read as labels, not as products.',
      fix: 'Show each description by default in FT 4 under its title. Keep hover as emphasis only, so nothing essential depends on a pointer.'
    },
    {
      sel: '.sd-bank',
      who: 'Staff designer, editorial',
      title: 'The page contradicts itself about the bank',
      body: 'The Gap chart says the bank’s view begins at "Payment sent". This chart says it begins at "Detection". A careful reader will catch it, and the argument depends on that moment being clear.',
      fix: 'Choose one moment and use it in both charts. I recommend “Payment sent”, the point the Gap chart already uses. Move the Service Design bank bracket to start there, and make both captions say the same thing.'
    },
    {
      sel: '#ia .ia-stack',
      who: 'Product lead',
      title: 'Recognise, Respond, Recover is a list, not a product',
      body: 'Three identical cards with a label, a title and a sentence. No screen, no flow and no moment of use. The section meant to prove the product is the least visual part of the page.',
      fix: 'Replace the three cards with a strip of three product screens (Leakability Score, AI Fraud Detector, SOS Mode), one under each of Recognise, Respond and Recover, with one line on the moment of use.'
    },
    {
      sel: '#final',
      who: 'Brand lead',
      title: 'An unsourced statistic sits in the brand section',
      body: '"1 in 3 Gen Zers have been scammed online" has no source on the page, while section 08 says every statistic was rechecked. Cite it or cut it. This is the fastest way to lose a sceptical reader.',
      fix: 'Add the source under the line (FBI IC3 or FTC, with the year), or cut it. If it cannot be sourced quickly, cut it, and drop the “lead with the number” advice that depends on it.'
    },
    {
      sel: '#impact',
      who: 'Senior design reviewer',
      title: 'The outcome has no number',
      body: '"A working product and a real route to a partner" is a feeling, not a result. No users, no pilot figure, no fraud reduction, no retention. Anyone who buys products for a living will discount the case study here.',
      fix: 'Add one measured result from the jury, a pilot or a usability test, such as tasks completed or preference. If none exists yet, say so plainly and name the pilot you would run next, with a success measure.'
    },
    {
      sel: '.side',
      who: 'Interface reviewer',
      title: 'The section nav is invisible when you need it',
      body: 'The labels are 9px and fade to nothing until you scroll or hover. Navigation that appears only in motion is decoration. Keep the labels at rest, at a readable size, or remove the rail.',
      fix: 'Show the label for the active section only, at 12px FT 4 and full opacity, and keep the other sections as dots. Remove the 9px fade.'
    },
    {
      sel: '#turning',
      who: 'Systems designer',
      title: 'Nine identical gaps flatten the story',
      body: 'Every section is separated by the same 75px. Nothing is grouped, so the page reads as nine documents rather than one argument. Use spacing to show the phases: context, research, problem, solution, outcome.',
      fix: 'Keep the 75px gap between sections as set. Add a small phase label above each group (Context, Research, Solution, Outcome) in Lab Label style, so the grouping comes from the labels rather than the spacing.'
    }
  ];

  var pins = [];
  var open = null;
  var root, toggle, visible = true;

  function build() {
    var style = document.createElement('style');
    style.textContent =
      '.cr-root{font:13px/1.45 Inter,system-ui,sans-serif;color:#161616}' +
      '.cr-pin{position:absolute;z-index:9990;width:24px;height:24px;border-radius:50%;background:#161616;color:#fff;font:600 11px/24px Inter,system-ui,sans-serif;text-align:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.2)}' +
      '.cr-pin:hover{background:#5a48b8}' +
      '.cr-note{position:absolute;z-index:9991;width:300px;padding:14px 16px;background:#fff;border:1px solid #d6d6d0;border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.12)}' +
      '.cr-note .cr-who{font:500 10px/1.4 "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:#77776f;margin-bottom:6px}' +
      '.cr-note h4{margin:0 0 6px;font-size:15px;font-weight:600;line-height:1.3}' +
      '.cr-note p{margin:0;font-weight:300;font-size:13px;line-height:1.5}.cr-fix{margin-top:10px!important;padding-top:10px;border-top:1px solid #ebe7f8}.cr-fix strong{font-weight:500;color:#5a48b8}' +
      '.cr-toggle{position:fixed;left:16px;bottom:16px;z-index:9992;font:500 12px/1 "IBM Plex Mono",ui-monospace,monospace;background:#161616;color:#fff;border:0;border-radius:4px;padding:8px 10px;cursor:pointer}' +
      '.cr-outline{outline:1px dashed #5a48b8;outline-offset:4px}';
    document.head.appendChild(style);

    root = document.createElement('aside');
    root.className = 'cr-root';
    root.setAttribute('data-cr', '');
    document.body.appendChild(root);

    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'cr-toggle';
    toggle.setAttribute('data-cr', '');
    toggle.addEventListener('click', function () {
      visible = !visible;
      toggle.textContent = 'Critique: ' + (visible ? 'on' : 'off');
      closeNote();
      pins.forEach(function (p) { p.pin.style.display = visible ? 'block' : 'none'; });
    });
    toggle.textContent = 'Critique: on';
    document.body.appendChild(toggle);
  }

  function closeNote() {
    if (open) {
      open.note.remove();
      open.target.classList.remove('cr-outline');
      open = null;
    }
  }

  function openNote(p) {
    if (open && open.index === p.index) { closeNote(); return; }
    closeNote();
    var note = document.createElement('div');
    note.className = 'cr-note';
    note.setAttribute('data-cr', '');
    note.innerHTML =
      '<div class="cr-who">' + p.r.who + '</div>' +
      '<h4>' + p.r.title + '</h4>' +
      '<p>' + p.r.body + '</p>' +
      '<p class="cr-fix"><strong>Change:</strong> ' + p.r.fix + '</p>';
    root.appendChild(note);
    var x = parseFloat(p.pin.style.left) + 34;
    var y = parseFloat(p.pin.style.top);
    note.style.position = p.fixed ? 'fixed' : 'absolute';
    note.style.left = Math.min(x, document.documentElement.clientWidth - 320) + 'px';
    note.style.top = y + 'px';
    p.target.classList.add('cr-outline');
    open = { index: p.index, note: note, target: p.target };
  }

  // Sticky or fixed targets (the side nav) get a fixed pin that follows the viewport.
  function place() {
    pins.forEach(function (p) {
      var r = p.target.getBoundingClientRect();
      var pos = getComputedStyle(p.target).position;
      var fixed = pos === 'sticky' || pos === 'fixed';
      p.pin.style.position = fixed ? 'fixed' : 'absolute';
      p.fixed = fixed;
      var x = Math.max(8, r.left + (fixed ? 0 : window.scrollX) - 34);
      var y = fixed ? Math.min(Math.max(r.top, 8), window.innerHeight - 32) : r.top + window.scrollY;
      p.pin.style.left = x + 'px';
      p.pin.style.top = y + 'px';
    });
    if (open) {
      var p = pins[open.index];
      open.note.style.position = p.fixed ? 'fixed' : 'absolute';
      open.note.style.top = parseFloat(p.pin.style.top) + 'px';
    }
  }

  function init() {
    build();
    REMARKS.forEach(function (r, i) {
      var target = document.querySelector(r.sel);
      if (!target) return;
      var pin = document.createElement('div');
      pin.className = 'cr-pin';
      pin.setAttribute('data-cr', '');
      pin.textContent = String(i + 1);
      pin.title = r.title;
      var p = { index: i, r: r, target: target, pin: pin };
      pin.addEventListener('click', function (e) { e.stopPropagation(); openNote(p); });
      pin.addEventListener('mouseenter', function () { target.classList.add('cr-outline'); });
      pin.addEventListener('mouseleave', function () { if (!open || open.index !== i) target.classList.remove('cr-outline'); });
      root.appendChild(pin);
      pins.push(p);
    });
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNote(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
