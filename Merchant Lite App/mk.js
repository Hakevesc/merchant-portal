/* Mekoya Airtime Advance prototype state and shared helpers. */
window.MK = (function () {
  'use strict';
  var KEY = 'mekoya_state_v1';
  function fresh() { return { eligible: true, onboarded: false, active: false, outstanding: 0, graceUntil: '', dueDate: '' }; }
  function load() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (saved && typeof saved === 'object') return Object.assign(fresh(), saved);
    } catch (e) {}
    return fresh();
  }
  var state = load();
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function setDates() {
    var now = new Date(); now.setHours(0, 0, 0, 0);
    var grace = new Date(now); grace.setDate(grace.getDate() + 2);
    var due = new Date(now); due.setDate(due.getDate() + 7);
    state.graceUntil = grace.toISOString(); state.dueDate = due.toISOString();
  }
  function activate() {
    state.onboarded = true; state.active = true; state.outstanding = 0;
    state.graceUntil = ''; state.dueDate = ''; save();
  }
  function useAdvance() {
    if (!state.active || state.outstanding > 0) return;
    state.outstanding = 75; setDates(); save();
  }
  function formatDate(value) {
    if (!value) return 'N/A';
    var d = new Date(value);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  }
  function money(value) { return Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function goBack(fallback) { if (history.length > 1) history.back(); else location.href = fallback; }
  var SCENARIOS = {
    first: fresh,
    empty: function () { return Object.assign(fresh(), { onboarded: true, active: true }); },
    balance: function () { return Object.assign(fresh(), { onboarded: true, active: true, outstanding: 75 }); },
    inactive: function () { return Object.assign(fresh(), { onboarded: true }); },
    noteligible: function () { return Object.assign(fresh(), { eligible: false }); }
  };
  /* a sidebar link starts its flow with the right demo data: ?scene=first */
  (function () {
    var q = new URLSearchParams(location.search), name = q.get('scene');
    if (!/\/mk-/.test(location.pathname) || !Object.prototype.hasOwnProperty.call(SCENARIOS, name)) return;
    var fresh = SCENARIOS[name]();
    Object.keys(state).forEach(function (k) { delete state[k]; });
    Object.assign(state, fresh); save();
    if (state.outstanding) { setDates(); save(); }
    q.delete('scene'); q = q.toString();
    try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '')); } catch (e) {}
  })();
  return { key: KEY, state: state, save: save, fresh: fresh, activate: activate, useAdvance: useAdvance, formatDate: formatDate, money: money, goBack: goBack };
})();
