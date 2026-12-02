/**
 * RepoLens analysis engine.
 *
 * Pure functions only — no network, no filesystem. You feed it data
 * (file tree + file contents + optional GitHub metadata) and it returns
 * a full report. That separation is what makes it unit-testable
 * (see tests/analyze.test.js).
 */

// ---------------------------------------------------------------------------
// URL parsing
// ---------------------------------------------------------------------------

const URL_RE =
  /^(?:https?:\/\/)?(?:www\.)?(?:git@)?github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#].*)?$/;

/**
 * Turn user input like "https://github.com/owner/repo/tree/main" into
 * { owner, repo }. Throws Error('invalid-repo-url') for anything else —
 * a machine-readable code; the UI deliberately shows nothing for it.
 */
export function parseRepoUrl(input) {
  const trimmed = String(input ?? '').trim();
  const m = trimmed.match(URL_RE);
  if (!m) {
    // Machine-readable code, not a display message — the UI stays silent on purpose.
    throw new Error('invalid-repo-url');
  }
  const [, owner, repo] = m;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    throw new Error('invalid-repo-url');
  }
  return { owner, repo };
}

// ---------------------------------------------------------------------------
// Source scanning (risky code + tech debt signals)
// ---------------------------------------------------------------------------

const RISKY_PATTERNS = [
  {
    id: 'eval',
    re: /\beval\s*\(|new\s+Function\s*\(/,
    severity: 'high',
    title: 'Use of eval() / new Function()', // repolens-ignore
    why: 'Code that evaluates strings as code can run anything an attacker manages to inject, and it hides control flow from reviewers and security scanners.',
    fix: 'Replace with explicit logic, a lookup table, or JSON.parse() for data.',
  },
  {
    id: 'exec-interpolation',
    re: /exec(Sync)?\s*\(\s*(?:`[^`]*\$\{|[^)]*\+\s*[A-Za-z'"`])/,
    severity: 'high',
    title: 'Shell command built by string interpolation',
    why: 'If any part of that string comes from user input, this is a command-injection hole. This is one of the most commonly exploited mistakes in Node apps.',
    fix: 'Use execFile/spawn with an argument array instead of a shell string.',
  },
  {
    id: 'dangerous-html',
    re: /dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\(/, // repolens-ignore
    severity: 'high',
    title: 'Raw HTML injected into the page',
    why: 'Rendering HTML strings without sanitizing them is the classic path to cross-site scripting (XSS), letting an attacker run scripts in your users’ browsers.',
    fix: 'Render data as text (React does this by default), or sanitize with a library like DOMPurify first.',
  },
  {
    id: 'sql-concat',
    re: /(SELECT|INSERT\s+INTO|UPDATE\s|DELETE\s+FROM)[\s\S]{0,120}?(\+\s*[A-Za-z'"`]|\$\{)/i, // repolens-ignore
    severity: 'high',
    title: 'SQL query built by string concatenation',
    why: 'Concatenated SQL is the textbook SQL-injection risk: user input can rewrite the query and read or destroy data.',
    fix: 'Use parameterized queries / prepared statements (e.g. db.query("... WHERE id = ?", [id])).',
  },
  {
    id: 'hardcoded-secret',
    re: /(AKIA[0-9A-Z]{16})|(ghp_[A-Za-z0-9]{36})|(github_pat_[A-Za-z0-9_]{20,})|(sk-[A-Za-z0-9_-]{20,})|((?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9_\-/+=]{16,}['"])/i,
    severity: 'high',
    title: 'Possible hardcoded credential',
    why: 'Secrets committed to git live in history forever (even if deleted later) and leak to anyone who can read the repo.',
    fix: 'Move it to an environment variable, add .env to .gitignore, and rotate the exposed credential.',
  },
];

/**
 * Scan source files for risky patterns and tech-debt signals.
 * Returns { issues, todoCount, linesByFile }.
 *
 * A line containing `repolens-ignore` is skipped entirely — that is the
 * escape hatch for false positives (e.g. a security tool's own rule
 * definitions, which necessarily contain the strings they detect).
 */
export function scanSourceFiles(sourceFiles) {
  const issues = [];
  const seen = new Set();
  let todoCount = 0;
  const linesByFile = {};

  for (const { path, content } of sourceFiles) {
    const lines = content.split('\n');
    linesByFile[path] = lines.length;

    for (const pattern of RISKY_PATTERNS) {
      const key = `${pattern.id}:${path}`;
      if (seen.has(key)) continue;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes('repolens-ignore')) continue;
        if (pattern.re.test(lines[i])) {
          seen.add(key);
          issues.push({
            id: pattern.id,
            severity: pattern.severity,
            title: pattern.title,
            file: `${path}:${i + 1}`,
            why: pattern.why,
            fix: pattern.fix,
          });
          break;
        }
      }
    }

    todoCount += (content.match(/\b(TODO|FIXME|HACK|XXX)\b/g) ?? []).length;
  }

  return { issues, todoCount, linesByFile };
}

// ---------------------------------------------------------------------------
// Project health checks
// ---------------------------------------------------------------------------

const SEV_ORDER = { high: 0, medium: 1, low: 2 };

function hasPath(tree, re) {
  return tree.some((e) => re.test(e.path));
}

function detectStack(tree, files) {
  const stack = [];
  if (files['package.json']) {
    let detail = 'Node.js';
    try {
      const pkg = JSON.parse(files['package.json']);
      const deps = Object.keys(pkg.dependencies ?? {});
      if (deps.length) detail += ` · ${deps.length} deps (${deps.slice(0, 3).join(', ')})`;
    } catch {
      /* unreadable package.json — keep the bare label */
    }
    stack.push({ name: 'Node.js / JavaScript', detail });
  }
  if (hasPath(tree, /^pyproject\.toml$|^requirements[^/]*\.txt$|^setup\.py$/)) {
    stack.push({ name: 'Python', detail: 'pyproject/requirements detected' });
  }
  if (hasPath(tree, /^go\.mod$/)) stack.push({ name: 'Go', detail: 'go.mod detected' });
  if (hasPath(tree, /^Cargo\.toml$/)) stack.push({ name: 'Rust', detail: 'Cargo detected' });
  if (hasPath(tree, /^Gemfile$/)) stack.push({ name: 'Ruby', detail: 'Bundler detected' });
  if (hasPath(tree, /^composer\.json$/)) stack.push({ name: 'PHP', detail: 'Composer detected' });
  if (hasPath(tree, /^tsconfig\.json$/))
    stack.push({ name: 'TypeScript', detail: 'tsconfig.json present' });
  return stack;
}

function detectTests(tree) {
  return (
    hasPath(tree, /(^|\/)(tests?|__tests__|spec)\//) ||
    hasPath(tree, /\.(test|spec)\.[jt]sx?$/) ||
    hasPath(tree, /(^|\/)(test_[^/]+\.py|[^/]+_test\.py|[^/]+_test\.go)$/)
  );
}

/**
 * Build the ranked issue list and strengths from everything we know.
 */
export function buildChecks({ tree, files, sourceFiles }) {
  const issues = [];
  const strengths = [];

  const add = (issue) => issues.push(issue);

  // --- Presence checks -----------------------------------------------------
  const hasReadme = hasPath(tree, /(^|\/)readme(\.[a-z0-9]+)?$/i);
  const hasLicense = hasPath(tree, /(^|\/)(license|licence)(\.[a-z0-9]+)?$/i);
  const hasCi = hasPath(tree, /^\.github\/workflows\/.+\.(ya?ml)$/);
  const hasTests = detectTests(tree);
  const hasGitignore = hasPath(tree, /^\.gitignore$/);
  const hasContributing = hasPath(tree, /(^|\/)contributing(\.[a-z0-9]+)?$/i);
  const hasLint =
    hasPath(
      tree,
      /^\.eslintrc(\..+)?$|^eslint\.config\.[cm]?[jt]s$|^biome\.json$|^ruff\.toml$|\.ruff\.toml$/
    ) || hasPath(tree, /^\.prettierrc(\..+)?$|^prettier\.config\.[cm]?[jt]s$/);

  if (!hasLicense) {
    add({
      id: 'missing-license',
      severity: 'high',
      title: 'No LICENSE file',
      file: 'LICENSE',
      why: 'Without a license, nobody — including future you — has clear permission to use, modify, or share this code. Employers and collaborators also treat unlicensed code as “look but don’t touch”.',
      fix: 'Add a LICENSE file. MIT is a good default for open source; ask a lawyer for commercial products.',
    });
  } else {
    strengths.push('LICENSE file present — usage rights are clear.');
  }

  if (!hasReadme) {
    add({
      id: 'missing-readme',
      severity: 'high',
      title: 'No README',
      file: 'README.md',
      why: 'The README is the front door of a repo: it is what recruiters, users, and collaborators read first, and it is how people (and AI tools) figure out what the project does.',
      fix: 'Write a README with: what it is, a screenshot or example, install steps, usage, and how to contribute.',
    });
  } else {
    // Prefer the root README over ones in subfolders (e.g. examples/README.md).
    const readmePath = tree
      .filter((e) => /(^|\/)readme(\.[a-z0-9]+)?$/i.test(e.path))
      .sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0].path;
    const readme = files[readmePath] ?? '';
    if (readme.trim().length < 300) {
      add({
        id: 'thin-readme',
        severity: 'medium',
        title: 'README is very thin',
        file: readmePath,
        why: 'A short README leaves readers guessing about install, usage, and purpose — which pushes people (and reviewers) away within seconds.',
        fix: 'Expand with sections: About, Tech stack, Getting started, Usage examples, Testing, Contributing.',
      });
    } else {
      strengths.push(`README present and reasonably detailed (${readmePath}).`);
    }
    const lower = readme.toLowerCase();
    const missingSections = [];
    if (!/(install|getting started|setup|quick ?start)/.test(lower))
      missingSections.push('Installation / Getting started');
    if (!/(usage|example|how to use)/.test(lower)) missingSections.push('Usage examples');
    if (missingSections.length) {
      add({
        id: 'readme-sections',
        severity: 'low',
        title: `README missing sections: ${missingSections.join(', ')}`,
        file: readmePath,
        why: 'These are the two sections readers look for most; without them people cannot get the project running.',
        fix: `Add a "${missingSections[0]}" section with copy-pasteable commands.`,
      });
    }
  }

  if (!hasTests) {
    add({
      id: 'missing-tests',
      severity: 'high',
      title: 'No tests found',
      file: 'tests/ (missing)',
      why: 'Without tests, every change is a gamble: refactors can silently break behavior and nobody finds out until a user does. Tests are also the fastest way for a new contributor (human or AI) to verify their change works.',
      fix: 'Add a tests/ directory with unit tests for the core logic first — aim for the functions with the most branching.',
    });
  } else {
    strengths.push('Automated tests present.');
  }

  if (!hasCi) {
    add({
      id: 'missing-ci',
      severity: 'medium',
      title: 'No CI workflow',
      file: '.github/workflows/ (missing)',
      why: 'Continuous integration runs your tests on every push, so breakage is caught in minutes instead of in production. It is free on GitHub Actions for public repos.',
      fix: 'Add .github/workflows/ci.yml that checks out the code, installs deps, and runs the tests.',
    });
  } else {
    strengths.push('CI workflow configured (.github/workflows).');
  }

  if (!hasGitignore) {
    add({
      id: 'missing-gitignore',
      severity: 'medium',
      title: 'No .gitignore',
      file: '.gitignore (missing)',
      why: 'Without it, dependency folders, build output, and local secrets (like .env) get committed — bloating the repo and risking credential leaks.',
      fix: 'Add a .gitignore covering node_modules, build output, .env files, and editor noise.',
    });
  } else {
    strengths.push('.gitignore present.');
  }

  // --- Content checks ------------------------------------------------------
  const usesEnv = sourceFiles.some(({ content }) =>
    /process\.env\.|process\.env\[|from ['"]dotenv|require\(['"]dotenv|os\.environ|os\.getenv/.test(
      content
    )
  );
  const hasEnvExample = hasPath(tree, /^\.env(\.(example|sample|template))$/);
  if (usesEnv && !hasEnvExample) {
    add({
      id: 'env-example',
      severity: 'medium',
      title: 'Code reads environment variables but there is no .env.example',
      file: '.env.example (missing)',
      why: 'New contributors cannot tell which environment variables the app needs, so setup turns into guesswork — and people copy real secrets into chat to ask.',
      fix: 'Commit a .env.example listing every variable the app reads, with empty or placeholder values.',
    });
  } else if (usesEnv && hasEnvExample) {
    strengths.push('Environment variables documented via .env.example.');
  }

  if (files['package.json']) {
    let pkg = null;
    try {
      pkg = JSON.parse(files['package.json']);
    } catch {
      add({
        id: 'invalid-package-json',
        severity: 'medium',
        title: 'package.json is not valid JSON',
        file: 'package.json',
        why: 'Tooling (npm, CI, editors) all read this file; if it is broken, installs and automation fail confusingly.',
        fix: "Fix the JSON syntax — run `node -e \"JSON.parse(require('fs').readFileSync('package.json'))\"` to locate the error.",
      });
    }
    if (pkg) {
      if (!pkg.scripts?.test) {
        add({
          id: 'no-test-script',
          severity: 'low',
          title: 'package.json has no "test" script',
          file: 'package.json',
          why: '`npm test` is the universal convention; without it, contributors and CI do not know how to run the test suite.',
          fix: 'Add a "test" entry to scripts (e.g. "node --test tests/" or your test runner).',
        });
      }
      if (!pkg.engines) {
        add({
          id: 'no-engines',
          severity: 'low',
          title: 'Node version not pinned (no "engines" field)',
          file: 'package.json',
          why: 'Different Node versions can change behavior; pinning avoids the classic “works on my machine” bug.',
          fix: 'Add "engines": { "node": ">=18.18.0" } (or whatever you actually support).',
        });
      }
    }
    if (!hasPath(tree, /^package-lock\.json$|^yarn\.lock$|^pnpm-lock\.yaml$|^bun\.lockb$/)) {
      add({
        id: 'missing-lockfile',
        severity: 'medium',
        title: 'No lockfile committed',
        file: 'package-lock.json (missing)',
        why: 'Without a lockfile, every install resolves dependencies fresh — so builds are not reproducible and a dependency update can silently break your app.',
        fix: 'Commit package-lock.json (or yarn.lock / pnpm-lock.yaml) and use `npm ci` in CI.',
      });
    } else {
      strengths.push('Lockfile committed — builds are reproducible.');
    }
  }

  if (!hasLint) {
    add({
      id: 'no-lint',
      severity: 'low',
      title: 'No linter / formatter config',
      file: '.eslintrc / .prettierrc (missing)',
      why: 'Without lint/format rules, code style drifts and simple bugs (unused vars, accidental globals) slip through review.',
      fix: 'Add ESLint (plus Prettier for formatting); for Python add Ruff.',
    });
  } else {
    strengths.push('Lint/format configuration present.');
  }

  if (!hasContributing) {
    add({
      id: 'no-contributing',
      severity: 'low',
      title: 'No CONTRIBUTING guide',
      file: 'CONTRIBUTING.md (missing)',
      why: 'A short contributing guide removes the friction that stops first-time contributors — it is cheap to write and signals an active project.',
      fix: 'Add CONTRIBUTING.md: how to set up, run tests, and submit changes.',
    });
  }

  // --- Tech-debt signals from scanning ------------------------------------
  const { issues: riskyIssues, todoCount, linesByFile } = scanSourceFiles(sourceFiles);
  issues.push(...riskyIssues);

  if (todoCount >= 8) {
    add({
      id: 'todo-debt',
      severity: 'low',
      title: `High TODO/FIXME debt (${todoCount} markers)`,
      file: '(scattered)',
      why: 'A pile of TODOs usually hides unfinished features and known bugs; they are cheap to triage but expensive to ignore.',
      fix: 'Spend 30 minutes triaging: turn real ones into issues, delete stale ones.',
    });
  }

  for (const [path, n] of Object.entries(linesByFile)) {
    if (n > 800) {
      add({
        id: 'oversized-file',
        severity: 'low',
        title: `Very large file (${n} lines)`,
        file: path,
        why: 'Oversized files are harder to read, review, and test — and they tend to accumulate unrelated responsibilities.',
        fix: 'Look for natural split points (helpers, per-feature modules) and extract them.',
      });
    }
  }

  // Highest-value first: severity, then the order we added them.
  issues.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  return { issues, strengths };
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

const SEV_WEIGHT = { high: 12, medium: 6, low: 2 };

export function scoreReport(issues) {
  let value = 100;
  for (const issue of issues) value -= SEV_WEIGHT[issue.severity] ?? 2;
  value = Math.max(0, Math.min(100, value));
  const [grade, label] =
    value >= 90
      ? ['A', 'Excellent']
      : value >= 80
        ? ['B', 'Solid']
        : value >= 70
          ? ['C', 'Decent']
          : value >= 60
            ? ['D', 'Needs work']
            : ['F', 'Rough'];
  return { value, grade, label };
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function topLevelDirs(tree) {
  const dirs = new Set();
  for (const e of tree) {
    const top = e.path.split('/')[0];
    if (e.path.includes('/')) dirs.add(top);
  }
  return [...dirs].sort();
}

export function buildSummary({ owner, repo, meta, tree, stack, hasTests, hasCi }) {
  const parts = [];
  const desc = meta?.ok && meta.data?.description ? meta.data.description.trim() : '';
  parts.push(
    desc
      ? `${owner}/${repo} — ${desc}`
      : `${owner}/${repo} — a ${stack.map((s) => s.name.split(' /')[0]).join(' + ') || 'code'} project (the repo has no description yet).`
  );
  const dirs = topLevelDirs(tree);
  if (dirs.length) {
    parts.push(`The code is organized into top-level folders like ${dirs.slice(0, 6).join(', ')}.`);
  }
  parts.push(
    `${hasTests ? 'It ships with automated tests' : 'It has no automated tests yet'} and ` +
      `${hasCi ? 'runs CI on every change' : 'has no CI pipeline'}.`
  );
  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * @param {object} input
 * @param {string} input.owner
 * @param {string} input.repo
 * @param {{ok: boolean, data?: object, note?: string}} [input.meta]
 * @param {{path: string, size: number}[]} input.tree
 * @param {Record<string, string>} input.files       path -> content (key files + samples)
 * @param {{path: string, content: string}[]} [input.sourceFiles]  scanned source samples
 */
export function analyze({ owner, repo, meta, tree, files, sourceFiles = [] }) {
  const stack = detectStack(tree, files);
  const { issues, strengths } = buildChecks({ tree, files, sourceFiles });
  const score = scoreReport(issues);
  const hasTests = detectTests(tree);
  const hasCi = hasPath(tree, /^\.github\/workflows\/.+\.(ya?ml)$/);
  const summary = buildSummary({ owner, repo, meta, tree, stack, hasTests, hasCi });

  return {
    repo: { owner, name: repo, url: `https://github.com/${owner}/${repo}` },
    meta: meta?.ok ? meta.data : null,
    metaNote: meta?.ok ? null : (meta?.note ?? 'Repository metadata unavailable.'),
    summary,
    stack,
    structure: {
      topLevelDirs: topLevelDirs(tree),
      fileCount: tree.length,
      sampleFiles: tree.slice(0, 30).map((e) => e.path),
    },
    score,
    issues,
    strengths,
  };
}
