# RepoLens

> Paste a GitHub repo URL, get a plain-English explanation and a ranked list of concrete improvements — each with the exact file to touch and why it matters.

## What it does

RepoLens takes any public GitHub repository and produces:

- **What this repo is** — a plain-language summary of purpose, stack, and structure
- **Health score (0–100)** with a letter grade
- **Improvements ranked highest-value first** — bugs, risky code, missing tests, docs gaps, and DX fixes, each with a `file:line` location, why it matters, and a suggested fix
- **Strengths** — what the repo already does well
- **A starter README scaffold** generated from the detected stack
- **Copy / download the report as Markdown**
- **Analysis history** (Supabase) — every run is saved so you can track scores over time

## Tech stack

- **Next.js 15** (App Router) + **React 19** — UI and API route
- **codeload tarball download** (with `git clone` fallback) — repo content collection: serverless-safe, no API rate limits
- **GitHub REST API** — optional metadata (stars, description, topics)
- **node:test** — unit tests for the analysis engine, zero test dependencies

## Getting started

```bash
npm install
cp .env.example .env   # optional: add a GitHub token
npm run dev            # http://localhost:3000
```

## Testing

```bash
npm test
```

## Project structure

```
app/                  # Next.js UI + the /api/analyze route
  api/analyze/        # POST endpoint: URL in → report JSON out
  page.js             # single-page UI
lib/
  analyze.js          # pure analysis engine (no I/O — fully unit-tested)
  github.js           # fetch repo (tarball), walk tree, read files, metadata
  markdown.js         # report + README-draft renderers
  supabase.js         # analysis history (PostgREST client, degrades gracefully)
tests/                # node:test suites for the engine + tarball extraction
.github/workflows/    # CI: npm ci → npm test → npm build
```

## How the analysis works

1. **Download** the repo as a `.tar.gz` from GitHub's codeload service (works on serverless hosts like Vercel that have no `git` binary, and is not subject to the REST API rate limit), with a shallow `git clone` as fallback. A token enables private repos and metadata.
2. **Walk the tree**, skipping `node_modules`/build folders.
3. **Read key files** (README, LICENSE, manifests, CI configs) plus a **sample of up to 40 source files** spread across the repo.
4. **Run checks**: presence checks (tests, CI, license, lockfile…), content checks (env vars without `.env.example`), and risky-pattern scans (`eval`, shell interpolation, SQL concatenation, XSS sinks, hardcoded secrets).
5. **Score** starts at 100 and drops by severity weight (high −12, medium −6, low −2); issues are sorted highest-value first.

## Environment variables

| Variable       | Required | Purpose                                                        |
| -------------- | -------- | -------------------------------------------------------------- |
| `GITHUB_TOKEN` | No       | Raises GitHub API rate limit 60 → 5000/hr; enables private repos |
| `SUPABASE_URL` | No       | Supabase project URL — enables analysis history                |
| `SUPABASE_KEY` | No       | Supabase publishable key (server-side use only)                |

The token is used only for the request you send it with and is never stored or logged.

## Limitations

- Pattern-based detection is heuristic — expect occasional false positives (especially the "possible hardcoded credential" check); always review before applying fixes. You can silence a specific line with a `repolens-ignore` comment.
- Very large repositories (> ~60s to clone) are rejected.
- Analysis is static; it does not run the project's code.

## Roadmap

- [ ] LLM-powered natural-language summaries (pluggable via API key)
- [ ] Historical comparison ("did this repo improve since last scan?")
- [ ] Support for GitLab / Bitbucket URLs

## Spread the word

RepoLens grows through what it produces — no marketing required:

- **README badge** (updates automatically after every analysis):
  ```markdown
  [![RepoLens score](https://repo-lens-ecru.vercel.app/badge/OWNER/REPO)](https://repo-lens-ecru.vercel.app/report/REPORT_ID)
  ```
- **Shareable reports** — every analysis gets a permanent public URL with a
  rich link preview. Share reports in PRs, reviews, and applications; the
  footer link recruits the next user.
- **GitHub Action** — print the score in every PR's job summary
  ([usage](#use-the-github-action)):
  ```yaml
  - uses: uncommon-si/RepoLens@main
    with:
      min_score: '80' # optional gate
  ```

### Use the GitHub Action

```yaml
jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: uncommon-si/RepoLens@main
        with:
          min_score: '80'
```

The action posts the score and top improvements to the job summary, sets a
`score` output, and fails when the score drops below `min_score`.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for
setup, the check suite, and guidelines (new detection patterns are especially welcome!).

## License

[MIT](LICENSE)
