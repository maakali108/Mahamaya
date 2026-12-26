#!/usr/bin/env node

/**
 * Read-only MAHAMAYA migration inventory.
 *
 * Usage: node scripts/audit-mahamaya-migration.mjs > /tmp/mahamaya-audit.json
 *
 * The output contains source paths, identifiers, and environment variable
 * NAMES only. It deliberately does not read or print environment values,
 * database rows, credentials, or remote project configuration.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const tracked = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard'],
  { cwd: root, encoding: 'utf8' },
)
  .split('\n')
  .filter(Boolean)
  .sort();

const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.kt', '.kts']);
const sourceFiles = tracked.filter((file) => sourceExtensions.has(path.extname(file)));
const sqlFiles = tracked.filter((file) => file.endsWith('.sql'));
const supabaseSqlFiles = tracked.filter((file) => file.startsWith('supabase/') && file.endsWith('.sql'));
const tursoSqlFiles = tracked.filter((file) => file.startsWith('turso/') && file.endsWith('.sql'));
const migrationFiles = tracked.filter((file) => file.startsWith('supabase/migrations/') && file.endsWith('.sql'));
const rollbackFiles = tracked.filter((file) => file.startsWith('supabase/rollbacks/') && file.endsWith('.sql'));
const appFiles = tracked.filter((file) => /^(app|lib|components)\//.test(file) && /\.(ts|tsx|js|jsx)$/.test(file));

const contents = new Map();
for (const file of [...new Set([...sourceFiles, ...sqlFiles])]) {
  try {
    contents.set(file, readFileSync(path.join(root, file), 'utf8'));
  } catch {
    // A deleted/race-changed path is reported by Git status, not hidden as a
    // successful read. The inventory remains a point-in-time static scan.
  }
}

function identifiers(files, regex) {
  const values = new Set();
  for (const file of files) {
    const text = contents.get(file) ?? '';
    for (const match of text.matchAll(regex)) values.add(match[1]);
  }
  return [...values].sort();
}

function countStatements(files, regex) {
  let count = 0;
  for (const file of files) {
    const text = contents.get(file) ?? '';
    count += [...text.matchAll(regex)].length;
  }
  return count;
}

const appTsFiles = appFiles.filter((file) => /\.(ts|tsx|js|jsx)$/.test(file));
const supabaseImportFiles = appTsFiles.filter((file) =>
  /(@\/lib\/supabase|lib\/supabase\/)/.test(contents.get(file) ?? ''),
);
const fromFiles = appTsFiles.filter((file) => /\.from\s*\(/.test(contents.get(file) ?? ''));
const rpcFiles = appTsFiles.filter((file) => /\.rpc\s*\(/.test(contents.get(file) ?? ''));
const storageFiles = appTsFiles.filter((file) =>
  /\.storage\s*\.|supabase\.storage|STORAGE_/.test(contents.get(file) ?? ''),
);
const authFiles = appTsFiles.filter((file) =>
  /\.auth\s*\.|supabase\.auth|auth\.getUser|signInWithPassword|signUp\s*\(/.test(contents.get(file) ?? ''),
);

const tableNames = identifiers(appTsFiles, /\.from\s*\(\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]/g);
const rpcNames = identifiers(appTsFiles, /\.rpc\s*\(\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]/g);

const sqlTableNames = identifiers(sqlFiles, /\b(?:create\s+table|alter\s+table|drop\s+table)\s+(?:if\s+(?:not\s+)?exists\s+)?(?:(?:public|auth|storage)\.)?([A-Za-z_][A-Za-z0-9_]*)/gi);
const sqlFunctionNames = identifiers(
  sqlFiles,
  /\bcreate\s+(?:or\s+replace\s+)?function\s+(?:(?:public|auth|storage)\.)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/gi,
);

function environmentNames(files) {
  const names = new Set();
  for (const file of files) {
    const text = contents.get(file) ?? '';
    for (const match of text.matchAll(/process\.env(?:\.([A-Z][A-Z0-9_]*)|\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\])/g)) {
      names.add(match[1] ?? match[2]);
    }
    for (const match of text.matchAll(/\b(NEXT_PUBLIC_[A-Z0-9_]+)\b/g)) {
      names.add(match[1]);
    }
  }
  return [...names].sort();
}

const configurationSourceFiles = sourceFiles.filter((file) => !file.startsWith('tests/'));
const testSourceFiles = sourceFiles.filter((file) => file.startsWith('tests/'));
const environmentVariableNames = environmentNames(configurationSourceFiles);
const testEnvironmentVariableNames = environmentNames(testSourceFiles);

const androidFiles = tracked.filter((file) => file.startsWith('android/') && /\.(kt|kts)$/.test(file));
const androidTurso = androidFiles.filter((file) => /turso|libsql/i.test(contents.get(file) ?? ''));
const androidSupabaseData = androidFiles.filter((file) =>
  /\.from\s*\(\s*['"`]|\.rpc\s*\(\s*['"`]|supabase\.storage|SUPABASE_SERVICE_ROLE_KEY/i.test(
    contents.get(file) ?? '',
  ),
);

const sqlStatementPatterns = {
  createTable: /\bcreate\s+table\b/gi,
  alterTable: /\balter\s+table\b/gi,
  dropTable: /\bdrop\s+table\b/gi,
  createFunction: /\bcreate\s+(?:or\s+replace\s+)?function\b/gi,
  createTrigger: /\bcreate\s+(?:or\s+replace\s+)?trigger\b/gi,
  createPolicy: /\bcreate\s+policy\b/gi,
  createView: /\bcreate\s+(?:or\s+replace\s+)?view\b/gi,
  createIndex: /\bcreate\s+(?:unique\s+)?index\b/gi,
  rowLevelSecurity: /\brow\s+level\s+security\b/gi,
  securityDefiner: /\bsecurity\s+definer\b/gi,
  returning: /\breturning\b/gi,
  jsonb: /\bjsonb\b/gi,
  grantOrRevoke: /\b(?:grant|revoke)\b/gi,
};

const sqlStatements = Object.fromEntries(
  Object.entries(sqlStatementPatterns).map(([name, regex]) => [name, countStatements(sqlFiles, regex)]),
);
const supabaseSqlStatements = Object.fromEntries(
  Object.entries(sqlStatementPatterns).map(([name, regex]) => [
    name,
    countStatements(supabaseSqlFiles, regex),
  ]),
);
const tursoSqlStatements = Object.fromEntries(
  Object.entries(sqlStatementPatterns).map(([name, regex]) => [
    name,
    countStatements(tursoSqlFiles, regex),
  ]),
);
const migrationSqlStatements = Object.fromEntries(
  Object.entries(sqlStatementPatterns).map(([name, regex]) => [
    name,
    countStatements(migrationFiles, regex),
  ]),
);
const rollbackSqlStatements = Object.fromEntries(
  Object.entries(sqlStatementPatterns).map(([name, regex]) => [
    name,
    countStatements(rollbackFiles, regex),
  ]),
);

const knownTables = new Set([...sqlTableNames, ...tableNames]);
const knownFunctions = new Set(sqlFunctionNames);
const dependencyMap = migrationFiles.map((file) => {
  const text = contents.get(file) ?? '';
  const publicReferences = new Set();
  const explicitTables = new Set();
  const explicitFunctions = new Set();
  for (const match of text.matchAll(/\bpublic\.([A-Za-z_][A-Za-z0-9_]*)/g)) {
    publicReferences.add(match[1]);
  }
  for (const match of text.matchAll(/to_regclass\s*\(\s*'public\.([A-Za-z_][A-Za-z0-9_]*)'/gi)) {
    explicitTables.add(match[1]);
  }
  for (const match of text.matchAll(/to_regprocedure\s*\(\s*'public\.([A-Za-z_][A-Za-z0-9_]*)'/gi)) {
    explicitFunctions.add(match[1]);
  }
  const tables = new Set([...publicReferences].filter((name) => knownTables.has(name)));
  const functions = new Set(
    [...publicReferences].filter((name) => knownFunctions.has(name) && !knownTables.has(name)),
  );
  for (const name of explicitTables) tables.add(name);
  for (const name of explicitFunctions) functions.add(name);
  const other = [...publicReferences].filter(
    (name) => !tables.has(name) && !functions.has(name),
  );
  return {
    file,
    publicTableReferences: [...tables].sort(),
    publicFunctionReferences: [...functions].sort(),
    publicOtherReferences: other.sort(),
    storageReference: /\bstorage\./i.test(text),
    authReference: /\bauth\./i.test(text),
  };
});

const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const report = {
  scope: 'static working-tree audit; no remote database or Auth configuration was queried',
  git: {
    branch: git(['branch', '--show-current']),
    head: git(['rev-parse', 'HEAD']),
    status: git(['status', '--porcelain']),
  },
  inventory: {
    workingTreeFiles: tracked.length,
    websitePages: tracked.filter((file) => /^app\/.*page\.tsx$|^app\/page\.tsx$/.test(file)).length,
    routeHandlers: tracked.filter((file) => /^app\/.*route\.ts$|^app\/route\.ts$/.test(file)).length,
    mobileV1Routes: tracked.filter((file) => /^app\/api\/mobile\/v1\/.*route\.ts$/.test(file)).length,
    sqlMigrationFiles: migrationFiles.length,
    sqlRollbackFiles: rollbackFiles.length,
    androidKotlinSources: androidFiles.length,
    testFiles: tracked.filter((file) => file.startsWith('tests/') && /\.(test|spec)\.(ts|tsx|js|mjs)$/.test(file)).length,
  },
  supabaseApplicationSource: {
    scannedFiles: appTsFiles.length,
    importFiles: supabaseImportFiles.length,
    fromFiles: fromFiles.length,
    rpcFiles: rpcFiles.length,
    storageHeuristicFiles: storageFiles.length,
    authHeuristicFiles: authFiles.length,
    literalTableNames: tableNames,
    literalRpcNames: rpcNames,
    sqlTableNames,
    sqlFunctionNames,
    note: 'Literal lexical identifiers are migration inputs, not a verified live schema; dynamic queries and non-Supabase .from() calls need review.',
  },
  sql: {
    files: sqlFiles.length,
    supabaseFiles: supabaseSqlFiles.length,
    tursoFiles: tursoSqlFiles.length,
    migrationFiles: migrationFiles.length,
    rollbackFiles: rollbackFiles.length,
    statements: sqlStatements,
    supabaseStatements: supabaseSqlStatements,
    tursoStatements: tursoSqlStatements,
    migrationStatements: migrationSqlStatements,
    rollbackStatements: rollbackSqlStatements,
    note: 'Lexical statement counts include comments and rollbacks where applicable. PostgreSQL functions, RLS, triggers, grants, JSONB, and returning clauses require explicit application/SQLite conversion; they are not automatically compatible.',
  },
  android: {
    directTursoReferences: androidTurso,
    directSupabaseDataHeuristicFiles: androidSupabaseData,
    note: 'No direct Turso connection was found by this heuristic; this is not a substitute for a native build.',
  },
  environmentVariableNames,
  testEnvironmentVariableNames,
  ciWorkflows: tracked.filter((file) => file.startsWith('.github/workflows/')),
  migrationDependencyReferences: dependencyMap,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
