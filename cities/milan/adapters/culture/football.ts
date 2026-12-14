import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import type { CityEvent, Entity } from '../../../../shared/model.ts';

/**
 * Inter and AC Milan home matches at San Siro (Stadio Giuseppe Meazza), from football-data.org's v4 API. Its free tier
 * (a key by email, 10 requests a minute) covers Serie A and the Champions League, for personal use; set
 * FOOTBALL_DATA_API_KEY to switch this on. Shapes follow the provider's published docs (https://docs.football-data.org).
 * The stadium itself is always drawn as a venue so the match events have a place.
 */
const SAN_SIRO = { key: 'san-siro', name: 'San Siro (Stadio Giuseppe Meazza)', lat: 45.47809, lon: 9.12395, capacity: 75817 };
const TEAMS: [id: number, name: string][] = [[108, 'Inter'], [98, 'AC Milan']];

const venue = defineAdapter({
  id: 'venues-milan',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    const v: Entity = { id: 'venues-milan:' + SAN_SIRO.key, kind: 'venue', source: 'venues-milan', basis: 'observed', label: SAN_SIRO.name, lat: SAN_SIRO.lat, lon: SAN_SIRO.lon, t: Date.now(), props: { venue: SAN_SIRO.key, capacity: SAN_SIRO.capacity, url: 'https://www.sansiro.it/' } };
    ctx.setEntities([v]);
  },
});

const matches = defineAdapter({
  id: 'football-data',
  intervalMs: 10 * 60e3,
  requires: ['FOOTBALL_DATA_API_KEY'],
  async poll(ctx) {
    const day = (t: number) => new Date(t).toISOString().slice(0, 10), now = Date.now(), out: CityEvent[] = [];
    for (const [id, name] of TEAMS) {
      const d = await ctx.json<any>(`https://api.football-data.org/v4/teams/${id}/matches?dateFrom=${day(now - 864e5)}&dateTo=${day(now + 21 * 864e5)}`, { headers: { 'X-Auth-Token': ctx.secret('FOOTBALL_DATA_API_KEY')! } });
      for (const m of d.matches ?? []) {
        if (m.homeTeam?.id !== id) continue; // home matches only: both clubs play at San Siro
        const start = ts(m.utcDate); if (!start) continue;
        const live = ['IN_PLAY', 'PAUSED'].includes(m.status), done = m.status === 'FINISHED', s = m.score?.fullTime;
        out.push({
          id: 'football-data:' + m.id, kind: 'sports', source: 'football-data', title: `${m.homeTeam.shortName ?? name} v ${m.awayTeam?.shortName ?? m.awayTeam?.name}`,
          detail: [m.competition?.name, live || done ? `${s?.home ?? 0}-${s?.away ?? 0}${done ? ', full time' : ''}` : undefined].filter(Boolean).join(' · '),
          lat: SAN_SIRO.lat, lon: SAN_SIRO.lon, place: SAN_SIRO.name, t: live ? now : start, start, end: start + 2 * 3600e3, severity: 2, basis: live || done ? 'observed' : 'scheduled', expires: start + 12 * 3600e3,
          url: 'https://www.sansiro.it/', props: { venue: SAN_SIRO.key, league: m.competition?.name, home: m.homeTeam?.name, away: m.awayTeam?.name, state: live ? 'live' : done ? 'final' : 'pre' },
        });
      }
    }
    ctx.setEvents(out);
  },
});

export default defineAdapter([venue, matches]);
