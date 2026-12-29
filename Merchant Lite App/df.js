/* Distribute Float — shared demo data and state for the df-*.html screens.
   Loaded after cm.js, which supplies the icons, money formatting, sheets,
   toasts and the PDF receipt download. */
window.DF = (function () {
  var DRAFT_KEY = 'df_draft_v1', LAST_KEY = 'df_last_v1';

  /* Business numbers in the merchant's own organisation. Float can only
     move between these. */
  var ORG = {
    '701457843': { name: 'BETTY SHOP', balance: 42678.23 },
    '125216612': { name: 'BETTY SHOP 2', balance: 18240.5 },
    '125216634': { name: 'BETTY SHOP BOLE', balance: 9310 },
    '125216658': { name: 'BETTY SHOP PIASSA', balance: 27455.75 },
    /* Easy numbers for testing. */
    '123456789': { name: 'TEST SHOP ONE', balance: 50000 },
    '987654321': { name: 'TEST SHOP TWO', balance: 25000 }
  };

  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function lookup(number) { var n = digits(number); return ORG[n] ? { number: n, name: ORG[n].name, balance: ORG[n].balance } : null; }
  /* 701457843 -> "701 457 843" */
  function spaced(number) { return digits(number).replace(/(\d{3})(?=\d)/g, '$1 '); }
  function initials(name) {
    return String(name || '').split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w); })
      .slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase() || 'MA';
  }

  function read(key) { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function write(key, v) { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  /* Two versions of the form (the menus open df-store.html): df-form.html (sender and business number) and
     df-store.html (store number only, sent from the merchant's own business).
     A draft belongs to the form it was started on. */
  var STORE = 'df-store.html';
  function getDraft(form) {
    var d = read(DRAFT_KEY);
    if (d && (!form || (d.form || 'df-form.html') === form)) return d;
    return { form: form, sender: '', receiver: '', amount: '', description: '' };
  }
  function saveDraft(d) { write(DRAFT_KEY, d); }

  /* What's wrong with a draft, by field; empty when it can be sent. */
  function problems(d) {
    var store = d.form === STORE, p = {}, s = lookup(d.sender), r = lookup(d.receiver), amt = +d.amount;
    if (!digits(d.sender)) p.sender = 'required';
    else if (!s) p.sender = 'This business number is not in your organisation.';
    if (!digits(d.receiver)) p.receiver = 'required';
    else if (!r) p.receiver = store ? 'No store found with this number.' : 'This business number is not in your organisation.';
    else if (s && r.number === s.number) p.receiver = store ? 'This is your own store. Enter another store number.' : 'Choose a different business number from the sender.';
    if (!(amt > 0)) p.amount = 'required';
    else if (store && amt < 1) p.amount = 'Minimum amount is 1 ETB.';
    else if (s && amt > s.balance) p.amount = store ? 'Amount is more than your working account balance.' : 'Amount is more than the sender’s working account balance.';
    return p;
  }

  /* Record the completed transfer for the success screen and receipt. */
  function complete(d) {
    var now = new Date(), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var h = now.getHours(), id = '';
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (var i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
    var s = lookup(d.sender), r = lookup(d.receiver);
    var last = {
      form: d.form,
      sender: s, receiver: r, amount: +d.amount, description: d.description || 'DISTRIBUTE FLOAT',
      ref: '2' + id.slice(1), date: now.getDate() + ' ' + M[now.getMonth()] + ' ' + now.getFullYear(),
      time: (h % 12 || 12) + ':' + String(now.getMinutes()).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM')
    };
    write(LAST_KEY, last);
    try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) {}
    return last;
  }
  function last() { return read(LAST_KEY); }

  /* The merchant's own business, the default sender. */
  var HOME = '701457843';

  /* Enter PIN: the keypad panel (the fingerprint key stands in for biometric approval).
     Prototype: any four digits except 0000 are accepted. */
  var FINGER = '<svg viewBox="0 0 24 24"><path d="M12 11v3a6 6 0 0 1-1.2 3.6M8.5 9.5A4 4 0 0 1 16 11v2M6.2 7.5A7 7 0 0 1 19 11v1.5M5 12.5V11a7 7 0 0 1 .4-2.3M9 20.3A9 9 0 0 0 12 14v-3M15.5 19.5c.3-.9.5-1.9.5-3"/></svg>';
  function askPin(onOk) {
    var el = document.getElementById('pinSheet'), pin = '';
    if (!el) { el = document.createElement('div'); el.id = 'pinSheet'; el.className = 'sheet pin-sheet'; document.body.appendChild(el); }
    el.innerHTML = '<div class="ps-title">Enter PIN</div><div class="ps-sub">Confirm transaction by entering your PIN</div>' +
      '<div class="pin-dots" id="pinDots"><i></i><i></i><i></i><i></i></div><div class="pin-error" id="pinError" aria-live="polite"></div><div class="keypad" id="keypad">' +
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'].map(function (k) {
        var label = k === 'del' ? 'Delete' : k === 'bio' ? 'Use fingerprint' : k;
        return '<button type="button" data-k="' + k + '"' + (k === 'bio' ? ' class="bio"' : '') + ' aria-label="' + label + '">' + (k === 'del' ? CM.ICON.del : k === 'bio' ? FINGER : k) + '</button>';
      }).join('') + '</div>';
    function dots() { el.querySelectorAll('#pinDots i').forEach(function (x, i) { x.classList.toggle('fill', i < pin.length); }); }
    el.querySelectorAll('[data-k]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.k;
        if (pin.length === 4) return;
        el.querySelector('#pinError').textContent = '';
        pin = k === 'bio' ? '1111' : k === 'del' ? pin.slice(0, -1) : pin + k;
        dots();
        if (pin.length < 4) return;
        if (pin === '0000') { el.querySelector('#pinError').textContent = 'Incorrect PIN. Try again.'; setTimeout(function () { pin = ''; dots(); }, 250); return; }
        onOk();
      };
    });
    el.offsetWidth;   /* so the first opening slides up too */
    CM.openSheet('pinSheet');
  }

  return { ORG: ORG, askPin: askPin, HOME: HOME, STORE: STORE, digits: digits, lookup: lookup, spaced: spaced, initials: initials,
    getDraft: getDraft, saveDraft: saveDraft, problems: problems, complete: complete, last: last };
})();
