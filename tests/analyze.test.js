import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseRepoUrl,
  scanSourceFiles,
  buildChecks,
  scoreReport,
  analyze,
} from '../lib/analyze.js';

// ---------------------------------------------------------------------------
// parseRepoUrl
// ---------------------------------------------------------------------------

test('parseRepoUrl accepts common GitHub URL shapes', () => {
  assert.deepEqual(parseRepoUrl('https://github.com/owner/repo'), { owner: 'owner', repo: 'repo' });
  assert.deepEqual(parseRepoUrl('github.com/owner/repo'), { owner: 'owner', repo: 'repo' });
  assert.deepEqual(parseRepoUrl('https://github.com/owner/repo.git'), {
    owner: 'owner',
    repo: 'repo',
  });
  assert.deepEqual(parseRepoUrl('https://github.com/owner/repo/tree/main/src'), {
    owner: 'owner',
    repo: 'repo',
  });
  assert.deepEqual(parseRepoUrl('git@github.com:owner/repo.git'), { owner: 'owner', repo: 'repo' });
  assert.deepEqual(parseRepoUrl('https://github.com/my-org/my.repo.js'), {
    owner: 'my-org',
    repo: 'my.repo.js',
  });
});

test('parseRepoUrl rejects non-GitHub input with a friendly error', () => {
  assert.throws(() => parseRepoUrl('https://gitlab.com/owner/repo'), /does not look like a GitHub/);
  assert.throws(() => parseRepoUrl('not a url'), /does not look like a GitHub/);
  assert.throws(() => parseRepoUrl(''), /does not look like a GitHub/);
});

// ---------------------------------------------------------------------------
// scanSourceFiles
// ---------------------------------------------------------------------------

test('scanSourceFiles flags risky patterns with file:line', () => {
  const sourceFiles = [
    {
      path: 'src/app.js',
      content: [
        'const a = 1;',
        'eval(userInput);',
        'db.query("SELECT * FROM users WHERE id = " + userId);',
      ].join('\n'),
    },
  ];
  const { issues } = scanSourceFiles(sourceFiles);
  const ids = issues.map((i) => i.id);
  assert.ok(ids.includes('eval'));
  assert.ok(ids.includes('sql-concat'));
  const evalIssue = issues.find((i) => i.id === 'eval');
  assert.equal(evalIssue.file, 'src/app.js:2');
});

test('scanSourceFiles flags hardcoded secrets', () => {
  const sourceFiles = [
    { path: 'config.js', content: 'const apiKey = "sk-abcdef1234567890abcdef1234567890";' },
  ];
  const { issues } = scanSourceFiles(sourceFiles);
  assert.ok(issues.some((i) => i.id === 'hardcoded-secret'));
});

test('scanSourceFiles counts TODO markers and lines', () => {
  const sourceFiles = [
    { path: 'big.js', content: '// TODO: fix\n// FIXME: later\n' + 'x();\n'.repeat(810) },
  ];
  const { todoCount, linesByFile } = scanSourceFiles(sourceFiles);
  assert.equal(todoCount, 2);
  assert.ok(linesByFile['big.js'] > 800);
});

test('repolens-ignore comment suppresses findings on that line only', () => {
  const sourceFiles = [
    { path: 'a.js', content: 'eval(x); // repolens-ignore\n' },
    { path: 'b.js', content: 'eval(x);\n' },
  ];
  const { issues } = scanSourceFiles(sourceFiles);
  assert.ok(!issues.some((i) => i.file.startsWith('a.js')), 'suppressed line must not be flagged');
  assert.ok(
    issues.some((i) => i.file === 'b.js:1'),
    'other lines must still be flagged'
  );
});

// ---------------------------------------------------------------------------
// buildChecks / scoreReport / analyze
// ---------------------------------------------------------------------------

const goodTree = [
  { path: 'README.md', size: 1200 },
  { path: 'LICENSE', size: 1100 },
  { path: '.gitignore', size: 100 },
  { path: 'CONTRIBUTING.md', size: 400 },
  { path: 'package.json', size: 300 },
  { path: 'package-lock.json', size: 9000 },
  { path: '.github/workflows/ci.yml', size: 250 },
  { path: 'tests/math.test.js', size: 200 },
  { path: 'src/index.js', size: 500 },
  { path: '.prettierrc', size: 50 },
];

