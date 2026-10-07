#!/usr/bin/env node
/* Adds a content hash to every local stylesheet/script reference in the site's
   HTML pages, e.g.  <link href="style.css">  ->  <link href="style.css?v=3fa9c1d2e0">

   Why: the site's own CSS/JS is served with a one-year cache (firebase.json) so
   returning visitors don't re-download it. That is only safe if the address
   changes whenever the file changes, and the hash is what changes it. Run
   automatically before every `firebase deploy` (hosting.predeploy), and safe to
   run by hand: it is idempotent and only rewrites a page when a hash changed.

   Usage: node scripts/version-assets.js            (from the project folder)
          node scripts/version-assets.js --check    (exit 1 if any page is out of date) */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SITE = path.join(__dirname, '..', 'elevatewebdesigns');
const CHECK_ONLY = process.argv.includes('--check');
const REF = /\b(href|src)="([^"#?:]+\.(?:css|js))(\?[^"]*)?"/g;

const hashOf = file => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);

let stale = 0;
for (const name of fs.readdirSync(SITE).filter(f => f.endsWith('.html'))) {
  const page = path.join(SITE, name);
  const before = fs.readFileSync(page, 'utf8');
  const after = before.replace(REF, (whole, attr, ref) => {
    if (ref.startsWith('//')) return whole;                       // protocol-relative = external
    const file = path.join(SITE, ref.startsWith('/') ? ref.slice(1) : ref);
    if (!fs.existsSync(file)) return whole;
    return `${attr}="${ref}?v=${hashOf(file)}"`;
  });
  if (after !== before) {
    stale++;
    if (!CHECK_ONLY) { fs.writeFileSync(page, after); console.log('versioned', name); }
    else console.log('out of date:', name);
  }
}
if (!stale) console.log('asset versions already up to date');
if (CHECK_ONLY && stale) process.exit(1);
