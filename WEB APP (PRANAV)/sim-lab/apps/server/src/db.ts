import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.LAB_DB ?? resolve(here, '../data/lab.sqlite');

export function openDb(path = DB_PATH) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(`
    create table if not exists ai_calls (
      id integer primary key autoincrement,
      at text not null default (datetime('now')),
      endpoint text not null,
      origin text not null,
      ok integer not null,
      attempts integer not null,
      model text,
      ms integer not null,
      input_tokens integer,
      output_tokens integer,
      error text
    );
    create table if not exists projects (
      id text primary key,
      updated text not null default (datetime('now')),
      body text not null
    );
  `);
  const logStmt = db.prepare('insert into ai_calls (endpoint, origin, ok, attempts, model, ms, input_tokens, output_tokens, error) values (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  return {
    db,
    log(e: { endpoint: string; origin: string; ok: boolean; attempts: number; model?: string; ms: number; usage?: { input: number; output: number }; error?: string }) {
      logStmt.run(e.endpoint, e.origin, e.ok ? 1 : 0, e.attempts, e.model ?? null, Math.round(e.ms), e.usage?.input ?? null, e.usage?.output ?? null, e.error ?? null);
    },
    recent(n = 50) {
      return db.prepare('select * from ai_calls order by id desc limit ?').all(n);
    },
    saveProject(id: string, body: unknown) {
      db.prepare("insert into projects (id, body, updated) values (?, ?, datetime('now')) on conflict(id) do update set body = excluded.body, updated = excluded.updated").run(id, JSON.stringify(body));
    },
    loadProject(id: string): unknown {
      const row = db.prepare('select body from projects where id = ?').get(id) as { body: string } | undefined;
      return row ? JSON.parse(row.body) : null;
    },
  };
}
export type Store = ReturnType<typeof openDb>;
