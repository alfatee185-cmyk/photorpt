// ═══════════════════════════════════════════════════════
// FILE    : Masters.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 07/12/2026 09:30
// AUTHOR  : tp
// SUMMARY : MASTER_LOC / MASTER_PKG seed data and reads, masterList, and the
//           discipline → report-number code map. runSetup seeds a master tab
//           only while it has no data rows; after that the sheet is the truth.
//           Sources (read 07/12/2026): pipebook-service (.claude/CLAUDE.md
//           site list and test-section chainages), sitelog (Taxonomy.gs
//           WORK_TAXONOMY_SEED_ROWS, LocationResolver.gs site aliases).
//           Only values stated there are seeded; unknown KP stays blank.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 07/12/2026 09:30 | T12: initial creation
// ═══════════════════════════════════════════════════════

/* ======================= seed data ======================= */

/** [loc_code, loc_type, kp_m, name, source] */
function seedLocRows_() {
  var rows = [], i, n;
  var PB = 'pipebook-service', SL = 'sitelog';
  /* Hydro test sites: the only chainages the repos state; BV / RA names from the site notes. */
  rows.push(['H1', 'H', 145500, 'Hydro test H1 (BV5.8)', PB]);
  rows.push(['H2', 'H', 174500, 'Hydro test H2', PB]);
  rows.push(['H3', 'H', 235600, 'Hydro test H3 (BV5.14)', PB]);
  rows.push(['H4', 'H', 280000, 'Hydro test H4 (BV5.17)', PB]);
  rows.push(['H5', 'H', 345408, 'Hydro test H5 (RA6)', PB]);
  for (n = 8; n <= 20; n++) rows.push(['BV5.' + n, 'BV', '', 'Block Valve 5.' + n + (n === 15 ? ' (WNMR)' : ''), PB]);
  rows.push(['RA6MX', 'BV', '', 'RA6 station', SL]);
  for (i = 1; i <= 19; i++) rows.push(['S' + (i < 10 ? '0' : '') + i, 'S', '', 'Sales Tap S' + (i < 10 ? '0' : '') + i, PB]);
  return rows;
}

