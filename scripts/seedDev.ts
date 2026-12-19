import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { closeDbPool } from '../src/db/index.ts';
import { ensureInitialTenantsSeeded } from '../src/db/seed.ts';

async function main() {
  console.log('Seeding development tenants and initial accounts...');
  await ensureInitialTenantsSeeded();
  console.log('Development seed completed.');
}

main()
  .catch((err) => {
    console.error('Development seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbPool();
  });
