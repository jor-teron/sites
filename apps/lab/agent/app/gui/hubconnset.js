/* Agent — app/gui/hubconnset.js: Settings → Built-in Hub Connectors panel (#hubConnBox, AG48, AG49). HR.hubConnSet.
   Controls Hub Local OPFS read/write toggles and Hub Relay Fetch settings via HR.hubConn. */
HR.hubConnSet = (function () {
  function $(id) { return document.getElementById(id); }
  function paint() {
    if (!HR.hubConn) return;
    var st = HR.hubConn.status();
    var opfsBtn = $('hcLocalOpfs'), wrBtn = $('hcLocalWrite'), wrRow = $('hcLocalWriteRow');
    var rfBtn = $('hcRelayFetch'), rfBox = $('hcRelayBox');
    var rfUrl = $('hcRelayUrl'), rfTok = $('hcRelayTok'), stat = $('hcStat');
    if (opfsBtn) { opfsBtn.setAttribute('aria-checked', st.localOpfs ? 'true' : 'false'); opfsBtn.disabled = !st.hasOpfs; }
    if (wrRow) wrRow.hidden = !st.localOpfs || !st.hasOpfs;
    if (wrBtn) wrBtn.setAttribute('aria-checked', st.localWrite ? 'true' : 'false');
    if (rfBtn) rfBtn.setAttribute('aria-checked', st.relayFetch ? 'true' : 'false');
    if (rfBox) rfBox.hidden = !st.relayFetch;
    if (rfUrl && rfUrl.value !== st.relayUrl) rfUrl.value = st.relayUrl;
    if (rfTok && !rfTok.value && st.hasRelayToken) rfTok.placeholder = 'Saved (type to replace)';
    if (stat) stat.textContent = st.hasOpfs ? (HR.hubConn.promptSummary() || 'Off by default. Toggle on to expose Hub Local OPFS or RL1 Relay Fetch tools.') : 'Hub Local OPFS is unavailable in this browser.';
  }
  function init() {
    if (!HR.hubConn) return;
    var opfsBtn = $('hcLocalOpfs'), wrBtn = $('hcLocalWrite');
    var rfBtn = $('hcRelayFetch'), rfUrl = $('hcRelayUrl'), rfTok = $('hcRelayTok');
    if (opfsBtn) opfsBtn.onclick = function () { HR.hubConn.save({ localOpfs: !HR.hubConn.status().localOpfs }); paint(); };
    if (wrBtn) wrBtn.onclick = function () { HR.hubConn.save({ localWrite: !HR.hubConn.status().localWrite }); paint(); };
    if (rfBtn) rfBtn.onclick = function () { HR.hubConn.save({ relayFetch: !HR.hubConn.status().relayFetch }); paint(); };
    if (rfUrl) rfUrl.oninput = function () { HR.hubConn.save({ relayUrl: rfUrl.value }); paint(); };
    if (rfTok) rfTok.oninput = function () { HR.hubConn.save({ relayToken: rfTok.value }); paint(); };
    paint();
  }
  return { init: init, paint: paint };
})();
