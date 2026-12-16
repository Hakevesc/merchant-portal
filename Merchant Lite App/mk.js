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
  function demoPanel() {
    if (document.getElementById('mkDemo') || window.innerWidth <= 900) return;
    var panel = document.createElement('aside');
    panel.id = 'mkDemo'; panel.className = 'demo-panel mk-demo';
    panel.innerHTML = '<div class="dp-title">Mekoya screens</div>' +
      [['first', '1', 'First activation', 'Start the introduction'], ['empty', '2', 'Activated', 'No advance in use'], ['balance', '3', 'Outstanding balance', '75 ETB to repay'], ['inactive', '4', 'Deactivated', 'Reactivate Mekoya'], ['noteligible', '5', 'Not eligible', 'Merchant is not eligible for Mekoya']].map(function (x) {
        return '<button class="dp-flow" data-mk-scenario="' + x[0] + '"><span class="dp-num">' + x[1] + '</span><span><b>' + x[2] + '</b><small>' + x[3] + '</small></span></button>';
      }).join('') + '<div class="dp-note">Switch between the screens shown in the design.</div>';
    document.documentElement.appendChild(panel);
    panel.querySelectorAll('[data-mk-scenario]').forEach(function (button) {
      button.onclick = function () {
        var scenario = button.dataset.mkScenario;
        if (scenario === 'first') { state = fresh(); save(); location.href = 'mk-intro.html'; return; }
        if (scenario === 'noteligible') { state = fresh(); state.eligible = false; save(); location.href = 'mk-not-eligible.html'; return; }
        state.eligible = true;
        state.onboarded = true;
        if (scenario === 'empty') { state.active = true; state.outstanding = 0; state.graceUntil = ''; state.dueDate = ''; }
        if (scenario === 'balance') { state.active = true; state.outstanding = 75; setDates(); }
        if (scenario === 'inactive') { state.active = false; state.outstanding = 0; state.graceUntil = ''; state.dueDate = ''; }
        save(); location.href = 'mk-home.html';
      };
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demoPanel); else demoPanel();
  return { key: KEY, state: state, save: save, fresh: fresh, activate: activate, useAdvance: useAdvance, formatDate: formatDate, money: money, goBack: goBack };
})();
