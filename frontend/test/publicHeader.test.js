import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translations } from '../src/i18n/translations.js';

const headerSrc = readFileSync(new URL('../src/pages/public/PublicPages.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/designSystem.css', import.meta.url), 'utf8');

test('landing header i18n keys exist in EN and Tamil', () => {
  for (const key of ['open_menu', 'language_label', 'lang_english_label', 'lang_tamil_label', 'skip_to_content']) {
    assert.ok(translations.en.ui[key], `en ui.${key}`);
    assert.ok(translations.ta.ui[key], `ta ui.${key}`);
  }
  assert.equal(translations.en.ui.open_menu, 'Open menu');
  assert.equal(translations.en.ui.lang_tamil_label, 'Language: Tamil');
});

test('single-row contract: no wrap, fixed heights per breakpoint', () => {
  assert.match(css, /\.public-header \{[^}]*flex-wrap: nowrap[^}]*height: 56px[^}]*padding: 0 16px/);
  assert.match(css, /@media \(min-width: 768px\) \{\s*\.public-header \{ height: 64px; padding-inline: 24px; \}/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.public-header \{ height: 64px; padding-inline: max\(32px, calc\(\(100vw - 1200px\) \/ 2\)\)/);
});

test('surface: header alpha at least 0.9 (no 82% grey blend)', () => {
  assert.match(css, /color-mix\(in srgb, var\(--bg-card\) 94%, transparent\)/);
  assert.doesNotMatch(css, /color-mix\(in srgb, var\(--bg-card\) 82%, transparent\)/);
});

test('breakpoints: hamburger below 1024 only, nav inline from 1024', () => {
  assert.match(css, /@media \(max-width: 1023px\) \{[^}]*\.public-get-started \{ display: none; \}/);
  assert.match(css, /@media \(min-width: 1024px\) \{[\s\S]*?\.public-header \.public-menu-btn \{ display: none; \}/);
});

test('language switch: short label on mobile, full label from 768px, aria-labels', () => {
  assert.match(headerSrc, /public-lang-short/);
  assert.match(headerSrc, /public-lang-full/);
  assert.match(css, /\.public-lang-full \{ display: none; \}/);
  assert.match(css, /@media \(min-width: 768px\) \{[\s\S]*?\.public-lang-full \{ display: inline; \}/);
  assert.match(headerSrc, /ui\.lang_english_label/);
  assert.match(headerSrc, /ui\.lang_tamil_label/);
});

test('menu button aria + sheet primitive + skip link', () => {
  assert.match(headerSrc, /aria-label=\{t\('ui\.open_menu'\)\}/);
  assert.match(headerSrc, /aria-expanded=\{menuOpen\}/);
  assert.match(headerSrc, /aria-controls="public-mobile-menu"/);
  assert.match(headerSrc, /import \{ FpSheet \}/);
  assert.match(headerSrc, /public-skip-link/);
  assert.match(headerSrc, /id="public-main-content"/);
});

test('existing header links preserved (7 links, CTA target)', () => {
  for (const frag of ['#landing-modes', '#landing-capabilities', '#landing-pricing', '/calculator', '/loans', '/faq', '/contact']) {
    assert.ok(headerSrc.includes(frag), frag);
  }
  assert.match(headerSrc, /navigate\('\/customer\/login'\)/);
});
