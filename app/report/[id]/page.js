import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getAnalysisById } from '../../../lib/supabase.js';
import CopyBox from '../../copy-box';

export const dynamic = 'force-dynamic';

const BASE = process.env.REPOLENS_BASE_URL || 'https://repo-lens-ecru.vercel.app';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const row = await getAnalysisById(id);
  if (!row) return { title: 'Report not found — RepoLens' };
  return {
    title: `${row.owner}/${row.repo} — RepoLens score ${row.score}/100 (${row.grade})`,
    description: (row.report?.summary ?? 'Repo health report').slice(0, 160),
    openGraph: {
      title: `${row.owner}/${row.repo} scored ${row.score}/100 on RepoLens`,
      description: (row.report?.summary ?? '').slice(0, 160),
    },
  };
}

const SEV = { high: 0, medium: 1, low: 2 };

export default async function ReportPage({ params }) {
  const { id } = await params;
  const row = await getAnalysisById(id);
  if (!row) notFound();

  const r = row.report ?? {};
  const issues = (r.issues ?? [])
    .slice()
    .sort((a, b) => (SEV[a.severity] ?? 3) - (SEV[b.severity] ?? 3));
  const badgeUrl = `${BASE}/badge/${row.owner}/${row.repo}`;
  const badgeMarkdown = `[![RepoLens score](${badgeUrl})](${BASE}/report/${row.id})`;

  return (
    <main className="wrap">
      <section className="hero">
        <div className="logo">RepoLens report</div>
        <h1>
          {row.owner}/{row.repo}
        </h1>
        <p className="tagline">
          Score {row.score}/100 · grade {row.grade} · analyzed{' '}
          {new Date(row.created_at).toISOString().slice(0, 10)}
        </p>
      </section>

      <section className="section">
        <h2>What this repo is</h2>
        <p className="summary-text">{r.summary}</p>
        {r.stack?.length > 0 && (
          <div className="chips">
            {r.stack.map((s) => (
              <span className="chip" key={s.name}>
                <b>{s.name}</b>
              </span>
            ))}
          </div>
        )}
      </section>

      {issues.length > 0 && (
        <section className="section">
          <h2>Improvements — highest value first</h2>
          {issues.map((issue, i) => (
            <div className={`issue ${issue.severity}`} key={`${issue.id}-${i}`}>
              <div className="issue-top">
                <span className={`sev ${issue.severity}`}>{issue.severity.toUpperCase()}</span>
                <span className="issue-title">{issue.title}</span>
                <span className="issue-file">{issue.file}</span>
              </div>
              <p>
                <b>Why it matters:</b> {issue.why}
              </p>
              <p>
                <b>Fix:</b> {issue.fix}
              </p>
            </div>
          ))}
        </section>
      )}

      {r.strengths?.length > 0 && (
        <section className="section">
          <h2>Strengths</h2>
          <ul className="good-list">
            {r.strengths.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="section">
        <h2>Show this score in your README</h2>
        <p className="hint">Paste this into your README.md — it updates automatically.</p>
        <CopyBox text={badgeMarkdown} label="Copy badge markdown" />
      </section>

      <section className="section">
        <h2>Analyze your own repo</h2>
        <p className="hint">
          Free, no signup — get a score, a ranked fix list, and your own shareable report.
        </p>
        <Link href="/">
          <button type="button">Open RepoLens →</button>
        </Link>
      </section>

      <footer>
        <a href={BASE}>RepoLens</a> — understand any GitHub repo in seconds
      </footer>
    </main>
  );
}
