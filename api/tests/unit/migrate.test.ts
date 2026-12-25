import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations, type MigrationClient, type MigrationPool } from '../../src/db/migrate.js';

function createFakePool(initialApplied: string[] = [], failOnSql?: string): {
  pool: MigrationPool;
  queries: string[];
  applied: Set<string>;
} {
  const applied = new Set<string>(initialApplied);
  const queries: string[] = [];
  let inTx = false;
  let pendingInsert: string | null = null;

  const client: MigrationClient = {
    async query<T extends pg.QueryResultRow = pg.QueryResultRow>(
      text: string,
      values?: unknown[],
    ): Promise<{ rows: T[] }> {
      const normalized = text.trim();
      queries.push(normalized);

      if (normalized.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations')) {
        return { rows: [] };
      }
      if (normalized === 'SELECT filename FROM schema_migrations') {
        const rows = [...applied].map((filename) => ({ filename }) as unknown as T);
        return { rows };
      }
      if (normalized === 'BEGIN') {
        inTx = true;
        pendingInsert = null;
        return { rows: [] };
      }
      if (normalized === 'COMMIT') {
        if (pendingInsert !== null) {
          applied.add(pendingInsert);
        }
        inTx = false;
        pendingInsert = null;
        return { rows: [] };
      }
      if (normalized === 'ROLLBACK') {
        inTx = false;
        pendingInsert = null;
        return { rows: [] };
      }
      if (normalized.startsWith('INSERT INTO schema_migrations')) {
        const filename = String(values?.[0] ?? '');
        if (inTx) {
          pendingInsert = filename;
        } else {
          applied.add(filename);
        }
        return { rows: [] };
      }
      if (failOnSql !== undefined && normalized.includes(failOnSql)) {
        throw new Error('syntax error near FAIL');
      }
      return { rows: [] };
    },
    release(): void {},
  };

  return {
    pool: {
      async connect(): Promise<MigrationClient> {
        return client;
      },
    },
    queries,
    applied,
  };
}

describe('runMigrations', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  async function makeMigrationsDir(files: Record<string, string>): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'krikbuzz-mig-'));
    tempDirs.push(dir);
    for (const [name, content] of Object.entries(files)) {
      await fs.writeFile(path.join(dir, name), content, 'utf8');
    }
    return dir;
  }

  it('applies .sql migrations in lexical order, ignores non-.sql files, and is idempotent', async () => {
    const dir = await makeMigrationsDir({
      '.gitkeep': '',
      '002_second.sql': 'CREATE TABLE two (id INT);',
      '001_first.sql': 'CREATE TABLE one (id INT);',
      'README.txt': 'ignored',
    });

    const fake = createFakePool();
    const firstRun = await runMigrations(fake.pool, dir);
    expect(firstRun).toEqual(['001_first.sql', '002_second.sql']);
    expect([...fake.applied]).toEqual(['001_first.sql', '002_second.sql']);

    const secondRun = await runMigrations(fake.pool, dir);
    expect(secondRun).toEqual([]);
  });

  it('rolls back failed migration without marking it applied', async () => {
    const dir = await makeMigrationsDir({
      '001_ok.sql': 'SELECT 1;',
      '002_bad.sql': 'FAIL_SQL;',
    });

    const fake = createFakePool([], 'FAIL_SQL');
    await expect(runMigrations(fake.pool, dir)).rejects.toThrow(/002_bad\.sql/);
    expect([...fake.applied]).toEqual(['001_ok.sql']);
    expect(fake.queries).toContain('ROLLBACK');
  });
});
