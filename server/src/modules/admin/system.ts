import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { readFile, readdir, rename, stat, statfs, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { prisma } from '../../lib/prisma';
import { badRequest } from '../../lib/http';

/** Where the nightly backups (deploy/backup.sh) are, mounted into the api container. */
export const BACKUP_DIR = process.env.BACKUP_DIR ?? '/app/backups';
export const BACKUP_NAME = /^erp-[\w-]+\.sql\.gz$/;

export interface BackupFile {
  file: string;
  at: Date;
  bytes: number;
}

export async function listBackups(): Promise<{ available: boolean; files: BackupFile[] }> {
  try {
    const names = (await readdir(BACKUP_DIR)).filter((f) => BACKUP_NAME.test(f));
    const files = await Promise.all(names.map(async (file) => ({ file, ...(await stat(path.join(BACKUP_DIR, file))) })));
    return {
      available: true,
      files: files.sort((a, b) => b.mtimeMs - a.mtimeMs).map((f) => ({ file: f.file, at: f.mtime, bytes: f.size })),
    };
  } catch {
    return { available: false, files: [] };
  }
}

/** Full path of a backup file named by the browser, refusing anything that is not a backup in the folder. */
export function backupPath(name: string): string {
  const file = path.basename(name);
  if (file !== name || !BACKUP_NAME.test(file)) throw badRequest('Not a backup file');
  return path.join(BACKUP_DIR, file);
}

/** "erp-20261209-1502.sql.gz" in India time, like deploy/backup.sh names them on the Pi. */
export function backupFileName(now = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `erp-${p.year}${p.month}${p.day}-${p.hour}${p.minute}.sql.gz`;
}

let running = false;

/** Dumps the database with pg_dump (gzipped) into the backup folder. One at a time. */
export async function runBackup(): Promise<BackupFile> {
  if (running) throw badRequest('A backup is already running');
  const url = process.env.DATABASE_URL;
  if (!url) throw badRequest('DATABASE_URL is not set');
  running = true;
  const file = backupFileName();
  const target = path.join(BACKUP_DIR, file);
  const partial = `${target}.part`;
  try {
    // pg_dump does not understand Prisma's ?schema= parameter.
    const dbUrl = url.replace(/[?&]schema=[^&]*/, '').replace(/\?$/, '');
    const child = spawn('pg_dump', ['--clean', '--if-exists', '--no-owner', `--dbname=${dbUrl}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    const exited = new Promise<number>((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    exited.catch(() => undefined); // awaited below; this only stops an unhandled rejection if the pipe fails first
    await pipeline(child.stdout, createGzip(), createWriteStream(partial));
    const code = await exited;
    if (code !== 0) throw new Error(stderr.trim() || `pg_dump exited with ${code}`);
    await rename(partial, target);
    const s = await stat(target);
    return { file, at: s.mtime, bytes: s.size };
  } catch (e) {
    await unlink(partial).catch(() => undefined);
    const msg = e instanceof Error ? e.message : String(e);
    throw badRequest(msg.includes('ENOENT') ? 'pg_dump is not installed in the server image' : `Backup failed: ${msg}`);
  } finally {
    running = false;
  }
}

async function cpuTemperature(): Promise<number | null> {
  try {
    const milli = Number((await readFile('/sys/class/thermal/thermal_zone0/temp', 'utf8')).trim());
    return Number.isFinite(milli) ? Math.round(milli / 100) / 10 : null;
  } catch {
    return null;
  }
}

async function disk(): Promise<{ totalBytes: number; freeBytes: number } | null> {
  try {
    // The backups folder is on the Pi's SD card, so this is the card's space.
    const s = await statfs(BACKUP_DIR).catch(() => statfs('/'));
    return { totalBytes: s.blocks * s.bsize, freeBytes: s.bavail * s.bsize };
  } catch {
    return null;
  }
}

async function databasePing(): Promise<{ ok: boolean; ms: number | null; bytes: number | null }> {
  const t = performance.now();
  try {
    const r = await prisma.$queryRaw<{ size: bigint }[]>`SELECT pg_database_size(current_database()) AS size`;
    return { ok: true, ms: Math.round(performance.now() - t), bytes: Number(r[0]?.size ?? 0) };
  } catch {
    return { ok: false, ms: null, bytes: null };
  }
}

export const apiStartedAt = new Date();

/** How the Pi and the services on it are doing. */
export async function health() {
  const [db, diskSpace, cpuTempC] = await Promise.all([databasePing(), disk(), cpuTemperature()]);
  return {
    database: db,
    disk: diskSpace,
    memory: { totalBytes: os.totalmem(), freeBytes: os.freemem() },
    load: os.loadavg().map((n) => Math.round(n * 100) / 100),
    cpus: os.cpus().length,
    cpuTempC,
    hostUptimeSec: Math.round(os.uptime()),
    apiStartedAt,
    serverTime: new Date(),
    node: process.version,
  };
}
