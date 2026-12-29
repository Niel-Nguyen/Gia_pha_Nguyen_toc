import { readFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const currentDir = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(currentDir, '..', 'drizzle');

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('[migrate] Missing DATABASE_URL environment variable.');
    process.exit(1);
  }

  console.log('[migrate] Connecting to MySQL database...');
  const connection = await mysql.createConnection({
    uri: databaseUrl,
    multipleStatements: true,
  });

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version varchar(120) NOT NULL,
        applied_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (version)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [appliedRows] = await connection.query<mysql.RowDataPacket[]>(
      'SELECT version FROM schema_migrations ORDER BY version ASC',
    );
    const applied = new Set(appliedRows.map((row) => String(row.version)));

    const entries = (await readdir(migrationsDir))
      .filter((name) => name.endsWith('.sql'))
      .sort();

    let appliedCount = 0;
    for (const file of entries) {
      if (applied.has(file)) {
        console.log(`[migrate] Skipping already applied ${file}`);
        continue;
      }

      const sql = await readFile(join(migrationsDir, file), 'utf8');
      console.log(`[migrate] Applying ${file}...`);
      await connection.query(sql);
      await connection.query('INSERT INTO schema_migrations (version) VALUES (?)', [file]);
      appliedCount += 1;
      console.log(`[migrate] Applied ${file}`);
    }

    console.log(`[migrate] Done. Newly applied migrations: ${appliedCount}.`);
  } finally {
    await connection.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown migration error';
  console.error(`[migrate] Failed: ${message}`);
  process.exit(1);
});
