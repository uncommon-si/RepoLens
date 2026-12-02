/**
 * RepoLens README badges (shields.io-style SVG).
 * Pure functions — no I/O, so they are easy to unit-test.
 */

const GRADE_COLORS = {
  A: '#3fd68c',
  B: '#4cc9f0',
  C: '#ffb454',
  D: '#ff8c5c',
  F: '#ff5c72',
};

function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function twoToneSvg(left, right, rightColor, width) {
  const leftW = 74;
  const rightW = width - leftW;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="28" role="img" aria-label="${esc(left)}: ${esc(right)}">
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#1b2130"/><stop offset="1" stop-color="#12161f"/>
  </linearGradient>
  <rect width="${width}" height="28" rx="6" fill="url(#g)"/>
  <rect x="${leftW}" width="${rightW}" height="28" fill="${rightColor}"/>
  <rect x="${leftW}" width="${rightW}" height="28" rx="6" fill="${rightColor}"/>
  <rect x="${leftW}" width="6" height="28" fill="${rightColor}"/>
  <g font-family="Segoe UI, Ubuntu, Helvetica, Arial, sans-serif" font-size="12" font-weight="600">
    <text x="${leftW / 2}" y="19" fill="#e8ecf4" text-anchor="middle">${esc(left)}</text>
    <text x="${leftW + rightW / 2}" y="19" fill="#0b0e14" text-anchor="middle">${esc(right)}</text>
  </g>
</svg>`;
}

/** Score badge, e.g. "RepoLens | 96 / 100 · A" colored by grade. */
export function buildBadgeSvg({ score, grade }) {
  const color = GRADE_COLORS[grade] ?? GRADE_COLORS.F;
  return twoToneSvg('RepoLens', `${score} / 100 · ${grade}`, color, 172);
}

/** Shown when a repo has not been analyzed yet. */
export function buildMissingBadgeSvg() {
  return twoToneSvg('RepoLens', 'not analyzed yet', '#2a3247', 172);
}
