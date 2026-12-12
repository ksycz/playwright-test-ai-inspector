import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// scripts/ci-result.mjs decides the single required check "CI result" from the other jobs.
function decide(needs: Record<string, string>): { code: number | null; out: string } {
  const json = JSON.stringify(Object.fromEntries(Object.entries(needs).map(([job, result]) => [job, { result }])));
  const run = spawnSync('node', ['scripts/ci-result.mjs'], { env: { ...process.env, NEEDS: json }, encoding: 'utf8' });
  return { code: run.status, out: run.stdout + run.stderr };
}

describe('CI result: one required check for the whole workflow', () => {
  it('CR-01: passes when every job succeeded or was skipped on purpose', () => {
    assert.equal(decide({ test: 'success', mutation: 'skipped', 'ai-provenance': 'success' }).code, 0);
  });

  it('CR-02: fails when any job failed, and names it', () => {
    const run = decide({ test: 'success', 'ai-provenance': 'failure' });
    assert.equal(run.code, 1);
    assert.match(run.out, /ai-provenance/);
  });

  it('CR-03: a cancelled job also fails the check', () => {
    assert.equal(decide({ test: 'cancelled' }).code, 1);
  });

  it('CR-04: missing or broken input fails instead of passing', () => {
    const empty = spawnSync('node', ['scripts/ci-result.mjs'], { env: { ...process.env, NEEDS: '' }, encoding: 'utf8' });
    assert.equal(empty.status, 1);
    assert.equal(decide({}).code, 1);
  });

  it('CR-05: "CI result" waits for every other job in the workflow', () => {
    const workflow = readFileSync('.github/workflows/playwright.yml', 'utf8');
    const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n'));
    const jobs = [...jobsSection.matchAll(/^ {2}([a-z][a-z-]*):$/gm)].map((match) => match[1]!).filter((job) => job !== 'ci-result');
    const ciResult = jobsSection.slice(jobsSection.indexOf('\n  ci-result:\n'));
    const needs = [...ciResult.slice(ciResult.indexOf('needs:'), ciResult.indexOf('runs-on:')).matchAll(/^\s+- ([a-z-]+)$/gm)].map((m) => m[1]);
    assert.ok(jobs.length >= 10, jobs.join(', '));
    assert.deepEqual(jobs.filter((job) => !needs.includes(job)), []);
  });

  it('CR-06: every job that runs npm ci waits for the dependency gate, and still runs when it was skipped', () => {
    const workflow = readFileSync('.github/workflows/playwright.yml', 'utf8');
    const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n'));
    const blocks = jobsSection.split(/^(?= {2}[a-z][a-z-]*:$)/m).slice(1);
    const installers = blocks.filter((block) => /^(?!\s*#).*\bnpm ci\b/m.test(block)).map((block) => ({
      job: block.match(/^ {2}([a-z-]+):$/m)![1]!,
      needs: block.match(/^ {4}needs: (.+)$/m)?.[1] ?? '',
      condition: block.match(/^ {4}if: (.+)$/m)?.[1] ?? '',
    }));
    assert.ok(installers.length >= 5, installers.map((i) => i.job).join(', '));
    const wrong = installers.filter(
      ({ needs, condition }) =>
        !/\bdep-gate\b/.test(needs) ||
        // A status function, or the implicit success() skips the job whenever dep-gate is skipped.
        !/(!cancelled\(\)|always\(\))/.test(condition) ||
        !condition.includes("needs.dep-gate.result == 'success'") ||
        !condition.includes("needs.dep-gate.result == 'skipped'"),
    );
    assert.deepEqual(wrong.map(({ job }) => job), []);
  });
  it('CR-07: the visual-baselines workflow runs the dependency gate before it installs anything', () => {
    const workflow = readFileSync('.github/workflows/update-visual-baselines.yml', 'utf8');
    const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n'));
    const blocks = jobsSection.split(/^(?= {2}[a-z][a-z-]*:$)/m).slice(1);
    const jobs = blocks.map((block) => ({
      job: block.match(/^ {2}([a-z-]+):$/m)![1]!,
      needs: block.match(/^ {4}needs: (.+)$/m)?.[1] ?? '',
      condition: block.match(/^ {4}if: (.+)$/m)?.[1] ?? '',
      installs: /^(?!\s*#).*\bnpm ci\b/m.test(block),
      body: block,
    }));
    const gate = jobs.find(({ job }) => job === 'dep-gate');
    assert.ok(gate, jobs.map(({ job }) => job).join(', '));
    assert.equal(gate.installs, false);
    assert.match(gate.body, /ai\/dep-gate\/cli\.mts --base /);
    const installers = jobs.filter(({ installs }) => installs);
    assert.ok(installers.length >= 1);
    // The gate is never skipped here, so a plain needs (implicit success()) fails closed.
    const wrong = installers.filter(
      ({ needs, condition }) => !/\bdep-gate\b/.test(needs) || /skipped|always\(\)|cancelled\(\)/.test(condition),
    );
    assert.deepEqual(wrong.map(({ job }) => job), []);
  });

  it('CR-08: each dependency gate runs the base branch\'s gate code against the PR checkout', () => {
    for (const file of ['.github/workflows/playwright.yml', '.github/workflows/update-visual-baselines.yml']) {
      const workflow = readFileSync(file, 'utf8');
      const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n'));
      const gate = jobsSection.split(/^(?= {2}[a-z][a-z-]*:$)/m).find((block) => /^ {2}dep-gate:$/m.test(block));
      assert.ok(gate, `${file}: no dep-gate job`);
      const code = gate.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
      const steps = code.split(/^(?= {6}- )/m);
      // A second checkout of the base commit, in its own folder, without the job's token.
      const trusted = steps.find((step) => /actions\/checkout@/.test(step) && /^\s+path: trusted$/m.test(step));
      assert.ok(trusted, `${file}: no checkout with path: trusted`);
      assert.match(trusted, /^\s+ref: \$\{\{ (github\.event\.pull_request\.base\.sha|steps\.base\.outputs\.sha) \}\}$/m, file);
      assert.match(trusted, /^\s+persist-credentials: false$/m, file);
      // The gate runs from the trusted copy with node directly: npm run would read the PR's package.json and .npmrc.
      assert.match(code, /^\s+node-version-file: trusted\/\.nvmrc$/m, file);
      assert.match(code, /node --experimental-strip-types trusted\/ai\/dep-gate\/cli\.mts --base /, file);
      assert.doesNotMatch(code, /npm run analyze:deps/, file);
      assert.doesNotMatch(code, /(?<!trusted\/)ai\/dep-gate\/cli\.mts/, file);
      assert.doesNotMatch(code, /working-directory: trusted/, file);
    }
  });

  // The changes job's run_ci decides whether dep-gate runs, and installing jobs accept a skipped
  // gate; ci-result decides the required check. Both scripts come from the base commit on a PR.
  function jobCode(name: string): string {
    const workflow = readFileSync('.github/workflows/playwright.yml', 'utf8');
    const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n'));
    const block = jobsSection.split(/^(?= {2}[a-z][a-z-]*:$)/m).find((b) => new RegExp(`^  ${name}:$`, 'm').test(b));
    assert.ok(block, `no ${name} job`);
    return block.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
  }
  function trustedCheckout(code: string): string {
    const step = code.split(/^(?= {6}- )/m).find((s) => /actions\/checkout@/.test(s) && /^\s+path: trusted$/m.test(s));
    assert.ok(step, 'no checkout with path: trusted');
    assert.match(step, /^\s+persist-credentials: false$/m);
    return step;
  }

  it('CR-09: the changes job decides run_ci with the base branch\'s should-run-ci.mjs', () => {
    const code = jobCode('changes');
    assert.match(trustedCheckout(code), /^\s+ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}$/m);
    assert.match(code, /^\s+node-version-file: trusted\/\.nvmrc$/m);
    assert.match(code, /\| node trusted\/scripts\/should-run-ci\.mjs\)/);
    assert.doesNotMatch(code, /node (?!trusted\/)\S*should-run-ci\.mjs/);
    assert.doesNotMatch(code, /npm run/);
  });

  it('CR-10: "CI result" runs the base branch\'s ci-result.mjs on a pull request', () => {
    const code = jobCode('ci-result');
    // On push and schedule there is no PR: the commit being run is already the trusted ref.
    assert.match(trustedCheckout(code), /^\s+ref: \$\{\{ github\.event\.pull_request\.base\.sha \|\| github\.sha \}\}$/m);
    assert.match(code, /^\s+node-version-file: trusted\/\.nvmrc$/m);
    assert.match(code, /^\s+run: node trusted\/scripts\/ci-result\.mjs$/m);
    assert.doesNotMatch(code, /node (?!trusted\/)\S*ci-result\.mjs/);
    assert.doesNotMatch(code, /npm run/);
  });

  it('CR-11: run_ci comes from its own step, and no should-run script runs from the PR checkout', () => {
    const code = jobCode('changes');
    assert.match(code, /^ {6}run_ci: \$\{\{ steps\.ci\.outputs\.run_ci \}\}$/m);
    const steps = code.split(/^(?= {6}- )/m);
    const ci = steps.find((step) => /^\s+id: ci$/m.test(step));
    assert.ok(ci, 'no step with id: ci');
    // Only the trusted script runs in that step, so nothing from the PR writes to its output file.
    const scripts = [...ci.matchAll(/node ([^\s)"]+)/g)].map((m) => m[1]);
    assert.deepEqual(scripts, ['trusted/scripts/should-run-ci.mjs']);
    // Every decision script is called through a directory that is trusted/scripts on a pull request.
    assert.doesNotMatch(code, /node scripts\/should-run-/);
    assert.match(code, /^\s+dir=trusted\/scripts$/m);
    // An output is written only if it is exactly true or false, so a script cannot add lines.
    for (const step of steps.filter((step) => /GITHUB_OUTPUT/.test(step))) {
      assert.match(step, /true\|false\) ;;/, step.split('\n')[0]);
    }
  });
});
