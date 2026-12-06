/**
 * Starts a real PostgreSQL server for local development WITHOUT Docker.
 *
 * It uses the `embedded-postgres` package, which downloads official PostgreSQL
 * binaries into node_modules. Data is stored in backend/.pgdata so it survives restarts.
 *
 *   npm run db:local          -> starts Postgres on port 5433 and keeps running (Ctrl+C to stop)
 *
 * It creates two databases: `kakawet` (development) and `kakawet_test` (automated tests).
 * If you already have PostgreSQL (or Docker), you do not need this script.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import path from 'node:path';

const port = Number(process.env.LOCAL_PG_PORT ?? 5433);
const dataDir = path.resolve(process.cwd(), '.pgdata');
const isFirstRun = !existsSync(path.join(dataDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'kakawet',
  password: 'kakawet',
  port,
  persistent: true,
  // Force UTF-8: on Windows the default would be WIN1252, which can't store emoji or many names.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  // DEVELOPMENT-ONLY speed-ups: skip waiting for the disk on every commit.
  // Never use these settings for a production database (a power cut could lose data).
  postgresFlags: ['-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'],
  onLog: () => {},
});

async function main() {
  if (isFirstRun) {
    console.log('First run: initialising a new PostgreSQL data directory...');
    await pg.initialise();
  }
  await pg.start();
  for (const db of ['kakawet', 'kakawet_test']) {
    try {
      await pg.createDatabase(db);
      console.log(`Created database "${db}"`);
    } catch {
      // Database already exists - that's fine.
    }
  }
  console.log(`\nPostgreSQL is running on port ${port}.`);
  console.log(`  DATABASE_URL=postgresql://kakawet:kakawet@localhost:${port}/kakawet`);
  console.log(`  TEST_DATABASE_URL=postgresql://kakawet:kakawet@localhost:${port}/kakawet_test`);
  console.log('\nPress Ctrl+C to stop.');

  const shutdown = async () => {
    console.log('\nStopping PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(async (err) => {
  console.error('Failed to start local PostgreSQL:', err);
  try {
    await pg.stop();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
