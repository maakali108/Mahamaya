#!/usr/bin/env node

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@libsql/client';

const migrationDirectory = path.resolve('turso/migrations');
const url = process.env.TURSO_DATABASE_URL?.trim();
const authToken = process.env.TURSO_AUTH_TOKEN?.trim();

if (!url || !authToken) {
  throw new Error(
    'TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required. Keep both in server-only environment configuration.',
  );
}

const client = createClient({ url, authToken });

async function appliedVersions() {
  try {
    const result = await client.execute('SELECT version FROM schema_migrations');
    return new Set(result.rows.map((row) => String(row.version)));
  } catch (error) {
    // The first migration creates the ledger. Other errors must not be hidden.
    if (String(error).includes('no such table')) return new Set();
    throw error;
  }
}

try {
  await client.execute('PRAGMA foreign_keys = ON');
  const applied = await appliedVersions();
  const files = (await readdir(migrationDirectory))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`skip ${file} (already applied)`);
      continue;
    }

    const sql = await readFile(path.join(migrationDirectory, file), 'utf8');
    const tx = await client.transaction('write');
    try {
      // executeMultiple is the libSQL API intended for SQL migration scripts;
      // execute() runs only one statement and is not sufficient for DDL files.
      await tx.executeMultiple(sql);
      await tx.execute({
        sql: 'INSERT INTO schema_migrations (version) VALUES (?)',
        args: [file],
      });
      await tx.commit();
      applied.add(file);
      console.log(`applied ${file}`);
    } catch (error) {
      await tx.rollback();
      throw new Error(`Migration ${file} failed; transaction rolled back.`, { cause: error });
    } finally {
      tx.close();
    }
  }
} finally {
  client.close();
}
