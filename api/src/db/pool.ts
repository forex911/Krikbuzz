import pg from 'pg';

const { Pool } = pg;

export type DbPool = pg.Pool;

export interface CreatePoolOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

export interface PoolStats {
  totalCount: number;
  idleCount: number;
  waitingCount: number;
}

export function createPool(
  databaseUrl: string,
  options?: CreatePoolOptions,
): DbPool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: options?.max ?? 10,
    min: 0,
    idleTimeoutMillis: options?.idleTimeoutMillis ?? 10_000,
    connectionTimeoutMillis: options?.connectionTimeoutMillis ?? 10_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected Postgres pool error:', err.message);
  });

  return pool;
}

export function getPoolStats(pool: Pick<DbPool, 'totalCount' | 'idleCount' | 'waitingCount'>): PoolStats {
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
}

export async function checkDbHealth(pool: Pick<DbPool, 'query'>): Promise<void> {
  await pool.query('SELECT 1');
}

export async function closePool(pool: DbPool): Promise<void> {
  await pool.end();
}
