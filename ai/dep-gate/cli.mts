import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { readOptionValue } from '../shared/cliArgs.mts';
import { checkLockfileChanges, gateNewDependencies, type Lockfile, type PackageManifest } from './gate.mts';
import { lookupNpmPackage } from './registry.mts';

const execFileAsync = promisify(execFile);

const MANIFESTS = ['package.json', 'app/package.json'] as const;
const LOCKFILES = ['package-lock.json', 'app/package-lock.json'] as const;

// Lockfiles run to a few MB; git show buffers the whole file.
const GIT_SHOW_MAX_BUFFER = 64 * 1024 * 1024;

function printUsage(): void {
  console.error(`Usage: npm run analyze:deps -- --base <git-ref>

Compare root package.json and app/package.json with a git ref (usually the PR base).
Only newly added dependency names are checked against the npm registry.

A new package fails when it does not exist, is younger than 7 days, or has fewer
than 1000 weekly downloads. Version bumps of packages already in the base are ignored.

package-lock.json and app/package-lock.json are compared with the same ref. Every new
or changed entry must have a resolved https URL on registry.npmjs.org and an integrity
hash. New lockfile entries that pass are listed for the reviewer.

Examples:
  npm run analyze:deps -- --base origin/main
  npm run analyze:deps -- --base <pull-request-base-sha>
`);
}

function parseManifest<T = PackageManifest>(raw: string, label: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${label} is not valid JSON`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return parsed as T;
}

function isMissingGitPath(error: unknown): boolean {
  const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : '';
  const message = error instanceof Error ? error.message : String(error);
  return /exists on disk|does not exist in/i.test(`${message}\n${stderr}`);
}

async function readBaseManifest<T = PackageManifest>(ref: string, file: string): Promise<T> {
  try {
    const { stdout } = await execFileAsync('git', ['show', `${ref}:${file}`], {
      encoding: 'utf8',
      maxBuffer: GIT_SHOW_MAX_BUFFER,
    });
    return parseManifest<T>(stdout, `${ref}:${file}`);
  } catch (error) {
    if (isMissingGitPath(error)) return {} as T;
    const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr).trim() : '';
    const detail = stderr || (error instanceof Error ? error.message : String(error));
    throw new Error(`Could not read ${file} from ${ref}. ${detail}`, { cause: error });
  }
}

async function readHeadManifest<T = PackageManifest>(file: string): Promise<T> {
  try {
    const raw = await readFile(file, 'utf8');
    return parseManifest<T>(raw, file);
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT') return {} as T;
    throw error;
  }
}

async function main(argv: string[]): Promise<number> {
  const args = argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    return 0;
  }

  let baseRef: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--base') {
      const parsed = readOptionValue(args, index, '--base');
      if (!parsed.ok) {
        console.error(parsed.error);
        printUsage();
        return 1;
      }
      baseRef = parsed.value;
      index = parsed.nextIndex;
      continue;
    }

    console.error(`Unknown option: ${arg}`);
    printUsage();
    return 1;
  }

  if (!baseRef) {
    console.error('Missing required option --base <git-ref>');
    printUsage();
    return 1;
  }

  try {
    const pairs = await Promise.all(
      MANIFESTS.map(async (label) => ({
        label,
        base: await readBaseManifest(baseRef, label),
        head: await readHeadManifest(label),
      })),
    );

    const result = await gateNewDependencies({
      pairs,
      lookup: lookupNpmPackage,
    });

    const lockfilePairs = await Promise.all(
      LOCKFILES.map(async (label) => ({
        label,
        base: await readBaseManifest<Lockfile>(baseRef, label),
        head: await readHeadManifest<Lockfile>(label),
      })),
    );
    const lockfileResult = checkLockfileChanges(lockfilePairs);

    if (lockfileResult.newPackages.length > 0) {
      console.error(`New lockfile packages to review (${lockfileResult.newPackages.length}):`);
      for (const item of lockfileResult.newPackages) {
        console.error(`  ${item}`);
      }
    }

    const violations = [...result.violations, ...lockfileResult.violations];
    if (violations.length > 0) {
      console.error('Dependency gate failed:');
      for (const item of violations) {
        console.error(item.message);
      }
      return 1;
    }

    console.error('Dependency gate passed.');
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    return 1;
  }
}

const exitCode = await main(process.argv);
process.exit(exitCode);
