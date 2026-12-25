// Creates a new, isolated database; never resets or drops the application database.
const { randomUUID, randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
require('dotenv').config({ quiet: true });
const { PrismaClient } = require('@prisma/client');

async function main() {
  const source = new URL(process.env.DATABASE_URL);
  const database = `maclinique_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new PrismaClient();
  try { await admin.$executeRawUnsafe(`CREATE DATABASE "${database}"`); }
  finally { await admin.$disconnect(); }
  source.pathname = `/${database}`;
  const env = { ...process.env, DATABASE_URL: source.href, OVERVIEW_TEST_DATABASE_URL: source.href,
    NODE_ENV: 'test', MACLINIQUE_DATA_KEY: randomBytes(32).toString('base64'), AUTH_SECRET: randomBytes(48).toString('hex') };
  console.log(`Isolated database: ${database}`);
  const run = (args) => {
    const result = spawnSync(process.execPath, args, { env, stdio: 'inherit', cwd: path.resolve(__dirname, '..') });
    if (result.error) throw result.error;
    return result.status ?? 1;
  };
  if (run(['node_modules/prisma/build/index.js', 'migrate', 'deploy'])) { process.exitCode = 1; return; }
  const files = require('node:fs').readdirSync(path.resolve(__dirname, '../test')).filter(f => f.endsWith('.test.ts')).map(f => `test/${f}`);
  process.exitCode = run(['-r', 'ts-node/register', '--test', ...files]);
  console.log(`Test database retained for diagnosis: ${database}`);
}
main().catch(error => { console.error(error.name, error.code ?? '', 'PostgreSQL test setup failed.'); process.exitCode = 1; });
