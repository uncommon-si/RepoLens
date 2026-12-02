import test from 'node:test';
import assert from 'node:assert/strict';

import { buildBadgeSvg, buildMissingBadgeSvg } from '../lib/badge.js';

test('buildBadgeSvg shows the score and grade', () => {
  const svg = buildBadgeSvg({ score: 96, grade: 'A' });
  assert.ok(svg.includes('96 / 100 · A'));
  assert.ok(svg.includes('RepoLens'));
  assert.ok(svg.includes('#3fd68c'), 'A grades get the green color');
  assert.ok(svg.startsWith('<svg'));
});

test('buildBadgeSvg colors grades differently and handles unknown grades', () => {
  assert.ok(buildBadgeSvg({ score: 70, grade: 'C' }).includes('#ffb454'));
  assert.ok(
    buildBadgeSvg({ score: 40, grade: 'Z' }).includes('#ff5c72'),
    'unknown grades fall back to red'
  );
});

test('buildMissingBadgeSvg invites people to analyze', () => {
  assert.ok(buildMissingBadgeSvg().includes('not analyzed yet'));
});
