import { readFileSync } from 'node:fs';

/**
 * Read a unified diff on stdin (`git diff <base> HEAD`).
 * List every added line in a source file that starts a lint or type-check suppression comment:
 * an eslint-disable directive, a ts-ignore or a ts-expect-error. Exit 1 when any of them is not
 * approved, so a new suppression needs a person's attention; exit 0 otherwise.
 *
 * A suppression is approved when the PR description (PR_BODY, set by CI from the event payload)
 * has a line naming its file, then a reason, in the format quality-golden-path uses:
 *   Suppression added: <file> <what and why>, approved by <name>
 * The line records who approved it and why; nothing checks who wrote it.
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
    if (file && SOURCE.test(file) && DIRECTIVE.test(text)) found.push({ file, entry: `${file}:${line}: ${text.slice(1).trim()}` });
    line += 1;
  } else if (text.startsWith(' ')) {
    line += 1;
  }
}

// "Suppression added: <file> <what and why>, approved by <name>", with a name after "approved by".
// The greedy (.*) keeps everything before the last ", approved by". \r? because descriptions
// edited on GitHub use CRLF line endings.
const APPROVAL = /^\s*Suppression added:(.*),\s*approved by\s+\S.*$/;
const approvals = (process.env.PR_BODY ?? '')
  .split(/\r?\n/)
  .map((text) => ({ text: text.trim(), what: APPROVAL.exec(text)?.[1] }))
  .filter(({ what }) => what !== undefined);

// The file has to appear as a whole path: "app/src/a.ts" doesn't approve "app/src/a.tsx" or
// "old/app/src/a.ts", and "app/src/data.ts" doesn't approve "app/src/a.ts". Between the path and
// ", approved by" there has to be a reason with at least one letter or digit.
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const approvedBy = (file) => {
  const path = new RegExp(`(^|[\\s\`'"(])${escape(file)}($|[\\s\`'"),:;])`);
  return approvals.find(({ what }) => {
    const match = path.exec(what);
    if (!match) return false;
    // Whitespace, a closing quote or bracket alone is not a reason.
    return /\w/.test(what.slice(match.index + match[0].length));
  })?.text;
};

const unapproved = found.filter(({ file }) => !approvedBy(file));
for (const { file, entry } of found) {
  const approval = approvedBy(file);
  console.log(approval ? `${entry}\n  approved: ${approval}` : entry);
}
if (unapproved.length > 0) {
  console.log(`This pull request adds ${unapproved.length} unapproved suppression comment(s).`);
  console.log('Fix the cause instead, or have a code owner (.github/CODEOWNERS) review it and add a line');
  console.log('to the PR description: Suppression added: <file> <what and why>, approved by <name>');
  process.exit(1);
}
console.log(found.length > 0 ? 'Every new suppression comment is approved in the description.' : 'No new suppression comments.');
