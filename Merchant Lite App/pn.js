/* Payment Notifications: the merchant owner chooses employees who get an
   SMS for every payment (PRD "Add Payment Notifications and Employees").
   Prototype state lives in sessionStorage. */
window.PN = (function () {
  var KEY = 'pn_state_v1', MAX = 30;
  var MERCHANT = { name: 'London Cafe', short: '344100' };

  function iso(daysAgo, h, m) { var d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h || 9, m || 0, 0, 0); return d.toISOString(); }
  function seed() {
    return {
      enabled: true,
      employees: [
        { id: 'E1', msisdn: '0799102457', name: 'Abeba Kebede', status: 'active', added: iso(40), notifs: 312, last: iso(0, 11, 42) },
        { id: 'E2', msisdn: '0799145783', name: 'Dawit Alemu', status: 'active', added: iso(31), notifs: 208, last: iso(0, 10, 5) },
        { id: 'E3', msisdn: '0712839940', name: 'Hana Tesfaye', status: 'inactive', added: iso(22), notifs: 64, last: iso(9, 17, 20) },
        { id: 'E4', msisdn: '0723329828', name: 'Samuel Girma', status: 'active', added: iso(6), notifs: 41, last: iso(1, 19, 12) }
      ],
      log: [
        { at: iso(6, 14, 3), what: 'Added', who: 'Samuel Girma', msisdn: '0723329828' },
        { at: iso(9, 18, 0), what: 'Deactivated', who: 'Hana Tesfaye', msisdn: '0712839940' },
        { at: iso(22, 10, 30), what: 'Added', who: 'Hana Tesfaye', msisdn: '0712839940' },
        { at: iso(31, 9, 12), what: 'Added', who: 'Dawit Alemu', msisdn: '0799145783' },
        { at: iso(40, 8, 45), what: 'Added', who: 'Abeba Kebede', msisdn: '0799102457' }
      ]
    };
  }
  function load() { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s) return s; } catch (e) {} return seed(); }
  var state = load();
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  /* Numbers the M-PESA lookup knows (prototype). 0700000000 is not on M-PESA. */
  var NAMES = ['Meron Assefa', 'Yonas Bekele', 'Selam Haile', 'Tigist Worku', 'Biruk Tadesse', 'Liya Mekonnen', 'Kalkidan Abebe', 'Natnael Getachew'];
  function lookup(msisdn) {
    if (msisdn === '0700000000') return null;
    var n = 0; for (var i = 0; i < msisdn.length; i++) n += +msisdn[i] * (i + 1);
    return NAMES[n % NAMES.length];
  }
  /* Ethiopian mobile: 10 digits starting 07 (Safaricom) or 09. */
  function validNumber(m) { return /^0[79]\d{8}$/.test(m); }
  function fmtMsisdn(m) { return m.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'); }
  function mask(m) { return m.slice(0, 4) + ' *** ' + m.slice(-3); }

  function list() { return state.employees.filter(function (e) { return e.status !== 'removed'; }); }
  function counted() { return list().length; }
  function find(id) { return state.employees.filter(function (e) { return e.id === id; })[0] || null; }
  function byNumber(m) { return list().filter(function (e) { return e.msisdn === m; })[0] || null; }
  function audit(what, e) { state.log.unshift({ at: new Date().toISOString(), what: what, who: e.name, msisdn: e.msisdn }); }

  function add(msisdn, name) {
    var e = { id: 'E' + Date.now(), msisdn: msisdn, name: name, status: 'active', added: new Date().toISOString(), notifs: 0, last: null };
    state.employees.unshift(e); audit('Added', e); save(); return e;
  }
  function setStatus(id, status) {
    var e = find(id); if (!e) return null;
    e.status = status; audit(status === 'active' ? 'Activated' : status === 'inactive' ? 'Deactivated' : 'Removed', e); save(); return e;
  }
  function setEnabled(on) { state.enabled = on; state.log.unshift({ at: new Date().toISOString(), what: on ? 'Turned on employee alerts' : 'Turned off employee alerts' }); save(); }

  var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateLabel(d) { d = new Date(d); return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear(); }
  function timeLabel(d) { d = new Date(d); var h = d.getHours(); return (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function ago(d) {
    if (!d) return 'No alerts yet';
    var days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
    return days === 0 ? 'Today, ' + timeLabel(d) : days === 1 ? 'Yesterday, ' + timeLabel(d) : dateLabel(d);
  }
  function initials(n) { return n.split(' ').map(function (p) { return p[0]; }).join('').slice(0, 2).toUpperCase(); }
  var STATUS = { active: ['ok', 'Active'], inactive: ['idle', 'Inactive'], pending: ['warn', 'Pending'] };
  function pill(s) { var p = STATUS[s] || ['idle', s]; return '<span class="pill ' + p[0] + '">' + p[1] + '</span>'; }

  /* What each person receives (PRD 7.3): the employee copy never shows the
     customer's details or the merchant balance. */
  function sms(kind, amount) {
    var a = 'ETB ' + CM.money(amount || 1500), d = dateLabel(new Date()), t = timeLabel(new Date()), ref = 'TXN8K2L9QW4';
    if (kind === 'owner') return 'Dear Merchant, you have received ' + a + ' from ABEBE TADESSE 0911223344 on ' + d + ' at ' + t + '. Transaction number ' + ref + '. Your new Merchant balance is ETB 24,605.00';
    if (kind === 'employee') return 'Dear Merchant, you have received ' + a + ' from AB*** 09******44 on ' + d + ' at ' + t + '. Transaction number ' + ref + '.';
    return 'You have successfully paid ' + a + ' to ' + MERCHANT.name + '. Transaction ID: ' + ref + '. Date: ' + d + ' ' + t + '. Thank you for using M-PESA.';
  }

  return {
    state: state, save: save, MAX: MAX, MERCHANT: MERCHANT, lookup: lookup, validNumber: validNumber, fmtMsisdn: fmtMsisdn, mask: mask,
    list: list, counted: counted, find: find, byNumber: byNumber, add: add, setStatus: setStatus, setEnabled: setEnabled,
    dateLabel: dateLabel, timeLabel: timeLabel, ago: ago, initials: initials, pill: pill, sms: sms,
    reset: function () { sessionStorage.removeItem(KEY); }
  };
})();
