'use client';

import { useEffect, useState } from 'react';
import CopyBox from './copy-box';
import { parseRepoUrl } from '../lib/analyze.js';

const SEV_ORDER = { high: 0, medium: 1, low: 2 };

function Gauge({ score }) {
  const r = 46;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (score.value / 100) * circumference;
  const color =
    score.value >= 80 ? 'var(--good)' : score.value >= 60 ? 'var(--medium)' : 'var(--high)';
  return (
    <div className="gauge">
      <svg width="108" height="108" viewBox="0 0 108 108">
        <circle cx="54" cy="54" r={r} fill="none" stroke="var(--card-border)" strokeWidth="9" />
        <circle
          cx="54"
          cy="54"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="value">
        {score.value}
        <small>/ 100</small>
      </div>
    </div>
  );
}

function IssueCard({ issue }) {
  return (
    <div className={`issue ${issue.severity}`}>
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
  );
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [state, setState] = useState('idle'); // idle | loading | done | error
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState(null);

  useEffect(() => {
    // Prefill the input from /?url=https://github.com/owner/repo (share links use this).
    const fromQuery = new URLSearchParams(window.location.search).get('url');
    if (fromQuery) setUrl(fromQuery);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/history')
      .then((r) => r.json())
      .then((rows) => {
        if (!cancelled) setHistory(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function refreshHistory() {
    fetch('/api/history')
      .then((r) => r.json())
      .then((rows) => setHistory(Array.isArray(rows) ? rows : []))
      .catch(() => {});
  }

  async function analyze(e) {
    e.preventDefault();
    try {
      parseRepoUrl(url);
    } catch {
      return; // unusable input: stay silent — no error message by design
    }
    setState('loading');
    setError('');
    setReport(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, token: token || undefined }),
      });
      const data = await res.json();
      if (res.status === 400) {
        setState('idle'); // validation issues produce no message at all
        return;
      }
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong.');
      setReport(data);
      setState('done');
      refreshHistory();
    } catch (err) {
      setError(err.message);
      setState('error');
    }
  }

  async function copyReport() {
    if (!report?.markdown) return;
    await navigator.clipboard.writeText(report.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function downloadReport() {
    if (!report?.markdown) return;
    const blob = new Blob([report.markdown], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `repolens-${report.repo.owner}-${report.repo.name}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const shareUrl = report?.shareId
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/report/${report.shareId}`
    : '';
  const badgeMarkdown =
    report && typeof window !== 'undefined'
      ? `[![RepoLens score](${window.location.origin}/badge/${report.repo.owner}/${report.repo.name})](${shareUrl})`
      : '';

  return (
    <main className="wrap">
      <section className="hero">
        <div className="logo">
          <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="27" cy="27" r="13" fill="none" stroke="#7c5cff" strokeWidth="6" />
            <line
              x1="37"
              y1="37"
              x2="52"
              y2="52"
              stroke="#7c5cff"
              strokeWidth="7"
              strokeLinecap="round"
            />
          </svg>
          RepoLens
        </div>
        <h1>
          Understand any GitHub repo
          <br />
          <span className="grad">in seconds.</span>
        </h1>
        <p className="tagline">
          Paste a repository URL and get a plain-English explanation, a health score, and a ranked
          list of concrete improvements — each with the exact file to touch and why it matters.
        </p>
      </section>

      <form className="form-card" onSubmit={analyze}>
        <div className="url-row">
          <input
            type="text"
            placeholder="https://github.com/owner/repo"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
            aria-label="GitHub repository URL"
          />
          <button type="submit" disabled={state === 'loading' || !url.trim()}>
            {state === 'loading' ? 'Analyzing…' : 'Analyze repo'}
          </button>
        </div>
        <details className="token">
          <summary>Optional: add a GitHub token (raises API limits, enables private repos)</summary>
          <input
            type="password"
            placeholder="ghp_… (kept only for this request — never stored)"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
          />
        </details>
        <p className="hint">
          Tip: analysis works on public repos without a token — metadata like stars may be skipped
          when GitHub’s anonymous rate limit is reached.
        </p>
        {state === 'error' && <div className="error-box">{error}</div>}
      </form>

      {state === 'loading' && (
        <div className="loading">
          <div className="spinner" />
          Cloning the repo, scanning files, and ranking improvements…
        </div>
      )}

      {state === 'done' && report && (
        <>
          <section className="section">
            <div className="repo-head">
              <a className="repo-name" href={report.repo.url} target="_blank" rel="noreferrer">
                {report.repo.owner}/{report.repo.name} ↗
              </a>
              <button className="ghost" type="button" onClick={copyReport}>
                {copied ? 'Copied ✓' : 'Copy report'}
              </button>
            </div>
            {report.meta ? (
              <div className="chips">
                <span className="chip">
                  <b>⭐ {report.meta.stars.toLocaleString()}</b> stars
                </span>
                <span className="chip">
                  <b>{report.meta.forks.toLocaleString()}</b> forks
                </span>
                {report.meta.language && (
                  <span className="chip">
                    main language: <b>{report.meta.language}</b>
                  </span>
                )}
                {report.meta.license && (
                  <span className="chip">
                    license: <b>{report.meta.license}</b>
                  </span>
                )}
                {report.meta.pushedAt && (
                  <span className="chip">
                    last push: <b>{report.meta.pushedAt.slice(0, 10)}</b>
                  </span>
                )}
                {report.meta.topics?.slice(0, 4).map((t) => (
                  <span className="chip" key={t}>
                    #{t}
                  </span>
                ))}
              </div>
            ) : (
              <p className="hint">ℹ️ {report.metaNote}</p>
            )}
          </section>

          <section className="section">
            <h2>Health score</h2>
            <div className="score-row">
              <Gauge score={report.score} />
              <div className="verdict">
                <strong>
                  Grade {report.score.grade}
                  <span
                    className="grade-badge"
                    style={{
                      background: 'rgba(124,92,255,0.15)',
                      color: 'var(--accent-2)',
                    }}
                  >
                    {report.score.label}
                  </span>
                </strong>
                <p>
                  {report.issues.length} improvement{report.issues.length === 1 ? '' : 's'} found ·{' '}
                  {report.strengths.length} strength{report.strengths.length === 1 ? '' : 's'}{' '}
                  detected. The list below is sorted with the highest-value fixes first.
                </p>
              </div>
            </div>
          </section>

          <section className="section">
            <h2>What this repo is</h2>
            <p className="summary-text">{report.summary}</p>
            {report.stack.length > 0 && (
              <div className="chips">
                {report.stack.map((s) => (
                  <span className="chip" key={s.name} title={s.detail}>
                    <b>{s.name}</b>
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="section">
            <h2>Improvements — highest value first</h2>
            {report.issues.length === 0 ? (
              <ul className="good-list">
                <li>No issues found. This repo is in excellent shape!</li>
              </ul>
            ) : (
              report.issues
                .slice()
                .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity])
                .map((issue, i) => <IssueCard key={`${issue.id}-${i}`} issue={issue} />)
            )}
          </section>

          {report.strengths.length > 0 && (
            <section className="section">
              <h2>What it already does well</h2>
              <ul className="good-list">
                {report.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="section">
            <h2>Structure & stats</h2>
            <div className="grid2">
              <pre className="tree">
                {report.structure.topLevelDirs.length
                  ? report.structure.topLevelDirs.map((d) => `${d}/`).join('\n')
                  : '(single-folder project)'}
                {'\n\n'}
                {report.structure.sampleFiles.join('\n')}
              </pre>
              <div>
                <p className="hint">
                  <b>{report.structure.fileCount.toLocaleString()}</b> files in the repository
                  (dependency and build folders excluded).
                </p>
                <details className="readme">
                  <summary>📄 Draft README scaffold for this repo</summary>
                  <pre className="tree">{report.readmeDraft}</pre>
                </details>
              </div>
            </div>
            <div className="actions">
              <button className="ghost" type="button" onClick={copyReport}>
                {copied ? 'Copied ✓' : 'Copy report as Markdown'}
              </button>
              <button className="ghost" type="button" onClick={downloadReport}>
                Download .md
              </button>
            </div>
          </section>
        </>
      )}

      {state === 'done' && report && (
        <section className="section">
          <h2>Spread the word</h2>
          <p className="hint">
            This report has a permanent public link, and your repo can show its live score in a
            README badge — both update automatically when you re-analyze.
          </p>
          {report.shareId ? (
            <>
              <CopyBox text={shareUrl} label="Copy shareable report link" />
              <CopyBox text={badgeMarkdown} label="Copy README badge" />
            </>
          ) : (
            <p className="hint">History is not configured, so share links are unavailable.</p>
          )}
        </section>
      )}

      {history !== null && history.length > 0 && (
        <section className="section">
          <h2>Recent analyses</h2>
          <p className="hint">Saved automatically — track how repos improve over time.</p>
          <div
            className="chips"
            style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}
          >
            {history.map((row) => (
              <a
                key={row.id}
                href={row.repo_url}
                target="_blank"
                rel="noreferrer"
                className="chip"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  textDecoration: 'none',
                  padding: '10px 14px',
                }}
              >
                <span>
                  <b>
                    {row.owner}/{row.repo}
                  </b>
                  <span style={{ marginLeft: 10, fontSize: 12 }}>
                    {new Date(row.created_at).toLocaleDateString()} · {row.issue_count} issue
                    {row.issue_count === 1 ? '' : 's'}
                  </span>
                </span>
                <span
                  className="sev"
                  style={{
                    background:
                      row.score >= 80
                        ? 'rgba(63,214,140,0.15)'
                        : row.score >= 60
                          ? 'rgba(255,180,84,0.15)'
                          : 'rgba(255,92,114,0.15)',
                    color:
                      row.score >= 80
                        ? 'var(--good)'
                        : row.score >= 60
                          ? 'var(--medium)'
                          : 'var(--high)',
                  }}
                >
                  {row.score}/100 · {row.grade}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      <footer>
        Built with Next.js · automated heuristics — always review suggestions before applying them
      </footer>
    </main>
  );
}
