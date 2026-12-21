#!/usr/bin/env node
// Lists EN<->TA key parity gaps in translations.js and counts TA-REVIEW.md
// rows that are not yet approved. Report-only: never fails the build
// (per TA-REVIEW.md instructions, a missing review must not block hotfixes).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { translations } = await import(path.join(root, 'frontend/src/i18n/translations.js'));

function flatten(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj || {})) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, full, out);
    else out[full] = value;
  }
  return out;
}

const en = flatten(translations.en);
const ta = flatten(translations.ta);
const onlyEn = Object.keys(en).filter((k) => !(k in ta));
const onlyTa = Object.keys(ta).filter((k) => !(k in en));
console.log(`i18n parity: en=${Object.keys(en).length} ta=${Object.keys(ta).length}`);
if (onlyEn.length) console.log(`Missing in TA (${onlyEn.length}): ${onlyEn.join(', ')}`);
if (onlyTa.length) console.log(`Missing in EN (${onlyTa.length}): ${onlyTa.join(', ')}`);
if (!onlyEn.length && !onlyTa.length) console.log('i18n parity: OK (all keys present in both languages)');

for (const candidate of ['TA-REVIEW.md', 'docs/TA-REVIEW.md']) {
  const file = path.join(root, candidate);
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  const rows = text.split('\n').filter((l) => l.startsWith('|') && l.includes('draft'));
  const approved = text.split('\n').filter((l) => l.startsWith('|') && l.includes('| approved |')).length;
  console.log(`${candidate}: draft rows=${rows.length}, approved markers=${approved} (run before release; see TA-REVIEW.md)`);
  break;
}
