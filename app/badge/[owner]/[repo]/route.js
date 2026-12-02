import { NextResponse } from 'next/server';
import { getLatestAnalysis } from '../../../../lib/supabase.js';
import { buildBadgeSvg, buildMissingBadgeSvg } from '../../../../lib/badge.js';

export const runtime = 'nodejs';

const NAME_RE = /^[A-Za-z0-9_.-]+$/;

export async function GET(_request, { params }) {
  const { owner, repo } = await params;
  if (!NAME_RE.test(owner ?? '') || !NAME_RE.test(repo ?? '')) {
    return new NextResponse('Bad request', { status: 400 });
  }
  const row = await getLatestAnalysis(owner, repo);
  const svg = row ? buildBadgeSvg({ score: row.score, grade: row.grade }) : buildMissingBadgeSvg();
  return new NextResponse(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
