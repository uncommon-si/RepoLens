# Contributing to RepoLens

Thanks for your interest! Issues and pull requests are welcome. This project
is deliberately small and readable — a good first open-source contribution.

## Development setup

```bash
git clone https://github.com/uncommon-si/RepoLens.git
cd RepoLens
npm install
cp .env.example .env.local   # optional — see the README for variables
npm run dev                  # http://localhost:3000
```

## Before you submit a PR

Run the full check suite and make sure everything is green:

```bash
npm run format:check   # code style (Prettier)
npm run lint           # correctness rules (ESLint)
npm test               # unit tests (node:test)
npm run build          # production build
```

CI runs exactly these four checks on every push and pull request.

## Guidelines

- **Keep changes focused.** One feature or fix per pull request — they are
  much easier to review and merge.
- **Add tests for behavior changes.** The analysis engine (`lib/analyze.js`)
  is pure and easy to test; new checks should come with a test in `tests/`.
- **New detection patterns are especially welcome.** If you add one to
  `RISKY_PATTERNS`, include example code it should (and should *not*) match —
  false positives are our top quality concern. Mark intentional pattern
  strings with `// repolens-ignore` so the scanner doesn't flag its own rules.
- **Commit messages** should say *why* the change exists, not just what
  changed.

## Reporting bugs

Open an issue with:

1. The repository URL you analyzed (if relevant)
2. What you expected vs. what happened
3. Your environment (browser / Node version)

## License

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE).
