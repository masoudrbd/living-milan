import type { CityEvent, Delta, Entity, EnvReading, Observation, SourceHealth } from '../../../shared/model.ts';
import { api, LIVE, SNAPSHOT } from '../paths.ts';
import { scheduledAt, type Placer, type Schedule } from '../../../shared/schedule.ts';

type Fn = () => void;
/** Client mirror of the server's state, kept in step over Server-Sent Events. */
export class Live {
  entities = new Map<string, Entity>(); events = new Map<string, CityEvent>(); env = new Map<string, EnvReading>(); obs = new Map<string, Observation>(); health = new Map<string, SourceHealth>();
  skew = 0; connected = false; lastMsg = 0;
  /** 'snapshot' on a static copy showing the files of npm run snapshot; updated is their generated time */
  mode: 'live' | 'snapshot' | 'static' = LIVE ? 'live' : 'static'; updated = 0; private es: EventSource | null = null; private wait = 1000;
  onEntity: ((e: Entity, fresh: boolean) => void)[] = []; onDrop: ((id: string) => void)[] = []; onStatic: Fn[] = []; onEvents: ((added: CityEvent[], snapshot: boolean) => void)[] = []; onEnv: ((k: string) => void)[] = []; onObs: Fn[] = []; onState: Fn[] = []; onReset: Fn[] = [];
  now() { return Date.now() + this.skew; }
  get<T = any>(k: string): T | undefined { return this.env.get(k)?.value as T; }
  start() {
    if (!LIVE) { if (SNAPSHOT && !this.pulling) { this.pulling = true; void this.pull(); setInterval(() => void this.pull(), 180e3); setInterval(() => this.moveScheduled(), 2000); } return; } // a static copy: no live server to follow
    this.es?.close(); const es = (this.es = new EventSource(api('/api/stream'))); this.lastMsg = Date.now();
    es.addEventListener('s', (m) => { this.wait = 1000; this.snapshot(JSON.parse((m as MessageEvent).data)); this.state(true); });
    es.addEventListener('d', (m) => { this.lastMsg = Date.now(); this.delta(JSON.parse((m as MessageEvent).data), false); });
    es.addEventListener('t', (m) => { this.lastMsg = Date.now(); this.clock(+(m as MessageEvent).data); });
    es.onerror = () => { this.state(false); es.close(); if (this.es !== es) return; this.es = null; setTimeout(() => this.start(), this.wait * (0.8 + Math.random() * 0.4)); this.wait = Math.min(30000, this.wait * 1.8); };
    if (!this.dog) this.dog = setInterval(() => { if (this.es && Date.now() - this.lastMsg > 45000) { this.state(false); this.es.close(); this.start(); } }, 10000);
  }
  private dog: any = 0;
  // ---- snapshot mode: a static copy reads data/*.json (npm run snapshot) and keeps scheduled vehicles moving from the timetable window
  /** keeps timetable positions on the route lines once city/shapes.json is loaded */ place?: Placer; private pulling = false; private gen = 0; private sched: Schedule | null = null; private schedIds = new Set<string>();
  private async pull() {
    const get = async (f: string) => { const r = await fetch(SNAPSHOT + f, { cache: 'no-store' }); if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); };
    try {
      const m = await get('manifest.json?t=' + Date.now());
      if (m.generated && m.generated !== this.gen) {
        const [d, sch] = await Promise.all([get('snapshot.json?v=' + m.generated) as Promise<Delta>, m.files?.['schedule.json'] ? (get('schedule.json?v=' + m.generated) as Promise<Schedule>).catch(() => null) : null]);
        const now = Date.now(), covered = new Set(sch?.routes.map((r) => r.src) ?? []);
        // vehicles the timetable covers come from it; anything else is shown as the snapshot saw it, for 20 minutes past its own expiry
        d.up = (d.up ?? []).filter((e) => !covered.has(e.source) && (!e.expires || e.expires > now - 20 * 60e3));
        const sc = sch ? scheduledAt(sch, now, this.place) : []; d.up.push(...sc); d.now = now;
        this.sched = sch; this.schedIds = new Set(sc.map((e) => e.id)); this.gen = this.updated = m.generated; this.mode = 'snapshot';
        this.snapshot(d);
      }
      this.state(true);
    } catch { if (!this.gen) this.state(false); }
  }
  private moveScheduled() {
    if (!this.sched) return; const now = Date.now(), ids = new Set<string>();
    for (const e of scheduledAt(this.sched, now, this.place)) { ids.add(e.id); const fresh = !this.entities.has(e.id); this.entities.set(e.id, e); this.onEntity.forEach((f) => f(e, fresh)); }
    for (const id of this.schedIds) if (!ids.has(id)) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); }
    this.schedIds = ids;
  }
  private state(c: boolean) { if (c !== this.connected) { this.connected = c; this.onState.forEach((f) => f()); } }
  private clock(t: number) { const s = t - Date.now(); this.skew = this.skew ? this.skew * 0.9 + s * 0.1 : s; }
  private snapshot(d: Delta) {
    const keep = new Set((d.up ?? []).map((e) => e.id)); for (const id of [...this.entities.keys()]) if (!keep.has(id)) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); }
    this.events.clear(); this.obs.clear(); this.env.clear(); this.lastMsg = Date.now(); this.delta(d, true);
  }
  private delta(d: Delta, snap: boolean) {
    this.clock(d.now); let st = false;
    for (const e of d.up ?? []) { this.entities.set(e.id, e); this.onEntity.forEach((f) => f(e, true)); st = true; }
    for (const p of d.patch ?? []) { const e = this.entities.get(p.id); if (!e) continue; for (const [k, v] of Object.entries(p)) if (v === null) delete (e as any)[k]; else (e as any)[k] = v; this.onEntity.forEach((f) => f(e, false)); if (p.props || p.lat !== undefined) st = true; }
    for (const id of d.del ?? []) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); st = true; }
    const added: CityEvent[] = []; for (const e of d.ev ?? []) { if (!this.events.has(e.id)) added.push(e); this.events.set(e.id, e); } for (const id of d.evDel ?? []) this.events.delete(id); if (d.ev || d.evDel || snap) this.onEvents.forEach((f) => f(added, snap));
    for (const r of d.env ?? []) { this.env.set(r.key, r); this.onEnv.forEach((f) => f(r.key)); }
    for (const o of d.obs ?? []) this.obs.set(o.id, o); for (const id of d.obsDel ?? []) this.obs.delete(id); if (d.obs || d.obsDel || snap) this.onObs.forEach((f) => f());
    for (const h of d.health ?? []) this.health.set(h.id, h); if (st) this.onStatic.forEach((f) => f());
  }
}
