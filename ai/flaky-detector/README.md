# Flaky Test Detector (Phase 4)

Offline CLI that reads a Playwright **JSON** report and flags:

- **Flaky** — failed on an earlier attempt, then passed on retry
- **Hard fail (unexpected)** — failed on all attempts

## One-command flow

```bash
# After a suite run (JSON reporter writes test-results/playwright-results.json)
npm run analyze:flaky

# Against a fixture
npm run analyze:flaky -- ai/flaky-detector/fixtures/flaky-then-pass.json
```

## Commands

```bash
npm run test:ai
npm run analyze:flaky
npm run analyze:flaky -- test-results/playwright-results.json --out ai-reports/flaky.md
npm run analyze:flaky -- ai/flaky-detector/fixtures/flaky-then-pass.json --format html   # styled page
npm run analyze:flaky -- ai/flaky-detector/fixtures/flaky-then-pass.json --format both   # .md and .html
```

`--format md` (default) also prints the Markdown to the terminal. `html` and `both` only print the file paths. Test titles and error text are HTML-escaped (P4-M2-09).

## How to produce the JSON report

Configured in `playwright.config.ts` as:

```ts
['json', { outputFile: 'test-results/playwright-results.json' }]
```

Pull requests and local runs use `retries: 0`, so the data comes from the nightly run (`.github/workflows/nightly-flaky.yml`): every suite with `--retries=2`. Download its `nightly-flaky` artifact and run `npm run analyze:flaky -- playwright-results.json`. With `CI` set, `failOnFlakyTests` makes that run fail when a test is flaky. Locally: `CI=true npm test -- --retries=2`.

## Fixtures

- `fixtures/flaky-then-pass.json` — failed then passed
- `fixtures/hard-fail.json` — failed all retries
- `fixtures/all-pass.json` — stable pass
