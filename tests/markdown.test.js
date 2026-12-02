import test from 'node:test';
import assert from 'node:assert/strict';

import { buildReportMarkdown, buildReadmeDraft } from '../lib/markdown.js';

const report = {
  repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
  meta: null,
  metaNote: 'unavailable',
  summary: 'A demo project.',
  stack: [{ name: 'Node.js / JavaScript', detail: 'deps' }],
  score: { value: 85, grade: 'B', label: 'Solid' },
  issues: [
    {
      id: 'x',
      severity: 'high',
      title: 'A problem',
      file: 'src/x.js:1',
      why: 'because',
      fix: 'do y',
    },
  ],
  strengths: ['has tests'],
  structure: { topLevelDirs: ['src'], fileCount: 10, sampleFiles: ['src/x.js'] },
};

test('report markdown carries the recruitment link in its footer', () => {
  const md = buildReportMarkdown(report);
  assert.ok(md.includes('repo-lens-ecru.vercel.app'), 'footer must link back to RepoLens');
  assert.ok(md.includes('[HIGH] A problem'));
});

test('readme draft scaffolds a usable README', () => {
  const draft = buildReadmeDraft(report);
  assert.ok(draft.includes('# demo'));
  assert.ok(draft.includes('npm install'));
  assert.ok(draft.includes('npm test'));
});
