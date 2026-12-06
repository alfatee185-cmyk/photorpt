// ═══════════════════════════════════════════════════════
// FILE    : Main.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 03
// DATE    : 06/12/2026 08:12
// AUTHOR  : tp
// SUMMARY : doGet router (spec §3, docs/contracts/day1-interface): ping,
//           OAuth callback, QR landing, vendor invite, default app shell.
//           include_() for HTML partials, renderApp_(boot).
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:05 | Initial creation (ping only, to mint pinned deployment)
// Rev 02 | 06/12/2026 08:11 | Full router + include() + renderApp_(boot); ping adds ts
// Rev 03 | 06/12/2026 08:12 | Invite URL param c -> co (c is reserved by GAS);
//        |                  | include -> include_ (not callable from the client)
// ═══════════════════════════════════════════════════════

function doGet(e) {
  var p = (e && e.parameter) || {};

  if (p.page === 'ping') {
    return ContentService.createTextOutput(JSON.stringify({ ok: true,
      data: { app: 'PhotoRpt', ts: nowIso_(), rev: 'Main.gs@03' } }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (p.state && (p.code || p.error)) {
    try {
      var res = handleOAuthCallback_(p);
      return renderApp_({ token: res.token, user: res.user, pending: res.pending });
    } catch (err) {
      return renderApp_({ login_error: loginError_(err) });
    }
  }

  if (p.r && p.q) return renderApp_({ pending: cleanPending_({ r: p.r, q: p.q }) });

  /* URL param is co: Apps Script reserves c and sid. Internal name stays c. */
  if (p.page === 'join' && p.co && p.k) return renderApp_({ pending: cleanPending_({ c: p.co, k: p.k }) });

  return renderApp_({});
}

/** Client-safe name for a failed OAuth callback; anything unexpected is logged. */
function loginError_(e) {
  var name = (e && e.name) || '';
  if (name === 'LoginExpired' || name === 'LoginCancelled' || name === 'LoginFailed') {
    console.warn('login ' + name + ' ' + (e.detail || ''));
    return name;
  }
  /* Query strings are cut: a fetch error can quote a URL that carries an id_token. */
  console.error('doGet callback ' + String(e && e.stack ? e.stack : e).replace(/\?\S*/g, '?...'));
  return 'ServerError';
}

/** HtmlService partial, used from App.html as include_('Name'). */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** App shell with the boot object (all keys always present). */
function renderApp_(boot) {
  var t = HtmlService.createTemplateFromFile('App');
  t.bootJson = scriptJson_({
    exec_url: prop_('EXEC_URL'),
    token: boot.token || '',
    user: boot.user || null,
    pending: boot.pending || {},
    login_error: boot.login_error || ''
  });
  return t.evaluate()
    .setTitle('PhotoRpt')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}
