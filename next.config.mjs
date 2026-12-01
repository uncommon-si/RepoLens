/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 'tar' is loaded from node_modules at runtime (it does dynamic requires that
  // don't survive bundling). Vercel installs dependencies, so this is safe there.
  serverExternalPackages: ['tar'],
};

export default nextConfig;
