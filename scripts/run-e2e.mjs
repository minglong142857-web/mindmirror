import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const database = join(mkdtempSync(join(tmpdir(), 'mindmirror-e2e-')), 'test.db');
const env = { ...process.env, DATABASE_URL: pathToFileURL(database).href };
for (const key of ['OPENAI_API_KEY', 'OPENAI_MODEL', 'OPENAI_BASE_URL', 'RESPONSES_API_KEY', 'RESPONSES_API_KEY']) env[key] = '';

const nextEnv = existsSync('next-env.d.ts') ? readFileSync('next-env.d.ts') : null;
try {
  for (const args of [
  ['--import', 'tsx', 'src/lib/db/prepare.ts'],
  ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
  ['--import', 'tsx', 'src/lib/db/seed.ts'],
  ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)],
  ]) {
    const result = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      break;
    }
  }
} finally {
  if (nextEnv && existsSync('next-env.d.ts') && !nextEnv.equals(readFileSync('next-env.d.ts'))) writeFileSync('next-env.d.ts', nextEnv);
}
