## What changed

<!-- A short, easy description of what is added or different. Plain words, one small paragraph. -->

## What problem it solves

<!-- Why this change exists: the bug, gap, or risk it addresses. -->

## How to test locally

```bash
git fetch origin <branch> && git switch <branch>
nvm install && nvm use
npm run setup
```

<!-- The exact commands to run and what you should see. Name the suite that covers the change (test:smoke, test:e2e, test:api, test:visual, test:ai) and any manual step in npm run dev. -->

<!-- If this PR adds an eslint-disable, @ts-ignore or @ts-expect-error comment, the "New suppression comments" check fails until a code owner has reviewed it and this description has one line per file, with the reason after the file, in this format:
Suppression added: <file> <what and why>, approved by <name>
-->

## Risk

<!-- Low / Medium / High, then what could go wrong and how it's limited. "None" for docs-only changes. -->
