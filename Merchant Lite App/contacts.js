/* ==========================================================================
   Choosing a contact: the app has no screen of its own for this. It opens the
   phone's contacts and gets back the one number the merchant picks.

     PhoneContacts.pick(function (phone, name) { ... })   phone: '0712345678'

   On a phone whose browser can open the contacts (Chrome on Android, on a
   secure page) the real contacts open. Everywhere else, and in the export,
   a stand-in of the phone's contacts screen opens with TX.CONTACTS.
   ========================================================================== */
window.PhoneContacts = (function () {
  /* +251 912 345 678, 0912-345-678, 912345678 -> 0912345678; else '' */
  function number(raw) {
    var d = String(raw || '').replace(/\D/g, '').replace(/^(00)?251/, '').replace(/^0/, '');
    return /^[79]\d{8}$/.test(d) ? '0' + d : '';
  }
  function real() { return window.self === window.top && window.isSecureContext && 'contacts' in navigator && 'ContactsManager' in window; }

  function pick(done) {
    if (!real()) return standIn(done);
    navigator.contacts.select(['name', 'tel'], { multiple: false }).then(function (list) {
      if (!list.length) return;                       /* closed without choosing */
      var phone = (list[0].tel || []).map(number).filter(Boolean)[0], name = (list[0].name || [])[0] || '';
      if (!phone) { CM.toast('This contact has no Ethiopian mobile number.'); return; }
      /* the demo name lookup answers with the name in the contacts */
      if (name && !TX.CONTACTS.some(function (c) { return c.phone === phone; })) TX.CONTACTS.push({ name: name, phone: phone });
      done(phone, name);
    }, function () { standIn(done); });
  }

  var CSS = '.pc{position:absolute;inset:0;z-index:600;display:flex;flex-direction:column;outline:0;background:#fff;color:#1f1f1f;font-family:Roboto,"Google Sans",system-ui,sans-serif;animation:pcUp .22s ease-out}' +
    '@keyframes pcUp{from{transform:translateY(40px);opacity:0}}@media (prefers-reduced-motion:reduce){.pc{animation:none}}' +
    '.pc *{box-sizing:border-box;font-family:inherit}.pc-top{display:flex;align-items:center;gap:4px;padding:14px 8px 6px}' +
    '.pc-x{width:48px;height:48px;flex:none;padding:0;border:0;border-radius:50%;background:none;display:flex;align-items:center;justify-content:center;cursor:pointer}' +
    '.pc-x svg,.pc-q svg{width:24px;height:24px;fill:none;stroke:#444746;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    '.pc-top h2{margin:0;font-size:22px;font-weight:400}' +
    '.pc-q{display:flex;align-items:center;gap:12px;height:52px;margin:6px 16px 8px;padding:0 16px;border-radius:26px;background:#e9eef6}.pc-q:focus-within{box-shadow:0 0 0 2px #0b57d0}' +
    '.pc-q input{flex:1;min-width:0;height:100%;border:0;outline:0;background:none;font-size:16px;color:#1f1f1f}.pc-q input::placeholder{color:#444746;opacity:1}' +
    '.pc-l{flex:1;overflow-y:auto;padding-bottom:34px;scrollbar-width:none}.pc-l::-webkit-scrollbar{display:none}' +
    '.pc-r{display:flex;align-items:center;gap:16px;width:100%;min-height:68px;padding:8px 16px 8px 8px;border:0;background:none;text-align:left;cursor:pointer;color:inherit}' +
    '.pc-r:hover,.pc-r:active{background:#f1f3f4}.pc-r:focus-visible,.pc-x:focus-visible{outline:2px solid #0b57d0;outline-offset:-2px}' +
    '.pc-g{width:32px;flex:none;text-align:center;font-size:14px;font-weight:500;color:#0b57d0}.pc-a{width:42px;height:42px;flex:none;margin-left:-8px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:19px;color:#fff}' +
    '.pc-n{min-width:0}.pc-n b{display:block;font-size:16px;font-weight:400;line-height:22px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pc-n small{display:block;font-size:14px;line-height:20px;color:#444746}' +
    '.pc-0{padding:40px 24px;text-align:center;font-size:15px;color:#444746}' +
    '.pc-b{position:absolute;left:0;right:0;bottom:0;height:24px;display:flex;align-items:center;justify-content:center;background:#fff}.pc-b i{width:134px;height:5px;border-radius:3px;background:#1a1a1a}';
  var COLOURS = ['#7b1fa2', '#0277bd', '#c2185b', '#00796b', '#e64a19', '#455a64', '#512da8'];

  function standIn(done) {
    if (document.querySelector('.pc')) return;
    if (!document.getElementById('pcCss')) { var st = document.createElement('style'); st.id = 'pcCss'; st.textContent = CSS; document.head.appendChild(st); }
    var list = TX.CONTACTS.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }), was = document.activeElement, el = document.createElement('div');
    el.className = 'pc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Phone contacts');
    el.innerHTML = '<div class="pc-top"><button type="button" class="pc-x" aria-label="Back to M-PESA"><svg viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></button><h2>Choose a contact</h2></div>' +
      '<label class="pc-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input type="text" placeholder="Search contacts" aria-label="Search contacts" autocomplete="off"></label>' +
      '<div class="pc-l"></div><div class="pc-b"><i></i></div>';
    document.body.appendChild(el);
    var box = el.querySelector('.pc-l'), q = el.querySelector('input');
    function paint() {
      var t = q.value.trim().toLowerCase(), n = t.replace(/\D/g, '').replace(/^(251|0)/, ''), last = '';
      box.innerHTML = list.map(function (c, i) {
        if (t && c.name.toLowerCase().indexOf(t) < 0 && !(n && c.phone.indexOf(n) > -1)) return '';
        var g = c.name.charAt(0).toUpperCase(), show = g === last ? '' : g; last = g;
        return '<button type="button" class="pc-r" data-i="' + i + '"><span class="pc-g" aria-hidden="true">' + show + '</span><span class="pc-a" aria-hidden="true" style="background:' + COLOURS[i % COLOURS.length] + '">' + g + '</span>' +
          '<span class="pc-n"><b>' + CM.esc(c.name) + '</b><small>' + TX.fmtMsisdn(c.phone) + '</small></span></button>';
      }).join('') || '<div class="pc-0">No contacts found</div>';
    }
    function close() { document.removeEventListener('keydown', key, true); el.remove(); if (was && was.focus) was.focus({ preventScroll: true }); }
    function key(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    document.addEventListener('keydown', key, true);
    q.oninput = paint; paint();
    el.querySelector('.pc-x').onclick = close;
    box.onclick = function (e) { var r = e.target.closest('.pc-r'); if (r) { var c = list[+r.dataset.i]; close(); done(c.phone, c.name); } };
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }
  return { pick: pick, number: number };
})();