/** [system_package (SiteLog work group), discipline, subgroup, 'activity|activity'] — all phases merged. */
function seedPkgGroups_() {
  return [
    ['Pipeline', 'Pipeline', 'Cover Depth Verification', 'Pipe Locator|Water Jet|Topographical Survey'],
    ['Pipeline', 'Pipeline', 'Pipe Preparation', 'P/L Section Cut'],
    ['Pipeline', 'Pipeline', 'NDT Inspection', 'NDT'],
    ['Pipeline', 'Pipeline', 'Valve Preparation', 'Drop Valve|Install Isolation Blind Flange|Exercise HOV / Ball Valve'],
    ['Pipeline', 'Pipeline', 'Sales Tap Preparation', 'Site Clearing|Survey|Install Sheet Pile|Open Trench|Exercise Valve'],
    ['Pipeline', 'Pipeline', 'Weld Tie-in Sections Back', 'Weld Tie-in Sections Back'],
    ['Pipeline', 'Pipeline', 'Wrap Underground Valve', 'Wrap Underground Valve'],
    ['Pipeline', 'Pipeline', 'Backfill', 'Backfill'],
    ['Pipeline', 'Pipeline', 'Reinstatement', 'Install Test Post & RoW Marker|Soil Filling / Improve Cover Depth|Improve Water Way|Improve Road|Fix 3rd Party Asset'],
    ['Pipeline', 'Pipeline', 'Permit', 'LRF'],
    ['Pipeline', 'Pipeline', 'Trenching', 'Sheet Pile Installation|Excavation'],
    ['Pipeline', 'Pipeline', '', 'MSDIL Check & Report'],
    ['Pipeline', 'Pipeline', 'Hydrostatic Test', 'P/L Section Cut|Drop Valve|Install Isolation Blind Flange|Exercise HOV / Ball Valve|Site Clearing|Survey|Install Sheet Pile|Open Trench|Exercise Valve|Filling Water|Up Pressure|Hold 24 Hrs|Release Water Down Pressure|Check Leak'],
    ['Pipeline', 'Pipeline', 'Bi-Di PIG & Gauge PIG', 'Bi-Di PIG & Gauge PIG'],
    ['Pipeline', 'Pipeline', 'Run UT PIG', 'Close Valves|Install PIG Launcher / Receiver|Function Test at Shop|Function Test (Pump/Pressure)|Launch UT PIG|Run UT PIG|Receive UT PIG'],
    ['Pipeline', 'Pipeline', 'De-watering', 'De-watering'],
    ['Pipeline', 'Pipeline', 'Pre-Dry using Foam PIG', 'Pre-Dry using Foam PIG'],
    ['Pipeline', 'Pipeline', 'Flush with N2 + Purge N2', 'Flush with N2 + Purge N2'],
    ['Pipeline', 'Pipeline', 'Final Dry & Moisture Check', 'Final Dry & Moisture Check'],
    ['Pipeline', 'Pipeline', 'Perform Valve Low Pressure Seat Test', 'Perform Valve Low Pressure Seat Test'],
    ['Pipeline', 'Pipeline', 'Tie-in with existing Pipeline', 'Tie-in with existing Pipeline'],
    ['Pipeline', 'Pipeline', 'Introduce Gas Into Pipeline (Gas-in)', 'Introduce Gas Into Pipeline (Gas-in)'],
    ['Pipeline', 'CP/AC', '', 'Installation Inspection|CIPs|DCVG|MSDIL Check & Report|Apply Heat Shrink Sleeve (HSS) & Holiday Test|CAD Weld|Install/Repair Cable to Test Post|Install Test Post|Install Anode|Install TRU|Adjust Current & Voltage|SAT|Interference Test|Polarization Check'],
    ['Pipeline', 'HSE', '', 'Safety Pre-start Meeting / Toolbox Talk|Site Safety Observation|PPE / Housekeeping Check|Incident / Near-Miss Report'],
    ['Station/Block Valve', 'Civil', 'Civil', 'Site Verification|Installation Inspection|Concrete Repair / Plastering'],
    ['Station/Block Valve', 'Civil', 'Structural', 'Site Verification|Installation Inspection|Concrete Repair / Plastering'],
    ['Station/Block Valve', 'Civil', 'Building & Architectural', 'Site Verification|Installation Inspection|Concrete Repair / Plastering'],
    ['Station/Block Valve', 'Civil', 'Foundations/Concrete', 'Site Verification|Installation Inspection|Concrete Repair / Plastering'],
    ['Station/Block Valve', 'Civil', 'Equipment in Buildings', 'Site Verification|Installation Inspection|Concrete Repair / Plastering|SAT'],
    ['Station/Block Valve', 'Civil', '', 'MSDIL Check & Report|Fix / Recover All Equipment & Instrument|Existing OEC Punch List Fix / Rectification'],
    ['Station/Block Valve', 'Mechanical & Piping', 'Mechanical', 'Welding|NDT|Fabricating|Installation Inspection|SAT'],
    ['Station/Block Valve', 'Mechanical & Piping', 'Piping', 'Welding|NDT|Fabricating|Installation Inspection|SAT'],
    ['Station/Block Valve', 'Mechanical & Piping', 'Valve/HOV', 'Welding|NDT|Fabricating|Installation Inspection|SAT'],
    ['Station/Block Valve', 'Mechanical & Piping', 'Painting', 'Welding|NDT|Fabricating|Installation Inspection|Surface Preparation|Coating Application|Painting Repair & Touch-up|SAT'],
    ['Station/Block Valve', 'Mechanical & Piping', 'Filter', 'Welding|NDT|Fabricating|Installation Inspection|SAT'],
    ['Station/Block Valve', 'Mechanical & Piping', 'PIG Launcher/Receiver', 'Welding|NDT|Fabricating|Installation Inspection|SAT'],
    ['Station/Block Valve', 'Mechanical & Piping', '', 'MSDIL Check & Report|Fix / Recover All Equipment & Instrument|Existing OEC Punch List Fix / Rectification'],
    ['Station/Block Valve', 'Mechanical & Piping', 'Valve Preparation', 'Drop Valve|Install Isolation Blind Flange|Exercise HOV / Ball Valve'],
    ['Station/Block Valve', 'Electrical', 'Grounding', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Electrical', 'Lightning', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Electrical', 'Transformer', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Electrical', 'Power Cable', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Electrical', 'MDB/DB/ACP', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Electrical', '', 'MSDIL Check & Report|Fix / Recover All Equipment & Instrument|Existing OEC Punch List Fix / Rectification'],
    ['Station/Block Valve', 'Telecom', 'UHF/Digital Radio', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'FOC/FOD', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'FOTE', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'IP Phone', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'CCTV', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'OB Light', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'LAN', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', 'SCADA/RTU', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Telecom', '', 'MSDIL Check & Report|Fix / Recover All Equipment & Instrument|Existing OEC Punch List Fix / Rectification'],
    ['Station/Block Valve', 'Instrumentation', 'Gauge', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'Transmitter', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'Flow Computer (FC)', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'Online Gas Chromatograph (OGC)', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'USM', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'FCV', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'SDV', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'Fire & Gas (F&G)', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'PSV', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'DCS', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'PLC', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', 'SIS', 'Installation Inspection|Loop Test|Resistance/Continuity Test|SAT|ISAT'],
    ['Station/Block Valve', 'Instrumentation', '', 'MSDIL Check & Report|Fix / Recover All Equipment & Instrument|Existing OEC Punch List Fix / Rectification|Function Test & Tuning'],
    ['Station/Block Valve', 'CP/AC', '', 'Installation Inspection|CIPs|DCVG|MSDIL Check & Report|Apply Heat Shrink Sleeve (HSS) & Holiday Test|CAD Weld|Install/Repair Cable to Test Post|Install Test Post|Install Anode|Install TRU|Adjust Current & Voltage|SAT|Interference Test|Polarization Check'],
    ['Station/Block Valve', 'HSE', '', 'Safety Pre-start Meeting / Toolbox Talk|Site Safety Observation|PPE / Housekeeping Check|Incident / Near-Miss Report']
  ];
}

/** Seed each master tab that has no data rows (called by runSetup). */
function seedMasters_(ss, log) {
  var loc = ss.getSheetByName('MASTER_LOC');
  if (loc.getLastRow() <= 1) {
    var lrows = seedLocRows_().map(function (r) {
      return rowFrom_('MASTER_LOC', { loc_code: r[0], loc_type: r[1], kp_m: r[2], name: r[3], source: r[4], active: 'TRUE' });
    });
    loc.getRange(2, 1, lrows.length, lrows[0].length).setValues(lrows);
    log.push('MASTER_LOC seeded ' + lrows.length);
  }
  var pkg = ss.getSheetByName('MASTER_PKG');
  if (pkg.getLastRow() <= 1) {
    var groups = seedPkgGroups_(), prows = [];
    for (var g = 0; g < groups.length; g++) {
      var acts = groups[g][3].split('|');
      for (var a = 0; a < acts.length; a++) {
        prows.push(rowFrom_('MASTER_PKG', { system_package: groups[g][0], discipline: groups[g][1],
          subgroup: groups[g][2], activity: acts[a], source: 'sitelog', active: 'TRUE' }));
      }
    }
    pkg.getRange(2, 1, prows.length, prows[0].length).setValues(prows);
    log.push('MASTER_PKG seeded ' + prows.length);
  }
}

/* ======================= reads ======================= */

function isActive_(v) { return String(v).toUpperCase() === 'TRUE'; }

/** Active MASTER_LOC rows as {loc_code, loc_type, kp_m, name}. Memoized per execution. */
function masterLocs_() {
  if (!masterLocs_._memo) {
    var t = readTab_('MASTER_LOC'), out = [];
    for (var i = 1; i < t.values.length; i++) {
      var r = objFrom_('MASTER_LOC', t.values[i]);
      if (!r.loc_code || !isActive_(r.active)) continue;
      out.push({ loc_code: unq_(r.loc_code), loc_type: String(r.loc_type), kp_m: r.kp_m, name: unq_(r.name) });
    }
    masterLocs_._memo = out;
  }
  return masterLocs_._memo;
}

/** Unique active {system_package, discipline} pairs, in sheet order. Memoized per execution. */
function masterPkgs_() {
  if (!masterPkgs_._memo) {
    var t = readTab_('MASTER_PKG'), out = [], seen = {};
    for (var i = 1; i < t.values.length; i++) {
      var r = objFrom_('MASTER_PKG', t.values[i]);
      if (!r.discipline || !isActive_(r.active)) continue;
      var p = { system_package: unq_(r.system_package), discipline: unq_(r.discipline) };
      var key = JSON.stringify([p.system_package, p.discipline]);
      if (seen[key]) continue;
      seen[key] = true;
      out.push(p);
    }
    masterPkgs_._memo = out;
  }
  return masterPkgs_._memo;
}

/** masterList(token, {}) → {locs, pkgs} for any ACTIVE user. */
function masterList(token, data) {
  return api_(token, null, function () {
    return { locs: masterLocs_(), pkgs: masterPkgs_() };
  });
}

/* ======================= discipline codes ======================= */

/** Discipline → the code used in the report number. Unknown → first 3 letters. */
function discCode_(discipline) {
  var map = { 'Pipeline': 'PIP', 'CP/AC': 'CPA', 'Civil': 'CIV', 'Mechanical': 'MEC', 'Mechanical & Piping': 'MEC',
    'Electrical': 'ELE', 'Telecom': 'TEL', 'Instrumentation': 'INS', 'HSE': 'HSE' };
  var d = String(discipline);
  if (map.hasOwnProperty(d)) return map[d];
  return d.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'GEN';
}
