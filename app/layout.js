import './globals.css';

export const metadata = {
  title: 'RepoLens — understand any GitHub repo in seconds',
  description:
    'Paste a GitHub repo URL and get a plain-English explanation plus a ranked list of concrete improvements.',
  icons: {
    icon: 'data:image/svg+xml,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0d1117"/><circle cx="27" cy="27" r="13" fill="none" stroke="#7c5cff" stroke-width="6"/><line x1="37" y1="37" x2="52" y2="52" stroke="#7c5cff" stroke-width="7" stroke-linecap="round"/></svg>`
    ),
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
