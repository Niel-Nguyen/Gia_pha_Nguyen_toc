import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import {
  MySqlFamilyRepository,
  MemoryFamilyRepository,
  SEED_CLAN_ID,
  schema,
  seedClan,
  seedEvents,
  seedParentChildEdges,
  seedPeople,
  seedRevisions,
  seedUnionEdges,
} from '@giapha/db';
import { buildApp } from './app';

const port = Number(process.env.PORT ?? 3001);
const jwtSecret = process.env.MANUS_JWT_SECRET ?? '';
const databaseUrl = process.env.DATABASE_URL ?? '';
const enableLocalDevAuth =
  process.env.NODE_ENV === 'development' &&
  process.env.LOCAL_DEV_AUTH === 'true' &&
  Boolean(jwtSecret) &&
  Boolean(databaseUrl);

async function start(): Promise<void> {
  if (!databaseUrl) {
    console.warn(
      '[api] DATABASE_URL is not set; starting with in-memory sample repository (read/write resets on restart).',
    );
    const memoryRepo = new MemoryFamilyRepository({
      clans: [seedClan],
      people: seedPeople,
      parentChildEdges: seedParentChildEdges,
      unionEdges: seedUnionEdges,
      events: seedEvents,
      revisions: seedRevisions,
    });
    const app = buildApp({
      repo: memoryRepo,
      jwtSecret,
      defaultClanId: SEED_CLAN_ID,
      enableLocalDevAuth,
      logger: true,
    });
    await app.listen({ host: '127.0.0.1', port });
    return;
  }

  const pool = mysql.createPool({ uri: databaseUrl, connectionLimit: 5 });
  const db = drizzle(pool, { schema, mode: 'default' });
  const repo = new MySqlFamilyRepository(db);
  const app = buildApp({
    repo,
    jwtSecret,
    defaultClanId: SEED_CLAN_ID,
    enableLocalDevAuth,
    logger: true,
  });

  await app.listen({ host: '127.0.0.1', port });
}

start().catch((error: unknown) => {
  console.error('[api] Failed to start server:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
