// ═══════════════════════════════════════════════════════
// FILE    : Main.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 06/12/2026 08:05
// AUTHOR  : tp
// SUMMARY : doGet router. Rev 01 = first-deploy skeleton (?page=ping only)
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:05 | Initial creation (ping only, to mint pinned deployment)
// ═══════════════════════════════════════════════════════

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.page === 'ping') {
    return ContentService.createTextOutput(JSON.stringify({ ok: true, data: { app: 'PhotoRpt', rev: 'Main.gs@01' } }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return HtmlService.createHtmlOutput('PhotoRpt').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
