import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const core = await readFile(new URL('../turso/migrations/0001_core_identity.sql', import.meta.url), 'utf8');
const catalog = await readFile(new URL('../turso/migrations/0002_catalog_taxonomy.sql', import.meta.url), 'utf8');
const rollback = await readFile(new URL('../turso/rollbacks/0002_catalog_taxonomy.down.sql', import.meta.url), 'utf8');

let client: Client;
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'mahamaya-catalog-rollback-'));
  client = createClient({ url: `file:${path.join(directory, 'test.db')}` });
  await client.execute('PRAGMA foreign_keys = ON');
  await client.executeMultiple(core);
  await client.executeMultiple(catalog);
});

afterEach(async () => {
  client.close();
  await rm(directory, { recursive: true, force: true });
});

describe('catalog taxonomy review-only rollback', () => {
  it('removes only the empty catalog schema and preserves core identity tables', async () => {
    await client.executeMultiple(rollback);
    const tables = await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
    const names = tables.rows.map((row) => row.name);
    expect(names).not.toContain('areas');
    expect(names).not.toContain('brands');
    expect(names).not.toContain('categories');
    expect(names).not.toContain('products');
    expect(names).toContain('profiles');
    expect(names).toContain('retailer_profiles');
    const columns = await client.execute('PRAGMA table_info(retailer_profiles)');
    expect(columns.rows.map((row) => row.name)).not.toContain('area_id');
    expect(columns.rows.map((row) => row.name)).not.toContain('assigned_salesman_id');
  });

  it('refuses to discard catalog rows and rolls back the guarded attempt', async () => {
    await client.execute({
      sql: 'INSERT INTO areas (id, name) VALUES (?, ?)',
      args: ['20000000-0000-4000-8000-000000000001', 'Gaya'],
    });
    const tx = await client.transaction('write');
    try {
      await expect(tx.executeMultiple(rollback)).rejects.toThrow();
      await tx.rollback();
    } finally {
      tx.close();
    }
    expect((await client.execute('SELECT COUNT(*) AS count FROM areas')).rows[0]?.count).toBe(1);
    const columns = await client.execute('PRAGMA table_info(retailer_profiles)');
    expect(columns.rows.map((row) => row.name)).toContain('area_id');
  });
});
