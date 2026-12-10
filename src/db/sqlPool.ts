/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function detectMountedCloudSqlSocket(): string {
  const candidates = ['/app/cloudsql', '/cloudsql'];
  for (const baseDir of candidates) {
    try {
      if (!fs.existsSync(baseDir)) continue;
      const entries = fs.readdirSync(baseDir, { withFileTypes: true });
      const instanceDirs = entries
        .filter((entry) => entry.isDirectory() && entry.name.includes(':'))
        .map((entry) => path.posix.join(baseDir, entry.name));
      if (instanceDirs.length > 0) {
        const preferred = instanceDirs.find((dir) =>
          dir.endsWith(':sustainableagriculture-2-instance')
        );
        return preferred || instanceDirs[0];
      }
    } catch {
      // Ignore unreadable socket paths
    }
  }
  return '';
}

function resolveSqlConfig() {
  const host = (process.env.SQL_HOST || detectMountedCloudSqlSocket()).trim();
  const user = (process.env.SQL_USER || '').trim();
  const password = (process.env.SQL_PASSWORD || '').trim();
  const database = (process.env.SQL_DB_NAME || '').trim();
  const rawPort = (process.env.SQL_PORT || '').trim();
  const parsedPort = rawPort ? Number(rawPort) : NaN;
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined;

  return { host, port, user, password, database };
}

function buildPgPoolConfig(maxConnections = 10): PoolConfig {
  const resolved = resolveSqlConfig();
  const isUnixSocket = resolved.host.startsWith('/');
  const sslConfig =
    process.env.SQL_SSL === 'true' && !isUnixSocket
      ? { rejectUnauthorized: false }
      : undefined;

  return {
    host: resolved.host || undefined,
    ...(resolved.port ? { port: resolved.port } : {}),
    user: resolved.user || undefined,
    password: resolved.password || undefined,
    database: resolved.database || undefined,
    max: maxConnections,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 20000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    allowExitOnIdle: false,
    ...(sslConfig ? { ssl: sslConfig } : { ssl: false }),
  };
}

const TRANSIENT_SQL_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
]);

const TRANSIENT_SQL_MESSAGE_FRAGMENTS = [
  'connection terminated unexpectedly',
  'connection terminated',
  'client has encountered a connection error',
  'terminating connection due to administrator command',
  'server closed the connection unexpectedly',
  'connection ended unexpectedly',
  'socket hang up',
  'the database system is starting up',
  'the database system is shutting down',
  'connection timeout',
  'timeout expired',
];

function extractErrorChain(error: unknown): Array<{ code: string; message: string }> {
  const out: Array<{ code: string; message: string }> = [];
  let curr: any = error;
  for (let depth = 0; depth < 6 && curr; depth++) {
    const code = typeof curr?.code === 'string' ? curr.code.trim() : '';
    const message = typeof curr?.message === 'string' ? curr.message.trim().toLowerCase() : '';
    out.push({ code, message });
    curr = curr?.cause;
  }
  return out;
}

export function isTransientSqlError(error: unknown): boolean {
  for (const { code, message } of extractErrorChain(error)) {
    if (code && TRANSIENT_SQL_ERROR_CODES.has(code)) {
      return true;
    }
    if (message && TRANSIENT_SQL_MESSAGE_FRAGMENTS.some((frag) => message.includes(frag))) {
      return true;
    }
  }
  return false;
}

export function isSqlConfigured(): boolean {
  const resolved = resolveSqlConfig();
  return Boolean(
    resolved.host &&
      resolved.user &&
      resolved.password &&
      resolved.database
  );
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPgPoolConfig(10));
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const sqlDb = drizzle(pool, { schema });

export async function closeDatabasePool(): Promise<void> {
  if (global._postgresPool) {
    const p = global._postgresPool;
    global._postgresPool = undefined;
    await p.end();
  }
}
