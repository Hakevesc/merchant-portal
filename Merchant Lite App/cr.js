/* Merchant Credit & Savings — shared state and helpers for the cr-*.html
   screens (Merchant Credit and Savings URS). Loaded after cm.js, which
   supplies icons, money formatting, sheets, toasts and PDF receipts. */
window.CR = (function () {
  var KEY = 'cr_state_v3', BANK_KEY = 'cr_bank';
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
    drive: { name: 'Driver Loan', title: 'Driver Loan', desc: 'Financing for vehicle or delivery needs', icon: 'truck' },
    bnpl: { name: 'BNPL', title: 'Buy Now, Pay Later', desc: 'Buy what you need, pay in a few weeks', icon: 'bag' }
  };

  var COMPANIES = {
    unilever: { name: 'Unilever Ethiopia', short: 'U', color: '#1f36c7', till: '600100', logo: 'assets/companies/unilever.svg' },
    habesha: { name: 'Habesha Breweries', short: 'H', color: '#b8860b', till: '600200', logo: 'assets/companies/habesha.webp' },
    coke: { name: 'Coca-Cola (EABC)', short: 'C', color: '#e41e2b', till: '600300', logo: 'assets/companies/coca-cola.svg' }
  };

  /* rate = one-off fee on the amount; penalty = per day after the due date
     (PENALTY when an offer doesn't set its own); interestDaily = interest for
     each day of the loan. */
  var OFFERS = [
    /* Stock on credit: one 14-day offer per company, paid straight to its till. */
    /* Awash Bank's agreed terms. Unilever and Coca-Cola charge an access fee
       only; Habesha adds daily interest. Merchants
       borrow what the purchase costs, from 1 birr. Other banks' offers are samples. */
    { id: 'u14', product: 'fmcg', company: 'unilever', lender: 'awash', min: 1, max: 50000, access: 0.025, penalty: 0.005, days: 14 },
    { id: 'h14a', product: 'fmcg', company: 'habesha', lender: 'awash', min: 1, max: 50000, interestDaily: 0.0014, access: 0.02, penalty: 0.002, days: 14 },
    { id: 'c14a', product: 'fmcg', company: 'coke', lender: 'awash', min: 1, max: 50000, access: 0.04, penalty: 0.002, days: 14 },
    { id: 'u14d', product: 'fmcg', company: 'unilever', lender: 'dashen', min: 1, max: 25000, access: 0.022, days: 14 },
    { id: 'u14c', product: 'fmcg', company: 'unilever', lender: 'cbe', min: 1, max: 30000, access: 0.028, days: 14 },
    { id: 'h14', product: 'fmcg', company: 'habesha', lender: 'dashen', min: 1, max: 25000, interest: 0.02, access: 0.01, days: 14 },
    { id: 'c14', product: 'fmcg', company: 'coke', lender: 'cbe', min: 1, max: 15000, access: 0.018, days: 14 },
    { id: 'c14o', product: 'fmcg', company: 'coke', lender: 'coop', min: 1, max: 20000, access: 0.02, days: 14 },
    /* Working Capital is priced like the customer Term Loan (Lehulum): an
       access fee once, a daily fee for each day, and longer loans repaid in
       instalments. periods = the repayment periods the merchant can pick. */
    { id: 'w10', product: 'wc', lender: 'dashen', name: '10-Day Working Capital', min: 1, max: 20000, access: 0.04, daily: 0.0015, days: 10, periods: [10], inst: 1 },
    { id: 'w30', product: 'wc', lender: 'awash', name: '30-Day Working Capital', min: 1, max: 35000, access: 0.04, daily: 0.0015, days: 30, periods: [10, 30], inst: 1 },
    { id: 'w60', product: 'wc', lender: 'cbe', name: '60-Day Working Capital', min: 1, max: 50000, access: 0.04, daily: 0.0015, days: 60, periods: [60], inst: 2 },
    { id: 'd30', product: 'drive', lender: 'awash', min: 1, max: 40000, rate: 0.03, days: 30 },
    { id: 'd60', product: 'drive', lender: 'dashen', min: 1, max: 50000, rate: 0.055, days: 60 },
    { id: 'b7', product: 'bnpl', lender: 'cbe', min: 1, max: 8000, rate: 0.01, days: 7 },
    { id: 'b14', product: 'bnpl', lender: 'coop', min: 1, max: 12000, rate: 0.02, days: 14 }
  ];
  var PENALTY = 0.005;
  var LIMIT = 50000, SCORE = 712;

  /* Whose offers the prototype shows: one bank, or 'all'. Awash unless changed
     in the panel beside the phone or with ?banks=all in the address. */
  var BANK = (function () {
    var valid = function (b) { return b === 'all' || !!LENDERS[b]; };
    try {
      var asked = new URLSearchParams(location.search).get('banks');
      if (asked && valid(asked)) {
        if (asked !== (sessionStorage.getItem(BANK_KEY) || 'awash')) sessionStorage.removeItem(KEY);
        sessionStorage.setItem(BANK_KEY, asked);
      }
      var b = sessionStorage.getItem(BANK_KEY);
      if (b && valid(b)) return b;
    } catch (e) {}
    return 'awash';
  })();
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
    var by = BANK === 'all' ? 'awash' : BANK;
    return [{
      id: 'LN-48211', offer: 'w30', product: 'wc', lender: by, amount: 6000, fee: 510, access: 240, dailyFee: 270, total: 6510,
      days: 30, taken: addDays(-28).toISOString(), due: addDays(2).toISOString(), paid: 1000, rate: 0.085,
      instalments: [{ n: 1, amount: 6510, due: addDays(2).toISOString() }],
      history: [
        { type: 'disburse', amount: 6000, at: dateLabel(addDays(-28)) + ', 10:12 AM', ref: 'CRK7Q2LM9P' },
        { type: 'repay', amount: 1000, at: dateLabel(addDays(-6)) + ', 4:40 PM', ref: 'CRR4D8XN2C' }
      ]
    }, {
      id: 'LN-39017', offer: 'c14a', product: 'fmcg', company: 'coke', lender: by, amount: 35000, fee: 1400, access: 1400, total: 36400,
      days: 14, taken: addDays(-62).toISOString(), due: addDays(-48).toISOString(), paid: 36540, supplierPaid: 35000, rate: 0.04,
      instalments: [{ n: 1, amount: 36400, due: addDays(-48).toISOString() }],
      history: [
        { type: 'disburse', amount: 35000, at: dateLabel(addDays(-62)) + ', 9:05 AM', ref: 'CRP2M7HQ4D' },
        { type: 'supplier', amount: 35000, at: dateLabel(addDays(-62)) + ', 9:06 AM', ref: 'CRS8N3KV1T', supplier: 'Coca-Cola (EABC)' },
        { type: 'penalty', amount: 140, at: dateLabel(addDays(-46)) + ', 12:00 AM', ref: 'CRL6W9PB3R', days: 2 },
        { type: 'repay', amount: 36540, at: dateLabel(addDays(-46)) + ', 11:20 AM', ref: 'CRR1Z5TC8J' }
      ]
    }];
  }
  var SCENARIOS = {
    first: function () { return { credit: false, savings: false, scored: false, wallet: 24605, loans: [], last: null }; },
    active: function () { return { credit: true, savings: false, scored: true, wallet: 24605, loans: seedLoans(), last: null }; },
    noscore: function () { return { credit: true, savings: false, scored: true, noScore: true, wallet: 24605, loans: [], last: null }; }
  };

  function load() { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s) return s; } catch (e) {} return SCENARIOS.first(); }
  var state = load();
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  /* Credit score (Lehulum flow). null = no score yet. Uploading a bank
     statement queues a review; the new score lands a few seconds later. */
  function score() {
    var p = state.scorePending;
    if (p && Date.now() >= p.until) {
      var before = state.noScore ? null : (state.score || SCORE);
      state.score = (before || 640) + p.gain;
      state.scoreGain = before == null ? 0 : p.gain;
      state.noScore = false; state.scorePending = null; state.scoreAt = new Date().toISOString();
      save();
    }
    return state.noScore ? null : (state.score || SCORE);
  }
  function scorePending() { score(); return !!state.scorePending; }
  function queueScore(gain, ms) { state.scorePending = { gain: gain, until: Date.now() + (ms || 8000) }; save(); }

  function offer(id) { return OFFERS.filter(function (o) { return o.id === id; })[0] || null; }
  function offersFor(product, company) {
    return OFFERS.filter(function (o) { return o.product === product && (!company || o.company === company) && (BANK === 'all' || o.lender === BANK); });
  }
  /* Late penalty per day for an offer, or for the offer a loan came from. */
  function penaltyOf(x) {
    var o = x && x.offer ? offer(x.offer) : x;
    return o && o.penalty != null ? o.penalty : PENALTY;
  }
  function lender(id) { return LENDERS[id]; }
  function balanceOf(l) { return Math.max(0, Math.round((l.total - l.paid) * 100) / 100); }
  function activeLoans() { return state.loans.filter(function (l) { return balanceOf(l) > 0.004; }); }
  function outstanding() { return activeLoans().reduce(function (s, l) { return s + balanceOf(l); }, 0); }
  /* URS FR 04: available = approved limit less outstanding exposure (principal). */
  function exposure() { return activeLoans().reduce(function (s, l) { return s + Math.min(l.amount, balanceOf(l)); }, 0); }
  function available() { return Math.max(0, LIMIT - exposure()); }
  function loan(id) { return state.loans.filter(function (l) { return l.id === id; })[0] || null; }

  function r2(n) { return Math.round(n * 100) / 100; }
  /* Price an amount. Term-loan offers (access + daily fee) split the total
     into equal instalments, the last taking any rounding; due dates spread
     evenly over the period. Others charge one flat fee, paid once. */
  function quote(o, amount, days) {
    days = days || o.days;
    var access = 0, dailyFee = 0, interest = 0, fee, n = o.inst || 1;
    if (o.rate == null) {
      access = r2(amount * (o.access || 0));
      interest = r2(amount * (o.interestDaily ? o.interestDaily * days : o.interest || 0));
      dailyFee = r2(amount * (o.daily || 0) * days);
      fee = r2(access + interest + dailyFee);
    } else fee = r2(amount * o.rate);
    var total = r2(amount + fee), each = r2(total / n), insts = [];
    for (var k = 0; k < n; k++) {
      insts.push({ n: k + 1, amount: k === n - 1 ? r2(total - each * (n - 1)) : each, due: addDays(Math.round(days * (k + 1) / n)) });
    }
    return { amount: amount, fee: fee, access: access, interest: interest, dailyFee: dailyFee, total: total, days: days, instalments: insts,
      due: insts[n - 1].due, penalty: r2(amount * penaltyOf(o)) };
  }
  function pct(r) { return (r * 100).toFixed(2).replace(/\.?0+$/, '') + '%'; }
  /* "2%" charged once, "0.14%/day" when interest is daily, '' for none. */
  function interestLabel(o) { return o.interestDaily ? pct(o.interestDaily) + '/day' : o.interest ? pct(o.interest) : ''; }
  /* "2%" for a flat fee, "4% + 0.15%/day" for term-loan pricing, or the
     interest and access fee an offer charges. */
  function feeLabel(o) {
    if (o.rate != null) return pct(o.rate);
    var parts = [];
    if (interestLabel(o)) parts.push(interestLabel(o) + ' interest');
    if (o.access) parts.push(pct(o.access) + (o.daily || interestLabel(o) ? ' access' : ''));
    if (o.daily) parts.push(pct(o.daily) + '/day');
    return parts.join(' + ');
  }
  /* The charges an offer has, as rows for a quote: [label, amount]. */
  function feeRows(o, q) {
    var rows = [];
    if (o.rate != null) return [['Fee (' + pct(o.rate) + ')', q.fee]];
    if (o.interestDaily) rows.push(['Interest (' + pct(o.interestDaily) + ' × ' + q.days + ' days)', q.interest]);
    else if (o.interest) rows.push(['Interest (' + pct(o.interest) + ')', q.interest]);
    if (o.access) rows.push(['Access fee (' + pct(o.access) + ')', q.access]);
    if (o.daily) rows.push(['Daily fee (' + pct(o.daily) + ' × ' + q.days + ' days)', q.dailyFee]);
    return rows;
  }
  /* Instalments with what's been paid on each (payments fill them in order). */
  function instOf(l) {
    var list = l.instalments || [{ n: 1, amount: l.total, due: l.due }], left = l.paid;
    return list.map(function (i) {
      var paid = r2(Math.min(i.amount, Math.max(0, left)));
      left = r2(left - paid);
      return { n: i.n, of: list.length, amount: i.amount, due: i.due, paid: paid, left: r2(i.amount - paid) };
    });
  }
  function nextInst(l) { return instOf(l).filter(function (i) { return i.left > 0.004; })[0] || null; }
  /* Why an amount can't be borrowed from an offer, or '' when it can. */
  function amountProblem(o, amount) {
    if (available() < o.min) return 'This offer starts at ' + CM.money(o.min) + ' ETB. Your available limit is ' + CM.money(available()) + ' ETB.';
    if (!(amount > 0)) return 'required';
    if (amount < o.min) return 'The minimum for this offer is ' + CM.money(o.min) + ' ETB.';
    if (amount > o.max) return 'The most this offer allows is ' + CM.money(o.max) + ' ETB.';
    if (amount > available()) return 'That is more than your available limit of ' + CM.money(available()) + ' ETB.';
    return '';
  }

  /* status for colour: on track (green), due soon (amber, ≤3 days), overdue (red), paid. */
  function statusOf(l) {
    if (balanceOf(l) <= 0.004) return { key: 'paid', label: 'Paid', cls: 'ok' };
    var next = nextInst(l), days = Math.round((new Date(next ? next.due : l.due) - today()) / DAY);
    if (days < 0) return { key: 'overdue', label: 'Overdue', cls: 'bad', days: days };
    if (days <= 3) return { key: 'soon', label: days === 0 ? 'Due today' : 'Due in ' + days + (days === 1 ? ' day' : ' days'), cls: 'warn', days: days };
    return { key: 'ok', label: 'On track', cls: 'ok', days: days };
  }

  /* Loan display helpers shared by the list, details and repay screens. */
  function daysTo(d) { return Math.round((new Date(d) - today()) / DAY); }
  function dueIn(d) {
    var n = daysTo(d);
    return n < 0 ? 'Overdue ' + -n + (n === -1 ? ' day' : ' days') : n === 0 ? 'Due today' : 'Due in ' + n + (n === 1 ? ' day' : ' days');
  }
  function shortDate(d) { d = new Date(d); return d.getDate() + ' ' + M[d.getMonth()]; }
  function loanTitle(l) { return l.days + '-Day ' + PRODUCTS[l.product].title; }
  function finalDue(l) { var i = instOf(l); return i[i.length - 1].due; }
  /* Compact loan detail header: lender, loan type, progress and balance. */
  function loanSummary(l) {
    var lend = lender(l.lender), bal = balanceOf(l);
    var pc = Math.min(100, Math.round(l.paid / l.total * 100)), R = 40, C = 2 * Math.PI * R;
    return '<div class="loan-sum"><div class="ls-top">' + CM.bankAv(lend, true) + '<div class="tx"><b>' + loanTitle(l) + '</b><small>' + lend.bank + '</small></div></div>' +
      '<div class="ls-mid"><div class="ls-ring"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="' + R + '" fill="none" stroke="#e8ecef" stroke-width="9"/>' +
      (pc > 0 ? '<circle cx="48" cy="48" r="' + R + '" fill="none" stroke="var(--green)" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (C * pc / 100).toFixed(1) + ' ' + C.toFixed(1) + '"/>' : '') + '</svg>' +
      '<div class="c"><b>' + pc + '%</b><small>Repaid</small></div></div>' +
      '<div class="ls-left"><div class="k">Left to repay</div><div class="v">' + CM.money(bal) + ' <span>ETB</span></div>' +
      '</div></div></div>';
  }

  /* Credit account cards: one per loan, unpaid first. Repay opens the
     instalment detail with the amount control beside the schedule. */
  var CAL = '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
  function renderAccounts(el) {
    var list = state.loans.slice().sort(function (a, b) { return balanceOf(b) - balanceOf(a) || new Date(a.due) - new Date(b.due); });
    el.innerHTML = list.length ? list.map(function (l) {
      var st = statusOf(l), lend = lender(l.lender), bal = balanceOf(l), nx = nextInst(l);
      var pc = Math.min(100, Math.round(l.paid / l.total * 100));
      var pill = st.key === 'paid' ? ['idle', 'Paid'] : st.key === 'overdue' ? ['bad', 'Overdue'] : st.key === 'soon' ? ['warn', st.label] : ['', 'Active'];
      return '<div class="acct" data-loan="' + l.id + '"><div class="ls-top">' + CM.bankAv(lend, true) + '<div class="tx"><b>' + loanTitle(l) + '</b><small>' + lend.bank + '</small></div>' +
        '<span class="act-pill ' + pill[0] + '"><i></i>' + pill[1] + '</span></div>' +
        '<div class="acct-mid"><div><div class="v">' + CM.money(bal) + ' <span>ETB</span></div><small>Left to repay</small></div>' +
        '<div class="r">' + pc + '% of <b>' + CM.money(l.total) + '</b><small>Repaid of total</small></div></div>' +
        '<div class="acct-bar"><i style="width:' + pc + '%"></i></div>' +
        '<div class="acct-foot">' + (nx ? CAL + 'Due: ' + dateLabel(nx.due) + '<button class="btn-sm" data-repay="' + l.id + '">Repay</button>' : 'Fully repaid') + '</div></div>';
    }).join('') : '<div class="card"><div class="empty"><b>No loans yet</b>Loans you take show here with their due date and status.</div></div>';
    el.querySelectorAll('[data-loan]').forEach(function (c) { c.onclick = function () { location.href = 'cr-loan.html?id=' + c.dataset.loan; }; });
    el.querySelectorAll('[data-repay]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); location.href = 'cr-loan.html?id=' + b.dataset.repay; }; });
  }
  /* One transaction in a bottom sheet: what, how much, lender, loan,
     reference and time, with View loan and Receipt. */
  function txDetail(l, h) {
    var lend = lender(l.lender), inn = h.type === 'disburse', ch = h.type === 'interest' || h.type === 'penalty';
    var NAME = { disburse: 'Loan disbursed', repay: 'Loan repayment', supplier: 'Paid to supplier', interest: 'Interest accrued', penalty: 'Late penalty' };
    var row = function (k, v) { return '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>'; };
    var el = document.createElement('div');
    el.className = 'tx-sheet';
    el.innerHTML = '<div class="txs-card" role="dialog" aria-label="Transaction details"><div class="txs-grip"></div>' +
      '<div class="txs-head"><span class="ti' + (inn ? ' in' : ch ? ' ch' : '') + '">' + (ch ? (h.type === 'interest' ? PCT : WARN) : '<svg viewBox="0 0 24 24"><path d="' + (inn ? 'M17 7 7 17M15 17H7V9' : 'M7 17 17 7M9 7h8v8') + '"/></svg>') + '</span>' +
      '<b>' + NAME[h.type] + '</b><div class="txs-amt' + (inn ? ' in' : ch ? ' ch' : '') + '">' + (inn ? '+' : ch ? '' : '-') + CM.money(h.amount) + ' <small>ETB</small></div></div>' +
      '<div class="kvs">' + row('Loan', loanTitle(l)) + row('Lender', lend.bank) + (h.supplier ? row('Paid to', h.supplier) : '') +
        (ch ? (h.type === 'interest'
            ? row('Period', h.days + ' of ' + l.days + ' days') + row('Rate', offer(l.offer).interestDaily ? pct(offer(l.offer).interestDaily) + ' per day' : l.interest ? pct(offer(l.offer).interest || 0) + ' flat' : pct(offer(l.offer).daily || 0) + ' per day')
            : row('Days late', h.days) + row('Rate', pct(penaltyOf(l)) + ' of the loan per day')) + row('Added to', 'Loan balance')
          : row(inn ? 'Sent to' : 'Paid from', 'Wallet · ' + MERCHANT.name)) +
        '<div class="kv"><span>' + (ch ? 'Reference' : 'Transaction ID') + '</span><b>' + h.ref + '<button type="button" class="copy-btn" aria-label="Copy reference">' + CM.ICON.copy + '</button></b></div>' +
        row(ch ? 'As of' : 'Date and time', h.at.split(',')[0]) + row('Status', ch ? '<span class="pill warn">Charged</span>' : '<span class="pill ok">Successful</span>') + '</div>' +
      '<div class="btn-row">' + (ch ? '' : '<button class="btn btn-ghost" type="button" data-act="rc">' + CM.ICON.download + 'Receipt</button>') + '<button class="btn btn-primary" type="button" data-act="loan">View loan</button></div></div>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    function close() { el.classList.remove('show'); setTimeout(function () { el.remove(); }, 220); }
    el.onclick = function (e) { if (e.target === el) close(); };
    el.querySelector('.copy-btn').onclick = function () { CM.copy(h.ref, 'Transaction ID'); };
    if (!ch) el.querySelector('[data-act="rc"]').onclick = function () { CM.downloadReceipt('crloan=' + l.id + '&crkind=' + h.type, this); };
    el.querySelector('[data-act="loan"]').onclick = function () { location.href = 'cr-loan.html?id=' + l.id; };
  }

  /* A loan's history plus its charges: interest accrued to date (open loans)
     and the late penalty building up while overdue. */
  function historyOf(l) {
    var h = l.history.slice(), bal = balanceOf(l);
    if (bal > 0.004) {
      var elapsed = Math.max(0, Math.min(l.days, Math.round((today() - new Date(l.taken).setHours(0, 0, 0, 0)) / DAY)));
      var acc = r2((l.interest || 0) * Math.min(1, elapsed / l.days) + (l.dailyFee ? l.dailyFee * elapsed / l.days : 0));
      if (acc > 0) h.push({ type: 'interest', amount: acc, at: dateLabel(new Date()) + ', 12:00 AM', ref: l.id + '-INT', days: elapsed, charge: true });
      var od = -Math.round((new Date(l.due) - today()) / DAY);
      if (od > 0) h.push({ type: 'penalty', amount: r2(l.amount * penaltyOf(l) * od), at: dateLabel(new Date()) + ', 12:00 AM', ref: l.id + '-PEN', days: od, charge: true });
    }
    return h;
  }
  var TXNAME = { disburse: 'Disbursed', repay: 'Repayment', supplier: 'Paid supplier', interest: 'Interest accrued', penalty: 'Late penalty' };
  var PCT = '<svg viewBox="0 0 24 24"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/></svg>';
  var WARN = '<svg viewBox="0 0 24 24"><path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5M12 17.4v.1"/></svg>';

  /* Latest money movements across all loans (newest loan first). */
  function renderTxns(el, max) {
    var UP = '<svg viewBox="0 0 24 24"><path d="M7 17 17 7M9 7h8v8"/></svg>', DOWN = '<svg viewBox="0 0 24 24"><path d="M17 7 7 17M15 17H7V9"/></svg>';
    var tx = [];
    state.loans.forEach(function (l) { historyOf(l).reverse().forEach(function (h) { tx.push({ l: l, h: h }); }); });
    el.innerHTML = tx.length ? tx.slice(0, max || tx.length).map(function (t) {
      var inn = t.h.type === 'disburse', ch = t.h.type === 'interest' || t.h.type === 'penalty';
      var sub = ch ? (t.h.type === 'interest' ? 'So far · ' + t.h.days + ' days' : t.h.days + (t.h.days === 1 ? ' day' : ' days') + ' late') : (t.h.supplier || lender(t.l.lender).bank);
      return '<button type="button" class="tx-row" data-tx="' + t.l.id + '|' + t.h.ref + '"><span class="ti' + (inn ? ' in' : ch ? ' ch' : '') + '">' + (inn ? DOWN : t.h.type === 'interest' ? PCT : t.h.type === 'penalty' ? WARN : UP) + '</span>' +
        '<span class="tx"><b>' + PRODUCTS[t.l.product].title + ' ' + TXNAME[t.h.type] + '</b><small>' + sub + '</small></span>' +
        '<span class="a' + (inn ? ' in' : ch ? ' ch' : '') + '">' + (inn ? '+' : ch ? '' : '-') + CM.money(t.h.amount) + '<small>' + String(t.h.at).split(',')[0] + '</small></span></button>';
    }).join('') : '<div class="empty"><b>No transactions yet</b>Disbursements and repayments show here.</div>';
    el.querySelectorAll('[data-tx]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.tx.split('|'), l = loan(k[0]);
        txDetail(l, historyOf(l).filter(function (h) { return h.ref === k[1]; })[0]);
      };
    });
  }

  /* Book a loan once per pending request (FR 09: no duplicate booking). */
  function takeLoan(req) {
    if (state.last && state.last.reqId === req.reqId) return loan(state.last.loanId);
    var o = offer(req.offer), q = quote(o, req.amount, req.days), r = ref('CR');
    var l = {
      id: 'LN-' + String(Date.now()).slice(-5), offer: o.id, product: o.product, company: o.company || null, lender: o.lender,
      amount: q.amount, fee: q.fee, access: q.access, interest: q.interest, dailyFee: q.dailyFee, total: q.total, days: q.days,
      rate: o.rate != null ? o.rate : r2(q.fee / q.amount * 10000) / 10000, taken: new Date().toISOString(), due: q.due.toISOString(), paid: 0,
      instalments: q.instalments.map(function (i) { return { n: i.n, amount: i.amount, due: i.due.toISOString() }; }),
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
  function paySupplier(id, till, supplier, amount, note) {
    var l = loan(id), r = ref('CRS');
    l.supplierPaid = Math.round(((l.supplierPaid || 0) + amount) * 100) / 100;
    l.history.push({ type: 'supplier', amount: amount, at: stamp(), ref: r, till: till, supplier: supplier, note: note || '' });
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

  /* A company's round logo, or its coloured initial if there's no image. */
  function coLogo(c, size) {
    var st = 'width:' + size + 'px;height:' + size + 'px';
    return c.logo ? '<span class="co-logo" style="' + st + '"><img src="' + c.logo + '" alt="' + esc(c.name) + '"></span>'
      : '<span class="co-logo" style="' + st + ';background:' + c.color + ';color:#fff">' + c.short + '</span>';
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }

  /* Credit score as a half-circle gauge (300–900): light bands, the band
     the score falls in drawn strong, and a knob at the score. */
  var BANDS = [
    [300, 580, 'Poor', '#f8cdd0', '#ef4444'], [580, 670, 'Fair', '#fde4c4', '#f59e0b'], [670, 740, 'Good', '#e8f3c8', '#22c55e'],
    [740, 800, 'Very good', '#cdeedb', '#16a34a'], [800, 900, 'Excellent', '#bfe6cc', '#15803d']
  ];
  function band(score) { return BANDS.filter(function (b) { return score < b[1] || b[1] === 900; })[0]; }
  function gauge(score) {
    var cx = 60, cy = 60, r = 46, gap = 2.2;
    function pt(v) { var a = Math.PI * (1 - (v - 300) / 600); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; }
    function arc(from, to) {
      var a = pt(from), b = pt(to);
      return 'M' + a[0].toFixed(2) + ' ' + a[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 0 1 ' + b[0].toFixed(2) + ' ' + b[1].toFixed(2);
    }
    if (score == null) {
      return '<svg class="gauge" viewBox="0 0 120 80" role="img" aria-label="No credit score yet">' + BANDS.map(function (b) {
        return '<path d="' + arc(b[0] + (b[0] > 300 ? gap : 0), b[1] - (b[1] < 900 ? gap : 0)) + '" stroke="#e4e4ea" stroke-width="12" fill="none"/>';
      }).join('') + '<text x="60" y="60" text-anchor="middle" font-size="22" font-weight="800" fill="#b8b8c2">– –</text>' +
        '<text x="60" y="76" text-anchor="middle" font-size="10" font-weight="600" fill="#7c7c87">No score yet</text></svg>';
    }
    var now = band(score), k = pt(Math.max(300, Math.min(900, score)));
    var arcs = BANDS.map(function (b) {
      return '<path d="' + arc(b[0] + (b[0] > 300 ? gap : 0), b[1] - (b[1] < 900 ? gap : 0)) + '" stroke="' + (b === now ? b[4] : b[3]) + '" stroke-width="12" fill="none"/>';
    }).join('');
    return '<svg class="gauge" viewBox="0 0 120 80" role="img" aria-label="Credit score ' + score + ', ' + now[2] + '">' + arcs +
      '<circle cx="' + k[0].toFixed(2) + '" cy="' + k[1].toFixed(2) + '" r="8" fill="#fff" stroke="' + now[4] + '" stroke-width="3.5"/>' +
      '<text x="60" y="60" text-anchor="middle" font-size="25" font-weight="800" fill="#1b1b1b">' + score + '</text>' +
      '<text x="60" y="76" text-anchor="middle" font-size="11" font-weight="600" fill="' + now[4] + '">' + now[2] + '</text></svg>';
  }

  /* Filter dropdown that opens under its button (Lehulum style). items are
     { id, label, av } where av is the icon or logo HTML. */
  var TICK = '<svg class="tick" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
  var ALL_AV = '<span class="di"><svg viewBox="0 0 24 24" style="stroke:#6b7280"><path d="M4 6h16M4 12h16M4 18h16"/></svg></span>';
  function closeMenus() {
    document.querySelectorAll('.dd-menu.open').forEach(function (m) { m.classList.remove('open'); m.previousElementSibling.setAttribute('aria-expanded', 'false'); });
  }
  function dropdown(btn, menu, items, current, onPick) {
    var open = menu.classList.contains('open');
    closeMenus();
    if (open) return;
    menu.innerHTML = items.map(function (it) {
      return '<button type="button" class="dd-item' + (it.id === current ? ' on' : '') + '" data-pick="' + it.id + '" role="option">' + it.av + '<span>' + it.label + '</span>' + (it.id === current ? TICK : '') + '</button>';
    }).join('');
    menu.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { closeMenus(); onPick(b.dataset.pick); }; });
    menu.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('click', function (e) { if (!e.target.closest('.dd-wrap')) closeMenus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });

  /* QR scanner in a dark bottom sheet: camera view, corner frame, red scan line.
     It reads the code by itself after a moment (prototype), or the merchant
     closes it and types the till instead. */
  function scanQR(opt) {
    var el = document.createElement('div');
    el.className = 'qr-scan';
    el.innerHTML = '<div class="qs-sheet"><button class="qs-close" type="button" aria-label="Close scanner"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
      '<div class="qs-mid"><div class="qs-frame"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i><span class="qs-line"></span></div>' +
      '<b>' + (opt.title || 'Scan QR code') + '</b><p>' + (opt.sub || 'Align the QR code within the frame.') + '</p></div>' +
      '<button class="qs-type" type="button">' + (opt.typeLabel || 'Enter till number instead') + '</button></div>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    var t = setTimeout(function () { close(); if (opt.onScan) opt.onScan(); }, 2600);
    function close() { clearTimeout(t); el.classList.remove('show'); setTimeout(function () { el.remove(); }, 200); }
    el.querySelector('.qs-close').onclick = close;
    el.onclick = function (e) { if (e.target === el) close(); };
    el.querySelector('.qs-type').onclick = function () { close(); if (opt.onType) opt.onType(); };
  }

  /* Amount fields show thousands separators (44,400). num() reads them
     back; fmtNum() formats a value set from code. Typing is re-formatted
     after the page's own input handler has run. */
  function num(v) { return +String(v == null ? '' : v).replace(/,/g, '') || 0; }
  function fmtNum(v) {
    v = String(v == null ? '' : v).replace(/,/g, '');
    if (v === '') return '';
    var p = v.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return p.join('.');
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t.matches || !t.matches('input[inputmode="decimal"]')) return;
    var fromEnd = t.value.length - (t.selectionStart == null ? t.value.length : t.selectionStart);
    var f = fmtNum(t.value);
    if (f === t.value) return;
    t.value = f;
    var pos = Math.max(0, f.length - fromEnd);
    try { t.setSelectionRange(pos, pos); } catch (x) {}
  });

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
    var cur = state.noScore ? 'noscore' : state.loans.length ? 'active' : 'first';
    var el = document.createElement('aside');
    el.id = 'crDemo'; el.className = 'demo-panel';
    el.innerHTML = '<div class="dp-title">Credit flows</div>' +
      [['first', '1', 'First time', 'Credit not activated yet'], ['active', '2', 'Active with a loan', 'One Working Capital loan to repay'], ['noscore', '3', 'No credit score', 'Too little activity to score yet']].map(function (f) {
        return '<button class="dp-flow' + (cur === f[0] ? ' on' : '') + '" data-crflow="' + f[0] + '"><span class="dp-num">' + f[1] + '</span><span><b>' + f[2] + '</b><small>' + f[3] + '</small></span></button>';
      }).join('') + '<div class="dp-title" style="margin:16px 0 8px">Bank offers</div><select id="crBank" style="width:100%;height:40px;padding:0 10px;border-radius:12px;border:1.5px solid #e5e7eb;background:#fff;font-family:inherit;font-size:13px;font-weight:700;color:#16181d;cursor:pointer" aria-label="Bank offers">' +
      ['awash', 'dashen', 'cbe', 'coop'].map(function (k) { return [k, LENDERS[k].bank]; }).concat([['all', 'All banks']]).map(function (b) {
        return '<option value="' + b[0] + '"' + (b[0] === BANK ? ' selected' : '') + '>' + b[1] + '</option>';
      }).join('') + '</select><div class="dp-note">Wrong PIN to test: 0000. Switching resets the demo data.</div>';
    document.documentElement.appendChild(el);
    el.querySelector('#crBank').onchange = function () {
      BANK = this.value;
      try { sessionStorage.setItem(BANK_KEY, BANK); } catch (e) {}
      scenario(cur);
    };
    el.querySelectorAll('[data-crflow]').forEach(function (b) { b.onclick = function () { scenario(b.dataset.crflow); }; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demoPanel); else demoPanel();

  return {
    state: state, save: save, LENDERS: LENDERS, PRODUCTS: PRODUCTS, COMPANIES: COMPANIES, OFFERS: OFFERS, penaltyOf: penaltyOf, interestLabel: interestLabel, BANK_KEY: BANK_KEY,
    LIMIT: LIMIT, SCORE: SCORE, MERCHANT: MERCHANT, SCENARIOS: SCENARIOS, STATE_KEY: KEY,
    offer: offer, offersFor: offersFor, lender: lender, loan: loan, balanceOf: balanceOf, activeLoans: activeLoans,
    outstanding: outstanding, available: available, quote: quote, feeLabel: feeLabel, feeRows: feeRows, pct: pct, instOf: instOf, nextInst: nextInst, amountProblem: amountProblem, statusOf: statusOf,
    takeLoan: takeLoan, repay: repay, paySupplier: paySupplier, supplierByTill: supplierByTill,
    askPin: askPin, scanQR: scanQR, num: num, fmtNum: fmtNum, gauge: gauge, BANDS: BANDS, band: band, score: score, scorePending: scorePending, queueScore: queueScore, dropdown: dropdown, ALL_AV: ALL_AV, coLogo: coLogo, helpButton: helpButton, openHelp: openHelp, PICON: PICON, dateLabel: dateLabel, stamp: stamp, daysTo: daysTo, dueIn: dueIn, shortDate: shortDate, loanTitle: loanTitle, finalDue: finalDue, loanSummary: loanSummary, renderAccounts: renderAccounts, renderTxns: renderTxns, historyOf: historyOf, addDays: addDays
  };
})();
