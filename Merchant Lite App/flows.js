/* ==========================================================================
   The sidebar beside the phone (desktop only): every flow of the app, on
   every page, and the switch between the reward games.

   A link opens its flow at the start. Links with ?scene= (credit, Mekoya, Cash
   Sweep) or ?gift= (rewards) also set the demo merchant for that flow; cr.js,
   mk.js, cm.js and gift.js read them.
   ========================================================================== */
(function () {
  if (window.self !== window.top || document.getElementById('flowBar')) return;

  function read(store, key) { try { return JSON.parse(store.getItem(key) || 'null') || {}; } catch (e) { return {}; } }
  var GAMES = { cards: ['Find the cards', 'game'], wheel: ['Spin wheel', 'spin'], basket: ['Gift box', 'box'], genna: ['Genna ball', 'ball'] };
  var saved = read(localStorage, 'gift_config_v2'), game = saved.v === 3 && GAMES[saved.game] ? saved.game : 'cards', one = GAMES[game][1];

  /* group: name, the pages that belong to it, its links, a note */
  var FLOWS = [
    ['Rewards', /^(rewards|index)\./, [
      ['on-pin.html?reward=1', 'Log in: reward pops up'],
      ['index.html?gift=day', 'Home: start of the day'],
      ['index.html?sim=payment', 'Receive a payment: goal moves'],
      ['index.html?sim=payment&gift=goal', 'Receive a payment: win a Gift ' + one],
      ['index.html?sim=payment&gift=week', 'Receive a payment: win the weekly goal'],
      ['index.html?gift=saved', 'Home: Gift ' + one + ' ready'],
      ['index.html?gift=lucky', 'Home: Lucky ' + one + ' ready'],
      ['index.html?gift=mega', 'Home: Mega ' + one + ' ready'],
      ['index.html?gift=week', 'Home: one day to the weekly goal'],
      ['index.html?gift=full', 'Home: all goals reached'],
      ['rewards.html?demo=1', 'Rewards page: with wins'],
      ['rewards.html?gift=reset', 'Rewards page: no wins yet']
    ].concat(game === 'cards' ? [['index.html?play=cards&tier=common', 'Find the cards: Gift'], ['index.html?play=cards&tier=rare', 'Find the cards: Lucky'], ['index.html?play=cards&tier=epic', 'Find the cards: Mega']] : []).concat(game === 'genna' ? [['index.html?story=1', 'Genna video']] : []).concat([['../reward-games.html', 'Reward settings (web portal)', 1]])],
    ['Sign in', /^on-/, [
      ['on-welcome.html', 'Welcome'], ['on-info.html', 'Get started'], ['on-info.html?demo=exists', 'Get started: has account'],
      ['on-info.html?data=off', 'Get started: mobile data off'], ['on-info.html?mode=signin', 'Sign in: existing account'], ['on-info.html?mode=signin&data=off', 'Sign in: mobile data off'], ['on-pin.html?mode=create', 'Create PIN'], ['on-pin.html', 'Enter operator PIN'], ['on-pin.html?multi=1', 'Multi-operator PIN'], ['on-bio.html', 'Fingerprint setup'], ['on-bio.html?prompt=1', 'Fingerprint prompt']]],
    ['Home and menus', /^(self-service|tr-menu|ac-menu|consumer-promo|[2-7])\./, [
      ['index.html', 'Home'], ['tr-menu.html', 'Transact menu'], ['ac-menu.html', 'Account menu'], ['self-service.html', 'Self Service'],
      ['consumer-promo.html', 'Be a Millionaire'], ['2.html', 'Draw codes']]],
    ['Transact', /^(tx|dstv)\./, [
      ['tx.html?type=airtime', 'Sell Airtime'], ['tx.html?type=package', 'Sell Package'], ['tx.html?type=deposit', 'Pay to mobile number'],
      ['tx.html?type=owner', 'Withdraw to Owner'], ['tx.html?type=agent', 'Withdraw from Agent'], ['tx.html?type=bank', 'Send to Bank'], ['dstv.html', 'Pay DStv']]],
    ['Cash In / Cash Out', /^co-/, [
      ['co-home.html', 'Menu'], ['co-home.html?agent=off', 'Agent not authorized'],
      ['co-flow.html?f=ci-qr', 'Cash In: scan QR, amount in QR'], ['co-flow.html?f=ci-qr&qr=open', 'Cash In: scan QR, agent enters amount'], ['co-flow.html?f=ci-qr&qr=invalid', 'Cash In: invalid QR'],
      ['co-flow.html?f=ci-msisdn', 'Cash In: mobile number'], ['co-flow.html?f=ci-voucher', 'Cash In: customer voucher'],
      ['co-qr.html', 'Cash Out: show my QR'], ['co-flow.html?f=co-voucher', 'Cash Out: customer voucher'], ['co-flow.html?f=co-nonreg', 'Cash Out: non-registered voucher']],
      '<b>Demo values</b>Vouchers: 6 digits. 000000 invalid · 111111 expired · 222222 used · 333333 customer short (withdraw).<br>Cash Out voucher: last 3 digits = last 3 of the code.<br>Amount over 50,000: limit · 777: service down · 999: failed.'],
    ['Saving & Credit', /^(cr-|soon)/, [
      ['cr-menu.html?scene=first', 'First time: activate credit'], ['cr-menu.html?scene=active', 'Active, with a loan'], ['cr-menu.html?scene=noscore', 'No credit score'],
      ['cr-quick.html?scene=active', 'Quick Apply'], ['cr-offers.html?product=wc&scene=active', 'Working Capital Loan'], ['cr-companies.html?scene=active', 'Stock on Credit'],
      ['cr-home.html?show=loans&scene=active', 'Loans taken'], ['cr-loan.html?id=LN-48211&scene=active', 'Repay a loan'],
      ['cr-score.html?scene=active', 'Credit score'], ['cr-score-update.html?scene=active', 'Bank statement upload'], ['soon.html?back=cr-home.html&what=Driver%20Loan', 'Driver Loan: coming soon']],
      '<b>Bank offers</b><select id="flowBank" aria-label="Bank offers"><option value="awash">Awash Bank</option><option value="dashen">Dashen Bank</option><option value="cbe">Commercial Bank of Ethiopia</option><option value="coop">Cooperative Bank of Oromia</option><option value="all">All banks</option></select>Wrong PIN to test: 0000.'],
    ['Mekoya', /^mk-/, [
      ['mk-intro.html?scene=first', 'First activation'], ['mk-home.html?scene=empty', 'Activated, no advance used'], ['mk-home.html?scene=balance', 'Outstanding balance'],
      ['mk-deactivate.html?scene=empty', 'Deactivate'], ['mk-home.html?scene=inactive', 'Deactivated'], ['mk-not-eligible.html?scene=noteligible', 'Not eligible']]],
    ['Cash Sweep', /^cm-/, [
      ['cm-banks.html?scene=nobank', 'No bank linked'], ['cm-home.html?scene=first', 'First time'], ['cm-home.html?scene=active', 'Active sweep'], ['cm-setup.html?scene=active', 'Change the sweep'],
      ['cm-history.html?scene=active', 'Sweep history'], ['cm-banks.html?scene=active', 'Bank accounts'], ['cm-not-eligible.html?scene=noteligible', 'Not eligible']]],
    ['Distribute Float', /^df-/, [['df-store.html', 'Option 2: store number (default)'], ['df-form.html', 'Option 1: sender and business number']]],
    ['Collect Balance', /^collect\./, [['collect.html', 'Collect Balance']]],
    ['Payment Notifications', /^pn-/, [
      ['pn-home.html', 'Employees'], ['pn-add.html', 'Add employee'], ['pn-preview.html', 'What each person receives'], ['pn-activity.html', 'Activity log'], ['pn-help.html', 'Help and support']]],
    ['Loyalty points', /^([89]|1[4-9](_1)?|2\d)\./, [['8.html', 'Points and rewards'], ['9.html', 'Redeem rewards'], ['20.html', 'Points history']]],
    ['Account', /^(op-|pin)/, [
      ['op-list.html', 'Operators'], ['op-add.html', 'Add operator'], ['pin.html?mode=change', 'Change PIN'], ['pin.html?mode=forgot', 'Forgot PIN'], ['pin.html?mode=unlock', 'Unlock PIN']]]
  ];

  /* The flow on show: the link used last while its pages are open, else the
     link for this address, else only the group this page belongs to. */
  function current() {
    var page = location.pathname.split('/').pop() || 'index.html', here = page + location.search, last = null, exact = null, own = -1;
    var used = ''; try { used = sessionStorage.getItem('flow_on') || ''; } catch (e) {}
    FLOWS.forEach(function (g, i) {
      if (own < 0 && g[1].test(page)) own = i;
      g[2].forEach(function (f) {
        if (f[0] === used) last = { g: i, f: f, page: f[0].split('?')[0] };
        if (!exact && f[0] === here) exact = { g: i, f: f };
      });
    });
    if (last && (last.page === page || (FLOWS[last.g][1].test(page) && (!exact || /reward=1/.test(used))))) return last;
    return exact || { g: own, f: null };
  }

  function show() {
    var on = current(), el = document.createElement('aside'), css = document.createElement('style');
    css.textContent = '#flowBar{position:fixed;left:20px;top:50%;transform:translateY(-50%);z-index:1000;box-sizing:border-box;width:256px;max-height:94vh;overflow:hidden auto;scrollbar-width:thin;scrollbar-color:#cfd4d8 transparent;padding:0 12px 14px;border-radius:18px;background:#fff;box-shadow:0 18px 40px rgba(0,0,0,.25);font:400 12.5px/1.35 Switzer,Inter,sans-serif;letter-spacing:0;color:#16181d;text-align:left}' +
      '#flowBar *{box-sizing:border-box;font-family:inherit}' +
      '#flowBar .fb-top{position:sticky;top:0;z-index:1;padding:14px 0 8px;background:#fff}' +
      '#flowBar .fb-t{margin:0 0 6px;font-size:12px;font-weight:700;color:#5f6671}' +
      '#flowBar .fb-sw{display:flex;flex-wrap:wrap;gap:2px;padding:3px;border-radius:12px;background:#eff1f2}' +
      '#flowBar .fb-sw button{flex:1 1 40%;height:34px;padding:0 8px;border:0;border-radius:9px;background:none;font-size:12px;font-weight:700;color:#3d434c;cursor:pointer;white-space:nowrap}' +
      '#flowBar .fb-sw button.on{background:#dd383a;color:#fff}' +
      '#flowBar summary{display:flex;align-items:center;justify-content:space-between;min-height:34px;padding:0 10px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;list-style:none}' +
      '#flowBar summary::-webkit-details-marker{display:none}' +
      '#flowBar summary:after{content:"";width:7px;height:7px;margin-right:3px;border:solid #8a919b;border-width:0 2px 2px 0;transform:rotate(45deg) translate(-2px,-2px)}' +
      '#flowBar details[open]>summary:after{transform:rotate(225deg) translate(-2px,-2px)}' +
      '#flowBar summary:hover,#flowBar a:hover{background:#f3f4f6}' +
      '#flowBar details[open]{padding-bottom:6px}' +
      '#flowBar a{display:block;margin:0;padding:7px 10px 7px 20px;border-radius:10px;font-size:12.5px;font-weight:500;color:#3d434c;text-decoration:none}' +
      '#flowBar a.on{background:#e9f6ea;font-weight:700;color:#176b22}' +
      '#flowBar :focus-visible{outline:2px solid #2ea836;outline-offset:-2px}' +
      '#flowBar .fb-n{margin:6px 0 2px;padding:10px;border-radius:10px;background:#f7f8fa;font-size:11.5px;line-height:1.5;color:#4b5563}#flowBar .fb-n b{display:block;color:#16181d}' +
      '#flowBar select{width:100%;height:34px;margin:4px 0 6px;padding:0 8px;border:1px solid #d9dee0;border-radius:9px;background:#fff;font-size:12.5px;font-weight:600;color:#16181d}' +
      '#flowBar .fb-r{width:100%;height:36px;margin-top:10px;border:1px solid #d9dee0;border-radius:10px;background:#fff;font-size:12px;font-weight:700;color:#5f6671;cursor:pointer}' +
      '@media (max-width:960px){#flowBar{display:none}}';
    document.head.appendChild(css);
    el.id = 'flowBar'; el.setAttribute('aria-label', 'All flows');
    el.innerHTML = '<div class="fb-top"><div class="fb-t" id="fbSw">Switch the reward game to</div><div class="fb-sw" role="group" aria-labelledby="fbSw">' + Object.keys(GAMES).map(function (k) {
      return '<button type="button" data-game="' + k + '" aria-pressed="' + (k === game) + '"' + (k === game ? ' class="on"' : '') + '>' + GAMES[k][0] + '</button>';
    }).join('') + '</div></div>' + FLOWS.map(function (g, i) {
      return '<details name="flowBar"' + (i === on.g ? ' open' : '') + '><summary>' + g[0].replace('&', '&amp;') + '</summary>' + g[2].map(function (f) {
        return '<a href="' + f[0].replace(/&/g, '&amp;') + '" referrerpolicy="no-referrer"' + (f[2] ? ' target="_blank"' : '') + (f === on.f ? ' class="on" aria-current="true"' : '') + '>' + f[1] + '</a>';
      }).join('') + (g[3] ? '<div class="fb-n">' + g[3] + '</div>' : '') + '</details>';
    }).join('') + '<button type="button" class="fb-r">Reset demo data</button>';
    /* on <html>: body is the phone and clips what is in it */
    document.documentElement.appendChild(el);

    function use(href) { try { sessionStorage.setItem('flow_on', href); } catch (e) {} }
    el.addEventListener('click', function (e) {
      var a = e.target.closest('a'), b = e.target.closest('[data-game]');
      if (a && !a.target) use(a.getAttribute('href'));
      /* the new game, from the start of the day, so it can be played at once */
      if (b) { use('index.html?gift=day'); location.href = 'index.html?use=' + b.dataset.game + '&gift=day'; }
    });
    var bank = el.querySelector('#flowBank');
    try { bank.value = sessionStorage.getItem('cr_bank') || 'awash'; } catch (e) {}
    bank.onchange = function () { use('cr-menu.html?scene=active'); location.href = 'cr-menu.html?scene=active&banks=' + bank.value; };
    el.querySelector('.fb-r').onclick = function () {
      ['tx_state_v1', 'co_state_v1', 'cr_state_v3', 'cr_req', 'mekoya_state_v1', 'cm_state_v3', 'cm_draft_v3', 'cm_hist_range', 'df_draft_v1', 'df_last_v1', 'pn_state_v1'].forEach(function (k) { sessionStorage.removeItem(k); });
      localStorage.removeItem('gift_state_v2'); location.reload();
    };
    var cur = el.querySelector('a.on') || el.querySelector('details[open]');
    if (cur) el.scrollTop = cur.offsetTop - el.clientHeight / 2;
  }
  /* Floating info button, bottom right: the demo values of the page (.demo-note).
     Beside the phone on a computer, just above the page's buttons on a phone. */
  function info() {
    var css = document.createElement('style'), el = document.createElement('div'), seen = null;
    css.textContent = '#demoInfo{position:fixed;right:8px;bottom:24px;z-index:1001;font-family:Switzer,Inter,system-ui,sans-serif}#demoInfo[hidden],body.sheet-open~#demoInfo{display:none}' +
      '#demoInfo *{box-sizing:border-box;font-family:inherit}' +
      '#demoInfo button{display:flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:#fff;color:#dd383a;box-shadow:0 6px 20px rgba(15,23,42,.24);cursor:pointer}' +
      '#demoInfo svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}' +
      '#demoInfo button:focus-visible{outline:3px solid #2ea836;outline-offset:2px}' +
      '#demoInfo .di-p{position:absolute;right:0;bottom:54px;width:250px;padding:13px 15px;border-radius:14px;background:#fff;box-shadow:0 10px 30px rgba(15,23,42,.26);font-size:13px;line-height:1.5;color:#3d434c}#demoInfo .di-p[hidden]{display:none}' +
      '#demoInfo b{display:block;margin-bottom:4px;color:#16181d}#demoInfo p{margin:0}#demoInfo p+p{margin-top:6px}' +
      '@media (min-width:700px){#demoInfo{right:24px}}@media (max-width:500px){#demoInfo{right:16px}}';
    document.head.appendChild(css);
    el.id = 'demoInfo'; el.hidden = true;
    el.innerHTML = '<div class="di-p" id="demoInfoP" role="status" hidden></div><button type="button" aria-label="Demo values" aria-expanded="false" aria-controls="demoInfoP"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5M12 7.6v.1"/></svg></button>';
    document.documentElement.appendChild(el);
    var p = el.firstChild, b = el.lastChild;
    function open(on) { p.hidden = !on; b.setAttribute('aria-expanded', on); }
    function read() {
      var notes = [].map.call(document.querySelectorAll('.demo-note'), function (n) { return n.textContent; }), foot = document.querySelector('.footer');
      el.style.bottom = innerWidth <= 500 && foot && foot.offsetHeight ? Math.round(innerHeight - foot.getBoundingClientRect().top + 12) + 'px' : '';
      if (notes.join() === seen) return;
      seen = notes.join(); el.hidden = !notes.length; open(false);
      p.innerHTML = '<b>Demo values</b>'; notes.forEach(function (t) { p.appendChild(document.createElement('p')).textContent = t; });
    }
    b.onclick = function () { open(p.hidden); };
    document.addEventListener('click', function (e) { if (!el.contains(e.target)) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });
    var due = 0;
    function later() { if (!due) due = requestAnimationFrame(function () { due = 0; read(); }); }
    addEventListener('resize', later);
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden'] });
    read();
  }
  function start() { show(); info(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
