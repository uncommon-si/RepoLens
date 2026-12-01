import { NextResponse } from 'next/server';
import { listAnalyses } from '../../../lib/supabase.js';

export const runtime = 'nodejs';

export async function GET() {
  const rows = await listAnalyses(20);
  // null = history unavailable (not configured / unreachable) — the UI hides the section.
  return NextResponse.json(rows ?? [], {
    headers: { 'Cache-Control': 'no-store' },
  });
}
