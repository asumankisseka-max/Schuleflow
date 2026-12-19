// Netlify build: build the frontend, then apply DB migrations if DATABASE_URL is configured.
import { spawnSync } from 'node:child_process';

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

run('npx', ['vite', 'build']);

if (process.env.DATABASE_URL || process.env.MIGRATION_DATABASE_URL) {
  console.log('\nDATABASE_URL found — applying database migrations...');
  run('npx', ['tsx', 'scripts/migrate.ts']);
  console.log('\nEnsuring Super Admin account...');
  run('npx', ['tsx', 'scripts/bootstrap.ts']);
} else {
  console.warn(
    '\n⚠ DATABASE_URL is not set — skipping migrations. Set it in Netlify > Site configuration > Environment variables.'
  );
}
