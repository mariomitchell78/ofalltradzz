// Compares the screens in src/app with the paths the e2e run visited.
// Usage: node e2e/route-coverage.cjs [/tmp/e2e-routes.txt]
const fs = require('fs');
const path = require('path');
const visited = new Set(fs.readFileSync(process.argv[2] || '/tmp/e2e-routes.txt', 'utf8').split('\n').filter(Boolean));
const root = path.join(__dirname, '..', 'src', 'app');
const routes = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name.endsWith('.tsx') && !e.name.startsWith('_')) routes.push(path.relative(root, full).replace(/\.tsx$/, ''));
  }
})(root);
const toRegex = (r) => new RegExp('^/' + r.split('/').filter((s) => !/^\(.*\)$/.test(s)).map((s) => (s === 'index' ? '' : s.replace(/^\[.*\]$/, '[^/]+'))).join('/').replace(/\/$/, '') + '/?$');
const missed = routes.filter((r) => ![...visited].some((v) => toRegex(r).test(v)));
console.log(`${routes.length - missed.length}/${routes.length} screens reached by e2e`);
if (missed.length) console.log('Not reached:\n  ' + missed.sort().join('\n  '));
