import { NextResponse } from 'next/server';
import { parseRepoUrl, analyze } from '../../../lib/analyze.js';
import { fetchRepo, walkTree, readRepoFiles, fetchMeta, cleanupRepo } from '../../../lib/github.js';
import { buildReportMarkdown, buildReadmeDraft } from '../../../lib/markdown.js';
import { saveAnalysis } from '../../../lib/supabase.js';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  let parsed;
  try {
    parsed = parseRepoUrl(body.url);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }

  const token = typeof body.token === 'string' && body.token.trim() ? body.token.trim() : undefined;

  let dir;
  try {
    dir = await fetchRepo({ ...parsed, token });
    const tree = await walkTree(dir);
    const { files, sourceFiles } = await readRepoFiles(dir, tree);
    const meta = await fetchMeta({ ...parsed, token }); // never throws

    const report = analyze({ ...parsed, meta, tree, files, sourceFiles });
    report.readmeDraft = buildReadmeDraft(report);
    report.markdown = buildReportMarkdown(report);
    report.shareId = await saveAnalysis(report); // history is best-effort — never block the response
    return NextResponse.json(report);
  } catch (err) {
    const raw = String(err.message ?? 'Analysis failed.');
    const safe = token ? raw.replaceAll(token, '***') : raw;
    return NextResponse.json({ error: safe }, { status: 502 });
  } finally {
    await cleanupRepo(dir);
  }
}
