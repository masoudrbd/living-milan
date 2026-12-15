/**
 * npm run snapshot: poll every feed once, headless, and write what the browser needs as static files, so a static copy
 * of the app (no Node server) can show the live layers as of the last snapshot. See docs/STATIC.md, "Snapshot mode".
 *
 *   data/snapshot.json   the state the server's stream opens with (/api/snapshot): entities, events, readings, health
 *   data/sources.json    the sources panel (/api/sources)
 *   data/schedule.json   a timetable window so scheduled metro, trams, buses and trains keep moving between snapshots
 *   data/manifest.json   generated time, counts per source, files
 *
 * Env: CITY, SNAPSHOT_OUT (default data/snapshot-out), SNAPSHOT_CACHE (default .snapshot-cache: a small database of slow
 * sources' last results plus the day's GTFS zips, so a run every 15 minutes re-polls a daily source once a day),
 * SNAPSHOT_TIMEOUT_S (per source, default 240), SCHEDULE_MIN (timetable window, default 150), DISABLE_ADAPTERS.
 * Feeds whose required secret is missing are skipped and listed as dormant.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { loadEnv } from './core/env.ts';
import { cityHelper, loadAdapters, loadRegistry, ROOT } from './core/load.ts';
import { localDate } from './core/adapter.ts';
import { Runner } from './core/runtime.ts';
import { Store } from './core/store.ts';
import { Db } from './core/db.ts';
import { CITY } from '../../shared/city.ts';
import type { Schedule } from '../../shared/schedule.ts';

loadEnv();
// the timetable window can run past midnight: have the networks include the next service day
process.env.NET_DAYS_AHEAD ??= '1';
const OUT = resolve(ROOT, process.env.SNAPSHOT_OUT ?? 'data/snapshot-out'), CACHE = resolve(ROOT, process.env.SNAPSHOT_CACHE ?? '.snapshot-cache');
const TIMEOUT = +(process.env.SNAPSHOT_TIMEOUT_S ?? 240) * 1000, WINDOW = +(process.env.SCHEDULE_MIN ?? 360) * 60e3;
const started = Date.now();
mkdirSync(CACHE, { recursive: true });
const db = new Db(join(CACHE, 'cache.db'));
const store = new Store(), registry = loadRegistry();
const skip = (process.env.DISABLE_ADAPTERS ?? '').split(',').filter(Boolean).map((s) => new RegExp(s.trim()));
const adapters = (await loadAdapters()).filter((a) => !skip.some((r) => r.test(a.id)) && !a.stream);
const runners = adapters.map((a) => new Runner(a, store, db));

// the day's zips (GTFS) are kept in the cache folder, so four feeds and 96 runs a day download each once
const day = localDate();
for (const f of readdirSync(CACHE)) if (f.endsWith('.zip') && !f.startsWith(day)) rmSync(join(CACHE, f), { force: true });
for (const r of runners) {
  const get = r.ctx.buffer;
  r.ctx.buffer = async (u, o) => {
    if (!/\.zip$|application%2Fzip|zip$/i.test(u)) return get(u, o);
    const f = join(CACHE, day + '-' + createHash('sha1').update(u).digest('hex').slice(0, 12) + '.zip');
    if (existsSync(f)) return readFileSync(f);
    const b = await get(u, o); writeFileSync(f + '.part', b); renameSync(f + '.part', f); return b;
  };
}

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, j) => setTimeout(() => j(new Error('timed out')), ms).unref())]);
const result: Record<string, { state: string; ms?: number; reused?: boolean; error?: string; note?: string; missing?: string[] }> = {};
await Promise.all(runners.map(async (r, i) => {
  const a = r.adapter, missing = (a.requires ?? []).filter((k) => !process.env[k]);
  if (missing.length) { Object.assign(r.health, { state: 'dormant', missing }); store.setHealth({ ...r.health }); result[a.id] = { state: 'dormant', missing }; return; }
  // a slow source polled recently enough (by an earlier run) is reused as it is, like the server does after a restart
  const wait = (r as any).restore() as number;
  if (wait > 0 && r.health.state === 'ok') { store.setHealth({ ...r.health }); result[a.id] = { state: 'ok', reused: true }; return; }
  await new Promise((ok) => setTimeout(ok, Math.min(i * 150, 4000)));
  const t = Date.now();
  try { await withTimeout(r.tick(), TIMEOUT); } catch (e: any) { Object.assign(r.health, { state: 'error', error: String(e?.message ?? e) }); store.setHealth({ ...r.health }); }
  r.stop();
  result[a.id] = { state: r.health.state, ms: Date.now() - t, ...(r.health.error ? { error: r.health.error } : {}), ...(r.health.note ? { note: r.health.note } : {}) };
}));
for (const r of runners) r.stop();

const now = Date.now(); store.sweep(now); store.flush();
const snap = store.snapshot(); snap.now = now;
const past = new Map((db.health() ?? []).map((h: any) => [h.id, h]));
const sources = registry.map((r) => { const h = store.health.get(r.id) ?? null, p: any = past.get(r.id); return { ...r, health: h, lastSuccess: h?.lastSuccess ?? p?.last_success ?? null, reliability: p && p.ok + p.fail ? p.ok / (p.ok + p.fail) : null }; });
let schedule: Schedule | null = null;
const S = await cityHelper<(from: number, to: number) => Promise<Schedule>>('snapshot.ts', 'SCHEDULE');
if (S) try { schedule = await S(now - 2 * 60e3, now + WINDOW); } catch (e) { console.error('schedule:', e); }

mkdirSync(OUT, { recursive: true });
const files: Record<string, { bytes: number; gz: number; sha256: string }> = {};
const put = (name: string, v: unknown) => {
  const s = Buffer.from(JSON.stringify(v)), z = gzipSync(s, { level: 9 });
  // the large files go up gzipped only: the static .htaccess serves name.json from name.json.gz with Content-Encoding: gzip
  writeFileSync(join(OUT, name + '.gz'), z); files[name] = { bytes: s.length, gz: z.length, sha256: createHash('sha256').update(s).digest('hex') };
};
put('snapshot.json', snap);
put('sources.json', sources);
if (schedule) put('schedule.json', schedule);
const count = (src: string) => ({ entities: [...store.entities.values()].filter((e) => e.source === src).length, events: [...store.events.values()].filter((e) => e.source === src).length });
const per = Object.fromEntries(Object.entries(result).sort().map(([id, r]) => [id, { ...r, ...count(id) }]));
const manifest = {
  v: 1, city: CITY.id, generated: now, generatedIso: new Date(now).toISOString(), tookS: Math.round((now - started) / 1000),
  refreshS: +(process.env.SNAPSHOT_REFRESH_S ?? 900),
  totals: { entities: store.entities.size, events: store.events.size, env: store.envs.size, sourcesOk: Object.values(result).filter((r) => r.state === 'ok').length, sources: Object.keys(result).length },
  schedule: schedule ? { from: schedule.from, to: schedule.to, trips: schedule.trips.length, stops: schedule.stops.length } : null,
  sources: per, files,
};
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
writeFileSync(join(OUT, '.htaccess'), '# snapshot files change every few minutes\n<IfModule mod_headers.c>\n  Header set Cache-Control "no-cache"\n</IfModule>\n');
db.db.close();
console.log(`snapshot: ${manifest.totals.sourcesOk}/${manifest.totals.sources} sources ok, ${manifest.totals.entities} entities, ${manifest.totals.events} events, ${manifest.totals.env} readings, schedule ${manifest.schedule?.trips ?? 0} trips, ${manifest.tookS}s -> ${OUT}`);
for (const [id, r] of Object.entries(per)) console.log(`  ${id.padEnd(22)} ${r.state.padEnd(8)} ${String(r.entities).padStart(5)} ent ${String(r.events).padStart(4)} ev${r.reused ? ' (reused)' : ''}${r.error ? '  ' + r.error : ''}${r.missing ? '  needs ' + r.missing.join(',') : ''}`);
const MIN_OK = +(process.env.SNAPSHOT_MIN_OK ?? 5);
process.exit(manifest.totals.sourcesOk >= MIN_OK ? 0 : 1);
