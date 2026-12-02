export default function robots() {
  const base = process.env.REPOLENS_BASE_URL || 'https://repo-lens-ecru.vercel.app';
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: `${base}/sitemap.xml`,
  };
}
