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

/** Persist one analysis. Returns true on success — never throws. */
export async function saveAnalysis(report) {
  if (!configured()) return false;
  try {
    const res = await fetch(restUrl(), {
      method: 'POST',
      headers: headers({ Prefer: 'return=minimal' }),
      body: JSON.stringify(toRow(report)),
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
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
