import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  accentInkOnLight,
  contrastRatio,
  readableTextOn,
  resolveStorePalette,
  storePaletteVars,
} from '../utils/storePalette';

test('saved store palette reaches the storefront CSS variables', () => {
  const vars = storePaletteVars({
    primary: '#0A3D2C',
    secondary: '#14532D',
    accent: '#C9A227',
    surface: '#F7F5EE',
    acceptedFromLogo: false,
  });
  assert.equal(vars['--store-primary'], '#0A3D2C');
  assert.equal(vars['--store-secondary'], '#14532D');
  assert.equal(vars['--store-accent'], '#C9A227');
  assert.equal(vars['--store-surface'], '#F7F5EE');
});

test('missing or invalid palette falls back to classic black and gold', () => {
  const p = resolveStorePalette({ primary: 'green', accent: '' } as never);
  assert.equal(p.primary, '#171512');
  assert.equal(p.accent, '#C9A227');
  assert.equal(resolveStorePalette(null).surface, '#FAF7F0');
  assert.equal(resolveStorePalette({ primary: '#abc' }).primary, '#AABBCC');
});

test('text on primary and accent stays readable for any picked colors', () => {
  for (const bg of ['#171512', '#0A3D2C', '#FFFFFF', '#F5F7FB', '#C9A227', '#FF0000']) {
    assert.ok(contrastRatio(bg, readableTextOn(bg)) >= 4.5, `readable on ${bg}`);
  }
  assert.ok(contrastRatio(accentInkOnLight('#C9A227'), '#FFFFFF') >= 4.5);
  assert.equal(accentInkOnLight('#0A3D2C'), '#0A3D2C');
});

test('customer storefront uses store palette, not hardcoded brand colors', () => {
  const src = fs.readFileSync('src/pages/storefront/CustomerStorefront.tsx', 'utf8');
  assert.match(src, /storePaletteVars\(templateConfig\?\.palette \?\? store\.palette\)/);
  assert.match(src, /bg-store-primary/);
  assert.match(src, /bg-store-accent/);
  assert.doesNotMatch(src, /#171512|#C9A227|#FAF7F0|#8A6508/);
  const css = fs.readFileSync('src/index.css', 'utf8');
  assert.match(css, /--color-store-primary: var\(--store-primary\)/);
});
