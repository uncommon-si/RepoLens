import { listAnalyses } from '../lib/supabase.js';

export default async function sitemap() {
  const base = process.env.REPOLENS_BASE_URL || 'https://repo-lens-ecru.vercel.app';
  const rows = (await listAnalyses(50)) ?? [];
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    ...rows.map((row) => ({
      url: `${base}/report/${row.id}`,
      changeFrequency: 'weekly',
      priority: 0.5,
    })),
  ];
}
