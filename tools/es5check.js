/*
 * tools/es5check.js — REV 01 — 06/12/2026
 * ES5 syntax gate for src/*.gs and the inline <script> blocks in src/*.html.
 * Also fails if a .html file contains a literal "//" (GAS HtmlService strips it).
 * Usage: node tools/es5check.js        (exit 1 on any failure)
 */
var fs = require('fs'), path = require('path'), acorn = require('acorn');
var dir = path.join(__dirname, '..', 'src'), bad = 0;
fs.readdirSync(dir).forEach(function (f) {
  var p = path.join(dir, f), src = fs.readFileSync(p, 'utf8');
  if (!src.trim()) { console.log('EMPTY  ' + f); bad++; return; }
  var chunks = [];
  if (/\.gs$/.test(f)) chunks.push({ code: src, line: 1 });
  if (/\.html$/.test(f)) {
    src.split('\n').forEach(function (l, i) {
      if (l.indexOf('//') !== -1) { console.log('SLASH  ' + f + ':' + (i + 1) + '  ' + l.trim().slice(0, 80)); bad++; }
    });
    var re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g, m;
    while ((m = re.exec(src))) {
      chunks.push({ code: m[1].replace(/<\?[\s\S]*?\?>/g, 'null'), line: src.slice(0, m.index).split('\n').length });
    }
  }
  chunks.forEach(function (c) {
    try { acorn.parse(c.code, { ecmaVersion: 5, sourceType: 'script' }); }
    catch (e) { console.log('ES5    ' + f + ':' + (c.line + e.loc.line - 1) + '  ' + e.message); bad++; }
  });
});
console.log(bad ? 'FAIL (' + bad + ')' : 'ES5 OK');
process.exit(bad ? 1 : 0);
