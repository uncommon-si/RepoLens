import { ImageResponse } from 'next/og';
import { getAnalysisById } from '../../../lib/supabase.js';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }) {
  const { id } = await params;
  const row = await getAnalysisById(id);
  const score = row?.score ?? '?';
  const grade = row?.grade ?? '?';
  const name = row ? `${row.owner}/${row.repo}` : 'RepoLens report';
  const color =
    grade === 'A' ? '#3fd68c' : grade === 'B' ? '#4cc9f0' : grade === 'C' ? '#ffb454' : '#ff5c72';

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 80,
        background: 'linear-gradient(135deg, #0b0e14 0%, #151a25 60%, #1c1440 100%)',
        color: '#e8ecf4',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', fontSize: 36, color: '#98a2b8', letterSpacing: 4 }}>
        REPOLENS
      </div>
      <div style={{ display: 'flex', fontSize: 64, marginTop: 16 }}>{name}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 40 }}>
        <div style={{ display: 'flex', fontSize: 160, fontWeight: 800, color }}>{score}</div>
        <div style={{ display: 'flex', fontSize: 60, color: '#98a2b8', marginLeft: 16 }}>/ 100</div>
        <div
          style={{
            display: 'flex',
            fontSize: 56,
            fontWeight: 800,
            color: '#0b0e14',
            background: color,
            borderRadius: 20,
            padding: '6px 28px',
            marginLeft: 40,
          }}
        >
          {grade}
        </div>
      </div>
      <div style={{ display: 'flex', fontSize: 34, color: '#98a2b8', marginTop: 40 }}>
        Analyze your own repo → repo-lens-ecru.vercel.app
      </div>
    </div>,
    size
  );
}
