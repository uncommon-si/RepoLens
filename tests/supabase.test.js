import test from 'node:test';
import assert from 'node:assert/strict';

import { toRow } from '../lib/supabase.js';

const report = {
  repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
  score: { value: 85, grade: 'B', label: 'Solid' },
  issues: [{ id: 'x' }, { id: 'y' }],
  strengths: ['has tests'],
  summary: 'A demo.',
  markdown: '# big markdown',
  readmeDraft: '# readme draft',
  meta: null,
};

test('toRow flattens a report into a table row', () => {
  const row = toRow(report);
  assert.equal(row.repo_url, 'https://github.com/acme/demo');
  assert.equal(row.owner, 'acme');
  assert.equal(row.repo, 'demo');
  assert.equal(row.score, 85);
  assert.equal(row.grade, 'B');
  assert.equal(row.issue_count, 2);
});

test('toRow drops generated markdown and README drafts from the stored report', () => {
  const row = toRow(report);
  assert.equal(row.report.markdown, undefined);
  assert.equal(row.report.readmeDraft, undefined);
  assert.equal(row.report.summary, 'A demo.'); // everything else is kept
});
