// ═══════════════════════════════════════════════════════
// FILE    : EventLog.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 06/12/2026 08:20
// AUTHOR  : tp
// SUMMARY : Append-only audit trail (EVENT_LOG). Every mutation and every
//           login writes one row. Never throws — an audit failure is logged
//           to console but must not break the user's action.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:20 | Initial creation
// ═══════════════════════════════════════════════════════

/**
 * logEvent_(actorUserId, action, entity, entityId, detail)
 * detail: string or object (stored as JSON, truncated to 2,000 chars).
 */
function logEvent_(actor, action, entity, entityId, detail) {
  try {
    var d = detail == null ? '' : (typeof detail === 'string' ? detail : JSON.stringify(detail));
    if (d.length > 2000) d = d.slice(0, 2000) + '…';
    appendRows_('EVENT_LOG', [rowFrom_('EVENT_LOG', {
      ts: nowIso_(), actor_user_id: actor || '', action: action, entity: entity || '',
      entity_id: entityId || '', detail: d
    })]);
  } catch (e) {
    console.error('logEvent_ failed: ' + action + ' ' + (e && e.name));
  }
}
