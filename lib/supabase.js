/**
 * RepoLens analysis history (Supabase, via PostgREST).
 *
 * All access goes through the server routes; the publishable key is kept in
 * environment variables and never shipped to the browser. RLS on the
 * `analyses` table allows reads and inserts only — updates and deletes are
 * rejected at the database level.
 *
 * If SUPABASE_URL / SUPABASE_KEY are not configured, everything degrades
 * gracefully: analyses just aren't persisted.
 */

const URL_BASE = process.env.SUPABASE_URL ?? '';
const KEY = process.env.SUPABASE_KEY ?? '';

function restUrl(query = '') {
  return `${URL_BASE}/rest/v1/analyses${query}`;
}

function headers(extra = {}) {
  return {
    apikey: KEY,
    Authorization: `Bearer ${KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function configured() {
  return Boolean(URL_BASE && KEY);
}

/**
 * Flatten a report object into a table row.
 * The generated markdown/README drafts are dropped to keep rows lean.
 * Exported for tests.
 */
export function toRow(report) {
  const { markdown, readmeDraft, ...rest } = report;
  return {
    repo_url: report.repo.url,
    owner: report.repo.owner,
    repo: report.repo.name,
    score: report.score.value,
    grade: report.score.grade,
    issue_count: report.issues.length,
    report: rest,
  };
}

/** Persist one analysis. Returns the new row's id (for share links), or null — never throws. */
export async function saveAnalysis(report) {
  if (!configured()) return null;
  try {
    const res = await fetch(restUrl(), {
      method: 'POST',
      headers: headers({ Prefer: 'return=representation' }),
      body: JSON.stringify(toRow(report)),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return rows?.[0]?.id ?? null;
  } catch {
    return null;
  }
}

/** Latest analysis row for a repo — powers the README badge. */
export async function getLatestAnalysis(owner, repo) {
  if (!configured()) return null;
  try {
    const query =
      `?owner=eq.${encodeURIComponent(owner)}&repo=eq.${encodeURIComponent(repo)}` +
      `&select=id,score,grade,issue_count,created_at&order=created_at.desc&limit=1`;
    const res = await fetch(restUrl(query), {
      headers: headers(),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return rows?.[0] ?? null;
  } catch {
    return null;
  }
}

/** Full saved report by id — powers the public share page. */
export async function getAnalysisById(id) {
  if (!configured()) return null;
  const num = Number(id);
  if (!Number.isInteger(num) || num <= 0) return null;
  try {
    const res = await fetch(restUrl(`?id=eq.${num}&limit=1`), {
      headers: headers(),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return rows?.[0] ?? null;
  } catch {
    return null;
  }
}

/** Latest analyses (newest first). Returns null when history is unavailable. */
export async function listAnalyses(limit = 20) {
  if (!configured()) return null;
  try {
    const query =
      `?select=id,created_at,repo_url,owner,repo,score,grade,issue_count` +
      `&order=created_at.desc&limit=${Math.min(100, Math.max(1, limit))}`;
    const res = await fetch(restUrl(query), {
      headers: headers(),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
