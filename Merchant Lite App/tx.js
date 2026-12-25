/* Phase 2 (Business App user manual): shared pieces for the transaction
   flows, the Transact / Account tabs, operators, PIN and the sign-in flow.
   One form page, one confirm sheet, the Operator PIN, one result page. */
window.TX = (function () {
  var KEY = 'tx_state_v1';
  var OWNER = { name: 'Abebe Tadesse', msisdn: '0701457843' };
  var BIZ = { name: 'London Cafe', short: '344100', number: '234781' };

  function seed() {
    return {
      balance: 24605, signedIn: true, txs: [],
      operators: [
        { id: 'O1', name: 'Abebe Tadesse', msisdn: '0701457843', yob: '1982', role: 'owner', lang: 'English', added: '2026-08-02' },
        { id: 'O2', name: 'Meron Assefa', msisdn: '0799145783', yob: '1995', role: 'assistant', lang: 'Amharic', added: '2026-10-14' },
        { id: 'O3', name: 'Yonas Bekele', msisdn: '0712839940', yob: '1990', role: 'cashier', lang: 'English', added: '2026-11-20' }
      ],
      log: []
    };
  }
  function load() { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s) return s; } catch (e) {} return seed(); }
  var state = load();
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  var ROLES = {
    owner: ['Business Owner', 'Everything, including operators and withdrawals'],
    manager: ['Store Manager', 'All transactions and reports'],
    assistant: ['Merchant Assistant', 'Sell, deposit and receive payments'],
    cashier: ['Cashier', 'Receive payments and sell airtime only'],
    viewer: ['Viewer', 'Balances and statements only']
  };
  var LANGS = ['English', 'Amharic', 'Afaan Oromoo', 'Tigrinya', 'Somali'];

  /* Example fees (no fee table yet): 10,000 ETB withdrawal = 56 ETB, as in the manual. */
  function tierFee(a) {
    var T = [[100, 2], [500, 6], [1000, 10], [2500, 18], [5000, 32], [10000, 56], [20000, 90], [50000, 140], [Infinity, 200]];
    for (var i = 0; i < T.length; i++) if (a <= T[i][0]) return T[i][1];
  }

  var NAMES = ['Selam Haile', 'Tigist Worku', 'Biruk Tadesse', 'Liya Mekonnen', 'Kalkidan Abebe', 'Natnael Getachew', 'Hana Tesfaye', 'Dawit Alemu'];
  function hash(s) { var n = 0; for (var i = 0; i < s.length; i++) n += s.charCodeAt(i) * (i + 7); return n; }
  /* the sample phone contacts; the name lookup gives the same names back */
  var CONTACTS = [{ name: 'Meron Assefa', phone: '0799145783' }, { name: 'Yonas Bekele', phone: '0712839940' }, { name: 'Tigist Worku', phone: '0913284567' }];
  function personName(m) { var c = CONTACTS.filter(function (x) { return x.phone === m; })[0]; if (c) return c.name; return m === '0700000000' ? null : NAMES[hash(m) % NAMES.length]; }
  var AGENTS = ['Bole Atlas Agent Shop', 'Piassa Mobile Point', 'Megenagna Agent', 'Kazanchis Express'];
  var BANKS = ['Commercial Bank of Ethiopia', 'Awash Bank', 'Bank of Abyssinia', 'Dashen Bank', 'Hibret Bank', 'Cooperative Bank of Oromia', 'Wegagen Bank', 'Zemen Bank', 'Nib International Bank', 'Amhara Bank', 'Oromia International Bank'];
  var PACKAGES = [
    { id: 'd1', group: 'Data', name: 'Daily 1 GB', note: '24 hours', price: 25 },
    { id: 'w3', group: 'Data', name: 'Weekly 3 GB', note: '7 days', price: 99 },
    { id: 'm10', group: 'Data', name: 'Monthly 10 GB', note: '30 days', price: 299 },
    { id: 'v100', group: 'Voice', name: '100 Minutes', note: '7 days', price: 50 },
    { id: 'v500', group: 'Voice', name: '500 Minutes', note: '30 days', price: 199 },
    { id: 'c1', group: 'Combo', name: '2 GB + 100 Min', note: '7 days', price: 120 }
  ];
  var DSTV = [{ id: 'pad', name: 'DStv Padi', price: 350 }, { id: 'fam', name: 'DStv Family', price: 650 }, { id: 'com', name: 'DStv Compact', price: 1200 }, { id: 'prem', name: 'DStv Premium', price: 2950 }];

  function fmtMsisdn(m) { return String(m).replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'); }
  function initials(n) { return n.split(' ').map(function (p) { return p[0]; }).join('').slice(0, 2).toUpperCase(); }
  function ref() { var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = 'T'; for (var i = 0; i < 9; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }
  var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function stamp(d) { d = d ? new Date(d) : new Date(); var h = d.getHours(); return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear() + ', ' + (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function dateLabel(d) { d = new Date(d); return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear(); }

  /* ---------- Transaction types (one config each) ---------- */
  var TYPES = {
    airtime: { title: 'Sell Airtime', blurb: 'Top up any Safaricom number', verb: 'Sell', icon: 'phone', min: 5, max: 1000, presets: [10, 25, 50, 100, 200, 500],
      fields: ['phone', 'amount'], phoneLabel: 'Customer number', fee: function () { return 0; }, done: 'Airtime sold' },
    package: { title: 'Sell Package', blurb: 'Data, voice and combo bundles', verb: 'Sell', icon: 'box', fields: ['package', 'phone'], phoneLabel: 'Customer number', fee: function () { return 0; }, done: 'Package sold' },
    deposit: { title: 'Pay to mobile number', blurb: 'Load cash into a customer wallet', verb: 'Deposit', icon: 'down', min: 10, max: 50000, presets: [100, 500, 1000, 5000],
      fields: ['phone', 'amount'], phoneLabel: 'Customer number', fee: function () { return 0; }, done: 'Deposit successful' },
    owner: { title: 'Withdraw to Owner', blurb: 'Move money to the business owner', verb: 'Withdraw', icon: 'up', min: 50, max: 100000, fields: ['owner', 'amount'], fee: tierFee, done: 'Withdrawal successful' },
    agent: { title: 'Withdraw from Agent', blurb: 'Cash out at an M-PESA agent', verb: 'Withdraw', icon: 'store', min: 50, max: 50000, fields: ['agent', 'amount'], fee: tierFee, done: 'Withdrawal successful' },
    bank: { title: 'Send to Bank', blurb: 'Send money to any bank account', verb: 'Send', icon: 'bank', min: 100, max: 300000, fields: ['bank', 'account', 'amount'], fee: function (a) { return Math.max(10, Math.round(a * 0.005 * 100) / 100); }, done: 'Sent to bank' },
    dstv: { title: 'Pay DStv', blurb: 'Renew or change a DStv package', verb: 'Pay', icon: 'tv', min: 100, max: 10000, fields: ['card', 'amount'], fee: function () { return 0; }, done: 'Payment successful' }
  };

  function addTx(t) { state.txs.unshift(t); state.balance = Math.round((state.balance - t.amount - t.fee) * 100) / 100; save(); }

  /* ---------- Bottom navigation for the tab pages ---------- */
  var NAV = [
    ['home', 'index.html', 'HOME', '<svg viewBox="0 0 24 24"><path d="M2.2 15.4c3.6.3 6.4-.9 8.4-2.6 2.3-2 3.6-4.6 4.4-6.8.3-.9 1.6-.8 1.8.2.2 1 .3 2 .3 3.1 3.1-.6 5.1-2.2 5.1-2.2s.3 5.6-3.6 8.9c-2.7 2.3-6.3 3-9.7 2.6-2.9-.4-5.2-1.5-6.7-3.2z" class="fill"/></svg>'],
    ['org', '#', 'ORGANIZATION', '<svg viewBox="0 0 24 24"><path d="M3 20h18"/><path d="M5 20V8.5L12 4l7 4.5V20"/><path d="M9.5 20v-4.5h5V20"/></svg>'],
    ['mini', '#', 'MINIAPPS', '<svg viewBox="0 0 24 24"><path d="M6.5 4 9.6 9.4H3.4L6.5 4z"/><rect x="13.6" y="4.2" width="6.4" height="5.2" rx="1"/><circle cx="6.7" cy="17" r="3.1"/><rect x="13.6" y="13.9" width="6.4" height="6.2" rx="1"/></svg>'],
    ['transact', 'tr-menu.html', 'TRANSACT', '<svg viewBox="0 0 24 24"><path d="M4 8.5h14l-3-3"/><path d="M20 15.5H6l3 3"/></svg>'],
    ['account', 'ac-menu.html', 'ACCOUNT', '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c0-3.4 3.2-5.7 7.2-5.7s7.2 2.3 7.2 5.7"/></svg>']
  ];
  function nav(active) {
    var el = document.createElement('nav');
    el.className = 'tab-nav';
    el.innerHTML = NAV.map(function (n) {
      return '<a class="tab-item' + (n[0] === active ? ' on' : '') + '" href="' + n[1] + '"' + (n[1] === '#' ? ' onclick="CM.toast(\'Not part of this prototype.\');return false;"' : '') + '>' + n[3] + '<span>' + n[2] + '</span></a>';
    }).join('');
    document.body.appendChild(el);
  }

  /* ---------- Left-side flow links (desktop only) ---------- */
  var FLOWS = [
    ['Sign in', [['on-welcome.html', 'Welcome'], ['on-info.html', 'Get started'], ['on-info.html?demo=exists', 'Get started: has account'], ['on-info.html?mode=signin', 'Sign in (active / pending)'], ['on-pin.html', 'Multi-operator PIN']]],
    ['Transact', [['tx.html?type=airtime', 'Sell Airtime'], ['tx.html?type=package', 'Sell Package'], ['tx.html?type=deposit', 'Pay to mobile number'],
      ['tx.html?type=owner', 'Withdraw to Owner'], ['tx.html?type=agent', 'Withdraw from Agent'], ['tx.html?type=bank', 'Send to Bank'],
      ['dstv.html', 'Pay DStv'], ['df-form.html', 'Distribute Float']]],
    ['Rewards', [['index.html?gift=reset', 'Home: start of the day'], ['index.html?sim=payment', 'Home: a customer pays'], ['tx.html?type=airtime', 'Sell airtime: reward pop-up'], ['rewards.html', 'Rewards page'], ['rewards.html?demo=1', 'Rewards: sample data'], ['index.html?use=basket', 'Use the gift box'], ['index.html?use=wheel', 'Use the wheel'], ['index.html?use=genna', 'Use the Genna game']]],
    ['Mekoya', [['mk-not-eligible.html', 'Not eligible']]],
    ['Account', [['op-list.html', 'Operators'], ['pin.html?mode=change', 'Change PIN'], ['pin.html?mode=forgot', 'Forgot PIN'], ['pin.html?mode=unlock', 'Unlock PIN']]]
  ];
  function flowPanel() {
    if (document.getElementById('txFlows') || /\/(cr|co)-[^/]*$/.test(location.pathname)) return;   /* credit and CICO pages have their own panels */
    var here = location.pathname.split('/').pop() + location.search;
    var el = document.createElement('aside');
    el.id = 'txFlows';
    el.innerHTML = '<div class="tf-title">Phase 2 flows</div>' + FLOWS.map(function (g) {
      return '<div class="tf-group">' + g[0] + '</div>' + g[1].map(function (f) {
        return '<a class="tf-link' + (here === f[0] ? ' on' : '') + '" href="' + f[0] + '">' + f[1] + '</a>';
      }).join('');
    }).join('') + '<button class="tf-reset" type="button">Reset demo data</button>';
    document.documentElement.appendChild(el);
    el.querySelector('.tf-reset').onclick = function () { sessionStorage.removeItem(KEY); localStorage.removeItem('gift_state_v2'); location.reload(); };
    var mekoyaDenied = el.querySelector('a[href="mk-not-eligible.html"]');
    if (mekoyaDenied) mekoyaDenied.onclick = function () {
      var mekoya = {};
      try { mekoya = JSON.parse(sessionStorage.getItem('mekoya_state_v1') || '{}') || {}; } catch (e) {}
      mekoya.eligible = false;
      try { sessionStorage.setItem('mekoya_state_v1', JSON.stringify(mekoya)); } catch (e) {}
    };
    var css = document.createElement('style');
    css.textContent = '#txFlows{position:fixed;left:28px;top:50%;transform:translateY(-50%);z-index:1000;width:220px;max-height:92vh;overflow:auto;padding:14px;border-radius:18px;background:rgba(255,255,255,.96);box-shadow:0 18px 40px rgba(0,0,0,.25);font-family:Switzer,Inter,sans-serif}' +
      '#txFlows .tf-title{font-size:11px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:#6b7280}' +
      '#txFlows .tf-group{font-size:10.5px;font-weight:800;color:#1b7341;text-transform:uppercase;letter-spacing:.4px;margin:12px 0 4px}' +
      '#txFlows .tf-link{display:block;padding:7px 10px;border-radius:10px;font-size:12.5px;font-weight:600;color:#16181d;text-decoration:none}' +
      '#txFlows .tf-link:hover{background:#f3f4f6}#txFlows .tf-link.on{background:#e8f7ee;color:#1b7341}' +
      '#txFlows .tf-reset{margin-top:12px;width:100%;padding:8px;border:1px solid #e5e7eb;border-radius:10px;background:#fff;font-size:11.5px;font-weight:700;color:#6b7280;cursor:pointer}' +
      '@media (max-width:900px){#txFlows{display:none}}';
    document.head.appendChild(css);
    var cur = el.querySelector('.tf-link.on');
    if (cur) el.scrollTop = cur.offsetTop - el.clientHeight / 2;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', flowPanel); else flowPanel();
  /* PIN / OTP boxes need a blank placeholder so CSS can tell empty from filled. */
  function pinPlaceholders() { document.querySelectorAll('.pin-boxes input:not([placeholder])').forEach(function (x) { x.placeholder = ' '; }); }
  new MutationObserver(pinPlaceholders).observe(document.documentElement, { childList: true, subtree: true });

  /* ---------- Full-page Confirm and Success (same as the credit pages) ---------- */
  var X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  function layer() {
    var el = document.getElementById('txPage');
    if (!el) { el = document.createElement('div'); el.id = 'txPage'; el.className = 'tx-page'; document.body.appendChild(el); }
    return el;
  }
  function items(rows) {
    return rows.map(function (r) {
      return '<div class="sum-item"><div class="grow"><div class="k">' + r[0] + '</div><div class="v">' + r[1] + '</div></div>' +
        (r[2] === 'copy' ? '<button class="copy-btn" data-copy="' + r[1] + '" aria-label="Copy ' + r[0] + '">' + CM.ICON.copy + '</button>' : '') + '</div>';
    }).join('');
  }
  /* opts: title, av (html), name, rows [[k, v]], button, onConfirm */
  function confirmPage(o) {
    var el = layer();
    el.className = 'tx-page' + (o.theme ? ' ' + o.theme : '');
    el.innerHTML = '<div class="phone-scroll"><div class="header"><button class="icon-btn" aria-label="Back" data-back>' + CM.ICON.back + '</button><span></span><div class="header-title">CONFIRM</div></div>' +
      '<div class="page"><div class="watermark"></div><div class="sum-card">' + (o.av ? '<div class="sum-av' + (/bank-av/.test(String(o.av)) ? ' bank' : '') + '">' + o.av + '</div>' : '') + '<div class="sum-name">' + o.name + '</div>' + items(o.rows) + '</div></div></div>' +
      '<div class="footer"><button class="btn btn-primary" data-ok>' + (o.button || 'Confirm') + '</button></div>';
    el.classList.add('show');
    el.querySelector('[data-back]').onclick = function () { el.classList.remove('show'); };
    el.querySelector('[data-ok]').onclick = o.onConfirm;
  }
  /* opts: title, done (heading), rows, ref, onDone, again (label), onAgain, receipt */
  function successPage(o) {
    var el = layer();
    var I = CM.ICON;
    el.className = 'tx-page' + (o.theme ? ' ' + o.theme : '');
    el.innerHTML = '<div class="phone-scroll"><div class="header"><button class="icon-btn" aria-label="Close" data-close>' + X.replace('<svg', '<svg style="width:22px;height:22px;stroke:#1a1a1a;fill:none;stroke-width:2;stroke-linecap:round"') + '</button><span></span><div class="header-title">' + (o.title || 'SUCCESSFUL') + '</div></div>' +
      '<div class="page"><div class="watermark"></div><div class="sum-card"><div class="result-ico">' + CM.ICON.check + '</div><div class="result-title">' + o.done + '</div>' +
      items(o.rows) + '<div class="qr-fold"><button type="button" class="qr-head" data-qrtoggle aria-expanded="false">Click to view QR code<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>' +
      '<div class="qr-body"><button type="button" class="qr-box" data-qr aria-label="Enlarge receipt QR code"><img src="assets/receipt/qr-standard.svg" alt="Receipt QR code"></button></div></div></div></div></div>' +
      '<div class="footer"><button class="btn btn-primary" data-done>Done</button>' +
      '<div class="act-links"><div class="act-links-row"><button data-rc>' + I.download + 'Receipt</button><button data-share>' + I.share + 'Share</button></div><button class="act-links-other" data-again>' + (o.again || 'Do another') + '</button></div></div>' +
      '<div class="tx-qr" data-qrbox><div class="tx-qr-card"><div class="sheet-title">Receipt QR code</div><img src="assets/receipt/qr-standard.svg" alt="Receipt QR code"><p>Transaction ID <b>' + o.ref + '</b></p><button class="btn btn-ghost" data-qrclose>Close</button></div></div>';
    el.classList.add('show');
    el.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { CM.copy(b.dataset.copy, 'Transaction ID'); }; });
    el.querySelector('[data-close]').onclick = el.querySelector('[data-done]').onclick = o.onDone;
    el.querySelector('[data-again]').onclick = o.onAgain;
    el.querySelector('[data-rc]').onclick = function () { CM.toast('Receipt saved to Downloads.'); };
    el.querySelector('[data-share]').onclick = function () { CM.toast('Share sheet opens on the phone.'); };
    var qb = el.querySelector('[data-qrbox]');
    el.querySelector('[data-qr]').onclick = function () { qb.classList.add('on'); };
    /* QR folded away until asked for. */
    el.querySelector('[data-qrtoggle]').onclick = function () { var f = this.parentElement, open = f.classList.toggle('open'); this.setAttribute('aria-expanded', open); };
    /* the reward pop-up for this sale (gift.js) */
    if (window.GIFT && o.gift !== false) GIFT.sold(o.ref, o.done, el.querySelector('.sum-card'));
    el.querySelector('[data-qrclose]').onclick = qb.onclick = function (e) { if (e.target === qb || e.target.hasAttribute('data-qrclose')) qb.classList.remove('on'); };
  }

  return {
    state: state, save: save, OWNER: OWNER, BIZ: BIZ, ROLES: ROLES, LANGS: LANGS, TYPES: TYPES, BANKS: BANKS, PACKAGES: PACKAGES, DSTV: DSTV, AGENTS: AGENTS,
    CONTACTS: CONTACTS, personName: personName, agentName: function (n) { return n === '000000' ? null : AGENTS[hash(n) % AGENTS.length]; },
    accountName: function (n) { return NAMES[hash(n) % NAMES.length].toUpperCase(); },
    cardHolder: function (n) { return n === '0000000000' ? null : NAMES[hash(n) % NAMES.length]; },
    fmtMsisdn: fmtMsisdn, initials: initials, confirmPage: confirmPage, successPage: successPage, ref: ref, stamp: stamp, dateLabel: dateLabel, addTx: addTx, nav: nav,
    reset: function () { sessionStorage.removeItem(KEY); }
  };
})();
