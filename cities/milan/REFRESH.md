# Keeping Living Milan up to date

Two kinds of data, two rhythms.

**Live and scheduled feeds update themselves.** The server polls every adapter in `cities/milan/adapters/` and the engine's
worldwide ones on their own intervals (ATM timetable positions every 15 s and the GTFS once a day, BikeMi every minute,
ARPA weather, rivers and air hourly, aircraft every few seconds, and so on). Nothing has to be rebuilt for them; see
`npm run probe -- '^atm' 10` and `/api/sources` for their state.

**The map is baked**, and changes when its sources do: OpenStreetMap (daily), Overture (monthly), ATM's GTFS (weekly to
monthly, new lines and diversions), the Comune's roof heights and heritage list (rarely), Wikidata (continuously).
A weekly rebake is plenty.

```sh
REFRESH=1 npm run bake      # fetch every source again and rebuild web/public/city/ (unattended; ~30 min, 4 GB RAM)
```

Without `REFRESH`, downloads under `.geo/milan/` are reused and only the build runs (about 2 minutes).
What the Milan recipe (`cities/milan/bake.sh`) adds to the worldwide bake:

| Step | Script | Source |
|---|---|---|
| Measured roof heights as height hints | `bake/heights.py` | Comune di Milano, *Tetti verdi potenziali* (from the DBT), CC BY 4.0 |
| Tram, bus, trolleybus and train routes | `bake/osm_routes.py` | OpenStreetMap route relations, ODbL |
| ATM GTFS mended; S, R, RE trains as their own GTFS | `bake/transit_shapes.py` | ATM GTFS (AMAT / Comune), CC BY 4.0; OSM |
| Building records | `bake/fetch_wiki.py`, `bake/records.py` | Comune heritage list (SIRBeC), CC BY 4.0; Wikidata, CC0 |

## Automatically

- **GitHub Actions** (`.github/workflows/bake-milan.yml`) rebakes every Monday at 03:17 UTC and on demand (Actions → bake
  milan → Run workflow), and keeps the packed city (`release/living-milan-city-<v>.tar`) as an artifact for 14 days.
  To let others download it with `tools/get-city.sh`, publish it (for example as a GitHub release) and set `CITY_URL` in
  `cities/milan/tiles.env`.
- **On a server** of your own, a cron line does the same and restarts nothing until the new tiles are in place:
  ```cron
  17 4 * * 1  cd /opt/living-milan-src && git pull -q && REFRESH=1 npm run bake >> bake.log 2>&1 && sh tools/pack-city.sh && deploy/push.sh ubuntu@SERVER_IP
  ```

## To put it online

Nothing is deployed yet. [docs/DEPLOY.md](../../docs/DEPLOY.md) applies as written, with `CITY=milan` and
`COMPOSE_PROJECT_NAME=living-milan` in the server's `.env`. What it needs and nobody has set up yet:

- a small VPS (1 vCPU / 1 GB is enough, 2 / 4 GB comfortable) with Docker, reachable over SSH;
- a domain, ideally on Cloudflare (free plan) with a Cloudflare Tunnel token in `.env.tunnel`, or ports 80/443 open for Caddy;
- `PUBLIC_URL` set, and for a public or commercial site `AIRCRAFT_PROVIDER=adsb.lol` (adsb.fi is personal, non-commercial use only);
- `tools/pack-city.sh` run after a bake, so `deploy/push.sh` can send the tiles (it reads `cities/milan/tiles.env`).
