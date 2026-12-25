import pg from 'pg';

const { Pool } = pg;

export type DbPool = pg.Pool;

export function createPool(databaseUrl: string): DbPool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 3_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected Postgres pool error:', err.message);
  });

  return pool;
}

export async function checkDbHealth(pool: Pick<DbPool, 'query'>): Promise<void> {
  await pool.query('SELECT 1');
}

export async function closePool(pool: DbPool): Promise<void> {
  await pool.end();
}