const goodFiles = {
  'README.md':
    '# Demo\n\nA demo project.\n\n## Getting started\n\nnpm install\n\n## Usage\n\nUse it like this.\n',
  'package.json': JSON.stringify({
    name: 'demo',
    scripts: { test: 'node --test' },
    engines: { node: '>=18' },
  }),
  'src/index.js': 'export const add = (a, b) => a + b;\n',
};

test('buildChecks: healthy repo produces strengths and no high issues', () => {
  const { issues, strengths } = buildChecks({ tree: goodTree, files: goodFiles, sourceFiles: [] });
  assert.ok(strengths.length >= 4);
  assert.ok(!issues.some((i) => i.severity === 'high'));
});

test('buildChecks prefers the root README over ones in subfolders', () => {
  const tree = [
    { path: 'Readme.md', size: 900 },
    { path: 'examples/README.md', size: 200 },
    { path: 'index.js', size: 100 },
    { path: 'LICENSE', size: 1100 },
  ];
  const files = {
    // Root README is complete and long enough; examples/README.md is a stub with no sections.
    'Readme.md':
      '# Demo\n\nA demo project.\n\n## Getting started\n\nnpm install\n\n## Usage\n\nCall it like this.\n'.repeat(
        5
      ),
    'examples/README.md': '# Examples\n',
    'index.js': 'export default 1;\n',
  };
  const { issues } = buildChecks({ tree, files, sourceFiles: [] });
  // If the stub were picked, "thin-readme"/"readme-sections" would fire for it.
  assert.ok(
    !issues.some((i) => i.id === 'thin-readme' || i.id === 'readme-sections'),
    'root README should be the one evaluated'
  );
});

test('buildChecks: bare repo gets high-severity issues for license, readme, tests', () => {
  const tree = [{ path: 'index.js', size: 100 }];
  const files = { 'index.js': 'console.log("hi");\n' };
  const { issues } = buildChecks({
    tree,
    files,
    sourceFiles: [{ path: 'index.js', content: files['index.js'] }],
  });
  const ids = issues.map((i) => i.id);
  assert.ok(ids.includes('missing-license'));
  assert.ok(ids.includes('missing-readme'));
  assert.ok(ids.includes('missing-tests'));
  assert.ok(ids.includes('missing-ci'));
});

test('issues are sorted highest severity first', () => {
  const tree = [{ path: 'index.js', size: 100 }];
  const files = { 'index.js': 'eval(x);\n' };
  const { issues } = buildChecks({
    tree,
    files,
    sourceFiles: [{ path: 'index.js', content: files['index.js'] }],
  });
  const rank = { high: 0, medium: 1, low: 2 };
  for (let i = 1; i < issues.length; i++) {
    assert.ok(rank[issues[i - 1].severity] <= rank[issues[i].severity], 'issues out of order');
  }
});

test('scoreReport: clean report scores 100/A, heavy issues score much lower', () => {
  assert.deepEqual(scoreReport([]), { value: 100, grade: 'A', label: 'Excellent' });
  const heavy = Array.from({ length: 8 }, (_, i) => ({ severity: 'high', id: `x${i}` }));
  const s = scoreReport(heavy);
  assert.ok(s.value < 30);
  assert.equal(s.grade, 'F');
});

test('analyze returns a complete report shape', () => {
  const report = analyze({
    owner: 'acme',
    repo: 'demo',
    meta: {
      ok: true,
      data: {
        description: 'A demo.',
        stars: 5,
        forks: 1,
        topics: [],
        license: 'MIT',
        pushedAt: '2026-01-01T00:00:00Z',
      },
    },
    tree: goodTree,
    files: goodFiles,
    sourceFiles: [],
  });
  assert.equal(report.repo.url, 'https://github.com/acme/demo');
  assert.ok(report.summary.includes('A demo.'));
  assert.ok(report.stack.some((s) => s.name.includes('Node')));
  assert.equal(typeof report.score.value, 'number');
  assert.ok(Array.isArray(report.issues));
  assert.ok(Array.isArray(report.strengths));
  assert.ok(report.structure.fileCount > 0);
});

test('analyze degrades gracefully when GitHub metadata is missing', () => {
  const report = analyze({
    owner: 'acme',
    repo: 'demo',
    meta: { ok: false, note: 'rate limited' },
    tree: goodTree,
    files: goodFiles,
    sourceFiles: [],
  });
  assert.equal(report.meta, null);
  assert.equal(report.metaNote, 'rate limited');
  assert.ok(report.summary.length > 0);
});
