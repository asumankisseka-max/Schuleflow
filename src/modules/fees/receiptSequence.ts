import { sql } from 'drizzle-orm';
import { feeReceiptSequences } from '../../db/schema.ts';

/**
 * Generates an atomic, gap-free sequential receipt number per school per year.
 * Uses PostgreSQL INSERT ... ON CONFLICT DO UPDATE ... RETURNING inside the caller's transaction
 * so concurrent cashiers never receive the same receipt number.
 */
export async function allocateNextReceiptNumber(
  tx: {
    execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
  },
  schoolId: string,
  schoolCode: string,
  year: number = new Date().getFullYear()
): Promise<string> {
  const id = `${schoolId}:${year}`;
  // Drizzle executes inside the active tenant-scoped transaction
  const rows = (await tx.execute(sql`
    INSERT INTO ${feeReceiptSequences} (id, school_id, year, next_seq, updated_at)
    VALUES (${id}, ${schoolId}, ${year}, 2, now())
    ON CONFLICT (school_id, year) DO UPDATE
    SET next_seq = ${feeReceiptSequences}.next_seq + 1,
        updated_at = now()
    RETURNING next_seq - 1 AS allocated_seq
  `)) as unknown as Array<{ allocated_seq: number | string }>;

  const seq = Number(rows[0]?.allocated_seq ?? 1);
  const cleanCode = (schoolCode || 'SCH').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
  return `RCP-${cleanCode}-${year}-${String(seq).padStart(5, '0')}`;
}
