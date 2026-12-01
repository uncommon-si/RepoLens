/**
 * RepoLens data collection.
 *
 * Everything that touches the outside world lives here:
 *  - cloneRepo()   → shallow-clones the repo (no API rate limits)
 *  - walkTree()    → lists files
 *  - readRepoFiles() → reads key files + a sample of source files
 *  - fetchMeta()   → optional stars/description via the GitHub API
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const execFileAsync = promisify(execFile);

const SKIP_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'build', 'out', '.next', 'coverage',
  'vendor', 'target', '.venv', 'venv', '__pycache__', '.tox', '.turbo',
]);

const SOURCE_EXTS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py', '.rb', '.php', '.go', '.java', '.rs',
]);

const MAX_SOURCE_FILES = 40;
const MAX_KEY_FILES = 25;
const MAX_FILE_BYTES = 200_000;

/** Shallow-clone a public (or token-accessible) repo into a temp dir. */
export async function cloneRepo({ owner, repo, token }) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'repolens-'));
  const base = token ? `https://x-access-token:${token}@github.com` : 'https://github.com';
  const url = `${base}/${owner}/${repo}.git`;
  try {
    await execFileAsync('git', ['clone', '--depth', '1', '--single-branch', url, dir], {
      timeout: 60_000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo' },
    });
    return dir;
  } catch (err) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    // Never let a token leak through git's error output.
    const msg = String(err.stderr ?? err.message ?? '');
    const safe = (token ? msg.replaceAll(token, '***') : msg).slice(0, 300);
    if (/repository not found|404|403|authentication failed/i.test(safe)) {
      throw new Error('GitHub repo not found — or your token cannot access it. Check the URL (and token if the repo is private).');
    }
    if (err.killed || /timed out|timeout/i.test(safe)) {
      throw new Error('Cloning took too long — this repository may be very large.');
    }
    throw new Error(`Could not clone the repository: ${safe}`);
  }
}

export async function cleanupRepo(dir) {
  if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

/** List every file (relative posix paths + sizes), skipping dependency/build dirs. */
export async function walkTree(rootDir) {
  const out = [];
  async function walk(abs, rel) {
    const entries = await fs.readdir(abs, { withFileTypes: true });
    for (const entry of entries) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(path.join(abs, entry.name), relPath);
      } else if (entry.isFile()) {
        const st = await fs.stat(path.join(abs, entry.name)).catch(() => null);
        out.push({ path: relPath, size: st ? st.size : 0 });
      }
    }
  }
  await walk(rootDir, '');
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

const KEY_FILE_RES = [
  /(^|\/)readme(\.[a-z0-9]+)?$/i,
  /(^|\/)(license|licence)(\.[a-z0-9]+)?$/i,
  /(^|\/)contributing(\.[a-z0-9]+)?$/i,
  /^\.gitignore$/,
  /^\.env(\.(example|sample|template))?$/,
  /^package\.json$/,
  /^(pyproject\.toml|requirements[^/]*\.txt|Pipfile|go\.mod|Cargo\.toml|Gemfile|composer\.json)$/,
  /^(tsconfig\.json|biome\.json|ruff\.toml|\.ruff\.toml)$/,
  /^\.eslintrc(\..+)?$|^eslint\.config\.[cm]?[jt]s$|^\.prettierrc(\..+)?$/,
  /^Dockerfile$|^docker-compose\.ya?ml$|^\.dockerignore$/,
  /^\.github\/workflows\/.+\.(ya?ml)$/,
];

function isKeyFile(relPath) {
  return KEY_FILE_RES.some((re) => re.test(relPath));
}

function isSampleSource(relPath) {
  const ext = path.posix.extname(relPath);
  if (!SOURCE_EXTS.has(ext)) return false;
  if (/\.min\.(js|css)$/.test(relPath)) return false;
  const lower = relPath.toLowerCase();
  if (/(^|\/)(test|tests|__tests__|spec|vendor|dist|build)\//.test(lower)) return false;
  return true;
}

async function readFileSafe(absPath) {
  try {
    const st = await fs.stat(absPath);
    if (!st.isFile() || st.size > MAX_FILE_BYTES) return null;
    return await fs.readFile(absPath, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Read the files the analyzer cares about.
 * Returns { files: {path: content}, sourceFiles: [{path, content}] }.
 */
export async function readRepoFiles(rootDir, tree) {
  const files = {};

  // Key files: README, LICENSE, manifests, configs, CI...
  const keyPaths = tree.filter((e) => isKeyFile(e.path)).slice(0, MAX_KEY_FILES);
  for (const { path: rel } of keyPaths) {
    const content = await readFileSafe(path.join(rootDir, rel));
    if (content !== null) files[rel] = content;
  }

  // Source samples: spread across the repo instead of taking only "a*".
  const sources = tree.filter((e) => isSampleSource(e.path) && e.size <= MAX_FILE_BYTES);
  const step = Math.max(1, Math.ceil(sources.length / MAX_SOURCE_FILES));
  const sample = sources.filter((_, i) => i % step === 0).slice(0, MAX_SOURCE_FILES);

  const sourceFiles = [];
  for (const { path: rel } of sample) {
    const content = await readFileSafe(path.join(rootDir, rel));
    if (content !== null) {
      files[rel] = content;
      sourceFiles.push({ path: rel, content });
    }
  }

  return { files, sourceFiles };
}

/**
 * Optional metadata from the GitHub API (stars, description, topics...).
 * Never throws — returns { ok:false, note } so analysis can proceed without it.
 */
export async function fetchMeta({ owner, repo, token }) {
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 403) {
      return { ok: false, note: 'GitHub API rate limit reached — stars/description skipped. Adding a GitHub token raises the limit to 5,000 requests/hour.' };
    }
    if (!res.ok) {
      return { ok: false, note: `GitHub API returned ${res.status} — metadata skipped.` };
    }
    const d = await res.json();
    return {
      ok: true,
      data: {
        description: d.description ?? '',
        stars: d.stargazers_count ?? 0,
        forks: d.forks_count ?? 0,
        openIssues: d.open_issues_count ?? 0,
        language: d.language ?? null,
        topics: d.topics ?? [],
        license: d.license?.spdx_id ?? null,
        defaultBranch: d.default_branch ?? null,
        archived: Boolean(d.archived),
        createdAt: d.created_at ?? null,
        pushedAt: d.pushed_at ?? null,
        homepage: d.homepage ?? null,
      },
    };
  } catch {
    return { ok: false, note: 'GitHub API unreachable — metadata skipped.' };
  }
}
