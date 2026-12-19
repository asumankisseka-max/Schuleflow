import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { closeDbPool } from '../src/db/index.ts';
import { ensurePersistentSessionSecret, ensureSuperAdminSeeded } from '../src/db/seed.ts';

// Production bootstrap: creates the Super Admin account only (no demo school).
async function main() {
  await ensurePersistentSessionSecret();
  await ensureSuperAdminSeeded();
  console.log('Bootstrap complete: Super Admin account is ready.');
}

main()
  .catch((err) => {
    console.error('Bootstrap failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbPool();
  });
