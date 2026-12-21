#!/usr/bin/env node
// Fails (exit 1) when any [[TODO placeholder remains in shipped frontend
// sources. Default mode warns and exits 0 (dev). Use --strict (or
// CHECK_PLACEHOLDERS=strict) for production builds, wired via build:prod.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict') || process.env.CHECK_PLACEHOLDERS === 'strict';
const scanDirs = ['frontend/src', 'frontend/index.html'];
const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') walk(full);
    } else if (/\.(jsx?|html|css)$/.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        if (line.includes('[[TODO')) hits.push(`${path.relative(root, full)}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
  }
}

for (const target of scanDirs) {
  const full = path.join(root, target);
  if (!fs.existsSync(full)) continue;
  if (fs.statSync(full).isDirectory()) walk(full);
  else {
    const text = fs.readFileSync(full, 'utf8');
    text.split('\n').forEach((line, i) => {
      if (line.includes('[[TODO')) hits.push(`${target}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
}

if (hits.length === 0) {
  console.log('check-placeholders: no [[TODO]] placeholders in shipped frontend files.');
  process.exit(0);
}

const header = strict
  ? `check-placeholders: FAIL — ${hits.length} [[TODO]] placeholder(s) in shipped files (production):`
  : `check-placeholders: WARN — ${hits.length} [[TODO]] placeholder(s) in shipped files (dev):`;
console.log(header);
for (const hit of hits) console.log(`  ${hit}`);
console.log(strict ? 'Fill company.js (or remove the surface) before production.' : 'Dev build allowed. Run with --strict to enforce for production.');
process.exit(strict ? 1 : 0);
