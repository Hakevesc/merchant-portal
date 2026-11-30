/* Merchant Credit & Savings — shared state and helpers for the cr-*.html
   screens (Merchant Credit and Savings URS). Loaded after cm.js, which
   supplies icons, money formatting, sheets, toasts and PDF receipts. */
window.CR = (function () {
  var KEY = 'cr_state_v1';
  var DAY = 864e5;

  var LENDERS = {
    dashen: { bank: 'Dashen Bank', short: 'DB', color: '#1e4fa8' },
    awash: { bank: 'Awash Bank', short: 'AB', color: '#f26b21' },
    cbe: { bank: 'CBE', short: 'CBE', color: '#6b2c91' },
    coop: { bank: 'Cooperative Bank of Oromia', short: 'CO', color: '#00a3e0' }
  };

  /* URS §4: FMCG needs a company first; the others list offers by lender. */
  var PRODUCTS = {
    fmcg: { name: 'SF-FMCG', title: 'Stock on credit', desc: 'Buy stock from your supplier now, pay later', icon: 'box' },
    wc: { name: 'Cash Loan', title: 'Working Capital', desc: 'Cash for daily business needs', icon: 'cash' },
    drive: { name: 'Drive Loan', title: 'Drive Loan', desc: 'Financing for vehicle or delivery needs', icon: 'truck' },
    bnpl: { name: 'BNPL', title: 'Buy Now, Pay Later', desc: 'Buy what you need, pay in a few weeks', icon: 'bag' }
  };

  var COMPANIES = {
    unilever: { name: 'Unilever Ethiopia', short: 'U', color: '#1f36c7', till: '600100' },
    habesha: { name: 'Habesha Breweries', short: 'H', color: '#b8860b', till: '600200' },
    coke: { name: 'Coca-Cola (EABC)', short: 'C', color: '#e41e2b', till: '600300' }
  };

  /* rate = one-off fee on the amount; penalty = per day after the due date. */
  var OFFERS = [
    { id: 'u7', product: 'fmcg', company: 'unilever', lender: 'dashen', min: 500, max: 15000, rate: 0.015, days: 7 },
    { id: 'u14', product: 'fmcg', company: 'unilever', lender: 'awash', min: 500, max: 20000, rate: 0.025, days: 14 },
    { id: 'u30', product: 'fmcg', company: 'unilever', lender: 'cbe', min: 1000, max: 30000, rate: 0.04, days: 30 },
    { id: 'h14', product: 'fmcg', company: 'habesha', lender: 'awash', min: 1000, max: 25000, rate: 0.02, days: 14 },
    { id: 'h30', product: 'fmcg', company: 'habesha', lender: 'dashen', min: 1000, max: 40000, rate: 0.035, days: 30 },
    { id: 'c7', product: 'fmcg', company: 'coke', lender: 'cbe', min: 500, max: 10000, rate: 0.012, days: 7 },
    { id: 'c30', product: 'fmcg', company: 'coke', lender: 'coop', min: 1000, max: 30000, rate: 0.038, days: 30 },
    { id: 'w14', product: 'wc', lender: 'dashen', min: 500, max: 20000, rate: 0.02, days: 14 },
    { id: 'w30', product: 'wc', lender: 'awash', min: 1000, max: 35000, rate: 0.035, days: 30 },
    { id: 'w60', product: 'wc', lender: 'cbe', min: 2000, max: 50000, rate: 0.06, days: 60 },
    { id: 'd30', product: 'drive', lender: 'awash', min: 5000, max: 40000, rate: 0.03, days: 30 },
    { id: 'd60', product: 'drive', lender: 'dashen', min: 5000, max: 50000, rate: 0.055, days: 60 },
    { id: 'b7', product: 'bnpl', lender: 'cbe', min: 200, max: 8000, rate: 0.01, days: 7 },
    { id: 'b14', product: 'bnpl', lender: 'coop', min: 200, max: 12000, rate: 0.02, days: 14 }
  ];
  var PENALTY = 0.005;
  var LIMIT = 50000, SCORE = 712;
  var MERCHANT = { name: 'London Cafe', short: '344100' };

  function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function addDays(n) { return new Date(today().getTime() + n * DAY); }
  var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateLabel(d) { d = new Date(d); return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear(); }
  function stamp() {
    var d = new Date(), h = d.getHours();
    return dateLabel(d) + ', ' + (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM');
  }
  function ref(prefix) {
    var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 8; i++) s += c[Math.floor(Math.random() * c.length)];
    return (prefix || 'CR') + s;
  }

  /* A loan the merchant already has, for the "Active" demo flow. */
  function seedLoans() {
    var o = offer('w30');
    return [{
      id: 'LN-48211', offer: 'w30', product: 'wc', lender: 'awash', amount: 6000, fee: 210, total: 6210,
      days: 30, taken: addDays(-28).toISOString(), due: addDays(2).toISOString(), paid: 1000, rate: o.rate,
      history: [
        { type: 'disburse', amount: 6000, at: dateLabel(addDays(-28)) + ', 10:12 AM', ref: 'CRK7Q2LM9P' },
        { type: 'repay', amount: 1000, at: dateLabel(addDays(-6)) + ', 4:40 PM', ref: 'CRR4D8XN2C' }
      ]
    }];
  }
  var SCENARIOS = {
    first: function () { return { credit: false, savings: false, scored: false, wallet: 24605, loans: [], last: null }; },
    active: function () { return { credit: true, savings: false, scored: true, wallet: 24605, loans: seedLoans(), last: null }; }
  };

  function load() { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s) return s; } catch (e) {} return SCENARIOS.first(); }
  var state = load();
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  function offer(id) { return OFFERS.filter(function (o) { return o.id === id; })[0] || null; }
  function offersFor(product, company) {
    return OFFERS.filter(function (o) { return o.product === product && (!company || o.company === company); });
  }
  function lender(id) { return LENDERS[id]; }
  function balanceOf(l) { return Math.max(0, Math.round((l.total - l.paid) * 100) / 100); }
  function activeLoans() { return state.loans.filter(function (l) { return balanceOf(l) > 0.004; }); }
  function outstanding() { return activeLoans().reduce(function (s, l) { return s + balanceOf(l); }, 0); }
  /* URS FR 04: available = approved limit less outstanding exposure (principal). */
  function exposure() { return activeLoans().reduce(function (s, l) { return s + Math.min(l.amount, balanceOf(l)); }, 0); }
  function available() { return Math.max(0, LIMIT - exposure()); }
  function loan(id) { return state.loans.filter(function (l) { return l.id === id; })[0] || null; }

  function quote(o, amount) {
    var fee = Math.round(amount * o.rate * 100) / 100;
    return { amount: amount, fee: fee, total: Math.round((amount + fee) * 100) / 100, due: addDays(o.days), penalty: Math.round(amount * PENALTY * 100) / 100 };
  }
  /* Why an amount can't be borrowed from an offer, or '' when it can. */
  function amountProblem(o, amount) {
    if (!(amount > 0)) return 'required';
    if (amount < o.min) return 'The minimum for this offer is ' + CM.money(o.min) + ' ETB.';
    if (amount > o.max) return 'The most this offer allows is ' + CM.money(o.max) + ' ETB.';
    if (amount > available()) return 'That is more than your available limit of ' + CM.money(available()) + ' ETB.';
    return '';
  }

  /* status for colour: on track (green), due soon (amber, ≤3 days), overdue (red), paid. */
  function statusOf(l) {
    if (balanceOf(l) <= 0.004) return { key: 'paid', label: 'Paid', cls: 'ok' };
    var days = Math.round((new Date(l.due) - today()) / DAY);
    if (days < 0) return { key: 'overdue', label: 'Overdue', cls: 'bad', days: days };
    if (days <= 3) return { key: 'soon', label: days === 0 ? 'Due today' : 'Due in ' + days + (days === 1 ? ' day' : ' days'), cls: 'warn', days: days };
    return { key: 'ok', label: 'On track', cls: 'ok', days: days };
  }

  /* Book a loan once per pending request (FR 09: no duplicate booking). */
  function takeLoan(req) {
    if (state.last && state.last.reqId === req.reqId) return loan(state.last.loanId);
    var o = offer(req.offer), q = quote(o, req.amount), r = ref('CR');
    var l = {
      id: 'LN-' + String(Date.now()).slice(-5), offer: o.id, product: o.product, company: o.company || null, lender: o.lender,
      amount: q.amount, fee: q.fee, total: q.total, days: o.days, rate: o.rate, taken: new Date().toISOString(), due: q.due.toISOString(), paid: 0,
      supplierPaid: 0, history: [{ type: 'disburse', amount: q.amount, at: stamp(), ref: r }]
    };
    state.loans.unshift(l);
    state.wallet = Math.round((state.wallet + q.amount) * 100) / 100;
    state.last = { reqId: req.reqId, loanId: l.id, kind: 'disburse', ref: r, at: stamp() };
    save();
    return l;
  }
  function repay(id, amount) {
    var l = loan(id), r = ref('CRR');
    amount = Math.min(amount, balanceOf(l));
    l.paid = Math.round((l.paid + amount) * 100) / 100;
    l.history.push({ type: 'repay', amount: amount, at: stamp(), ref: r });
    state.wallet = Math.round((state.wallet - amount) * 100) / 100;
    state.last = { loanId: id, kind: 'repay', amount: amount, ref: r, at: stamp() };
    save();
    return state.last;
  }
  function paySupplier(id, till, supplier, amount) {
    var l = loan(id), r = ref('CRS');
    l.supplierPaid = Math.round(((l.supplierPaid || 0) + amount) * 100) / 100;
    l.history.push({ type: 'supplier', amount: amount, at: stamp(), ref: r, till: till, supplier: supplier });
    state.wallet = Math.round((state.wallet - amount) * 100) / 100;
    state.last = { loanId: id, kind: 'supplier', amount: amount, ref: r, at: stamp(), till: till, supplier: supplier };
    save();
    return state.last;
  }
  function supplierByTill(till) {
    for (var k in COMPANIES) if (COMPANIES[k].till === till) return COMPANIES[k];
    return null;
  }

  /* ---- PIN sheet (FR 02 / FR 09): 3 attempts, 0000 is the wrong PIN in this prototype ---- */
  var attempts = 3;
  function askPin(opts) {
    var I = CM.ICON, sheet = document.getElementById('crPin');
    if (!sheet) {
      if (!document.querySelector('.sheet-backdrop')) {
        var bd = document.createElement('div'); bd.className = 'sheet-backdrop'; bd.onclick = CM.closeSheet; document.body.appendChild(bd);
      }
      sheet = document.createElement('div');
      sheet.className = 'sheet'; sheet.id = 'crPin';
      sheet.innerHTML = '<div class="sheet-title" id="crPinTitle"></div><div class="pin-sub" id="crPinSub"></div>' +
        '<div class="pin-dots" id="crPinDots"><i></i><i></i><i></i><i></i></div><div class="pin-error" id="crPinErr"></div><div class="keypad" id="crPinPad"></div>';
      document.body.appendChild(sheet);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
      document.getElementById('crPinPad').innerHTML = keys.map(function (k) {
        return k === '' ? '<button class="blank" tabindex="-1"></button>' : '<button data-pk="' + k + '" aria-label="' + (k === 'del' ? 'Delete' : k) + '">' + (k === 'del' ? I.del : k) + '</button>';
      }).join('');
    }
    var pin = '';
    document.getElementById('crPinTitle').textContent = opts.title || 'Enter M-PESA PIN';
    document.getElementById('crPinSub').textContent = opts.sub || '';
    var err = document.getElementById('crPinErr');
    err.textContent = attempts < 3 ? attempts + (attempts === 1 ? ' attempt' : ' attempts') + ' left' : '';
    function dots() { document.querySelectorAll('#crPinDots i').forEach(function (el, i) { el.classList.toggle('fill', i < pin.length); }); }
    dots();
    document.querySelectorAll('[data-pk]').forEach(function (b) {
      b.onclick = function () {
        if (attempts <= 0) return;
        if (b.dataset.pk === 'del') pin = pin.slice(0, -1); else if (pin.length < 4) pin += b.dataset.pk;
        dots();
        if (pin.length < 4) return;
        if (pin === '0000') {
          attempts--; pin = ''; setTimeout(dots, 250);
          err.textContent = attempts > 0 ? 'Incorrect PIN. ' + attempts + (attempts === 1 ? ' attempt' : ' attempts') + ' left.'
            : 'Too many wrong attempts. Your PIN is locked; reset it to continue.';
          return;
        }
        attempts = 3;
        setTimeout(function () { CM.closeSheet(); opts.onOk(); }, 250);
      };
    });
    CM.openSheet('crPin');
  }

  var PICON = {
    box: '<svg viewBox="0 0 24 24"><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/></svg>',
    cash: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
    truck: '<svg viewBox="0 0 24 24"><path d="M2.5 6h11v10h-11zM13.5 9.5h4l3 3.5V16h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg>',
    bolt: '<svg viewBox="0 0 24 24"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/></svg>',
    dots: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
    qr: '<svg viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/></svg>'
  };

  /* Help on every page (URS design standards). */
  function openHelp() {
    var I = CM.ICON, s = document.getElementById('crHelp');
    if (!s) {
      s = document.createElement('div'); s.className = 'sheet'; s.id = 'crHelp';
      s.innerHTML = '<div class="sheet-title">Need help?</div>' +
        '<div class="notice" style="margin-bottom:10px">' + I.info + '<span>Questions about a loan, a repayment or your limit? Call <b>700</b> (free) or visit your nearest M-PESA shop.</span></div>' +
        '<div class="notice">' + I.info + '<span>Each lender sets its own price. You always see the fee, the total to repay and the due date before you confirm.</span></div>' +
        '<div style="height:14px"></div><button class="btn btn-primary" onclick="CM.closeSheet()">Got it</button>';
      if (!document.querySelector('.sheet-backdrop')) {
        var bd = document.createElement('div'); bd.className = 'sheet-backdrop'; bd.onclick = CM.closeSheet; document.body.appendChild(bd);
      }
      document.body.appendChild(s);
    }
    CM.openSheet('crHelp');
  }
  function helpButton(el) {
    el.innerHTML = CM.ICON.info;
    el.onclick = openHelp;
  }

  /* Prototype flows beside the phone (desktop only). */
  function scenario(name) {
    try { sessionStorage.setItem(KEY, JSON.stringify(SCENARIOS[name]())); } catch (e) {}
    location.href = 'cr-menu.html';
  }
  function demoPanel() {
    if (document.getElementById('crDemo')) return;
    /* Only on the credit screens, not on pages that borrow cr.js (receipts). */
    if (!/\/cr-[^/]*$/.test(location.pathname)) return;
    var cur = state.loans.length ? 'active' : 'first';
    var el = document.createElement('aside');
    el.id = 'crDemo'; el.className = 'demo-panel';
    el.innerHTML = '<div class="dp-title">Credit flows</div>' +
      [['first', '1', 'First time', 'Credit not activated yet'], ['active', '2', 'Active with a loan', 'One Working Capital loan to repay']].map(function (f) {
        return '<button class="dp-flow' + (cur === f[0] ? ' on' : '') + '" data-crflow="' + f[0] + '"><span class="dp-num">' + f[1] + '</span><span><b>' + f[2] + '</b><small>' + f[3] + '</small></span></button>';
      }).join('') + '<div class="dp-note">Wrong PIN to test: 0000. Switching resets the demo data.</div>';
    document.documentElement.appendChild(el);
    el.querySelectorAll('[data-crflow]').forEach(function (b) { b.onclick = function () { scenario(b.dataset.crflow); }; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demoPanel); else demoPanel();

  return {
    state: state, save: save, LENDERS: LENDERS, PRODUCTS: PRODUCTS, COMPANIES: COMPANIES, OFFERS: OFFERS, PENALTY: PENALTY,
    LIMIT: LIMIT, SCORE: SCORE, MERCHANT: MERCHANT,
    offer: offer, offersFor: offersFor, lender: lender, loan: loan, balanceOf: balanceOf, activeLoans: activeLoans,
    outstanding: outstanding, available: available, quote: quote, amountProblem: amountProblem, statusOf: statusOf,
    takeLoan: takeLoan, repay: repay, paySupplier: paySupplier, supplierByTill: supplierByTill,
    askPin: askPin, helpButton: helpButton, openHelp: openHelp, PICON: PICON, dateLabel: dateLabel, stamp: stamp, addDays: addDays
  };
})();
