import { readFileSync } from 'node:fs';

/**
 * Read a unified diff on stdin (`git diff <base> HEAD`).
 * List every added line in a source file that starts a lint or type-check suppression comment:
 * an eslint-disable directive, a ts-ignore or a ts-expect-error. Exit 1 when there is any, so
 * a new suppression needs a code owner's attention; exit 0 when there is none.
 */
const SOURCE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
// The directive has to open the comment, as ESLint and TypeScript require; prose that only
// mentions one later in a comment is not a suppression.
const DIRECTIVE = /(\/\/|\/\*)\s*(eslint-disable(-next-line|-line)?\b|@ts-ignore\b|@ts-expect-error\b)/;

const found = [];
let file = null;
let line = 0;
for (const text of readFileSync(0, 'utf8').split('\n')) {
  if (text.startsWith('+++ ')) {
    file = text.startsWith('+++ b/') ? text.slice('+++ b/'.length) : null;
    continue;
  }
  const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
  if (hunk) {
    line = Number(hunk[1]);
    continue;
  }
  if (text.startsWith('+')) {
    if (file && SOURCE.test(file) && DIRECTIVE.test(text)) found.push(`${file}:${line}: ${text.slice(1).trim()}`);
    line += 1;
  } else if (text.startsWith(' ')) {
    line += 1;
  }
}

if (found.length > 0) {
  console.log(`This pull request adds ${found.length} suppression comment(s):`);
  for (const entry of found) console.log(entry);
  console.log('Fix the cause instead, or ask a code owner (.github/CODEOWNERS) to review each one.');
  process.exit(1);
}
console.log('No new suppression comments.');
