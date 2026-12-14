# Data sources

Generated 2026-12-14 20:43 UTC by `npm run registry` from the registry files and a running server. Do not edit by hand; edit the registry.

**34 sources investigated.** 17 integrated with no credentials, 3 integrated but waiting for a key, 4 baked into the city, 2 verified but not integrated, 3 restricted by terms or access, 3 unavailable, 2 rejected. At generation time 17 adapters were healthy and 0 were failing.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| Birds | JSON | EBIRD_API_KEY |
| AIS Stream | AIS position and static messages over websocket | AISSTREAM_API_KEY (free at aisstream.io) |
| AISHub data exchange | Latest vessel positions JSON | AISHUB_USERNAME (run and share an AIS receiver) |

## Integrated (17)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [ARPA Lombardia air quality network](https://www.dati.lombardia.it/d/nicp-bhqi) | ARPA Lombardia | near-real-time | ok | 3 h | hourly values about 2 h… | CC0 1.0 (Public Domain Dedication); attribution ARPA LOMBAR… | An air-quality event is raised when a station's newest PM10 daily mean is above the EU limit of 50 µg/m³; it is not an official smog alert … |
| [Sensor.Community volunteer air sensors](https://github.com/opendata-stuttgart/meta/wiki/APIs) | Sensor.Community | live | ok | 70 s | 1177 ms | Open Database License (ODbL) | Low-cost sensors, uncalibrated; humidity inflates PM readings. |
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | ok | 1 s | 150 ms | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | ok | – | 140 ms | US Government work, public domain | Small events can appear hours later, after review. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | ok | 10 h | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Area C gates and charge hours](https://dati.comune.milano.it/dataset/ds82_infogeo_varchi_elettronici_localizzazione_) | Comune di Milano / AMAT | scheduled | ok | 0 s | 962 ms | Creative Commons Attribution (cc-by, as listed on dati.comu… | In force is computed from the published rule and Milan's public holidays (national ones plus 7 December). Suspensions by ordinance are not … |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | ok | – | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | ok | 0 s | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | ok | 0 s | 0.46 to 3.8 s | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [ATM metro (M1-M5) scheduled positions](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / AMAT for the Comune di Milano | scheduled | ok | 0 s | 1633 ms | Creative Commons Attribution (cc-by, as listed on dati.comu… | ATM publishes no public real-time vehicle positions, so these are timetable positions (basis scheduled), drawn in a straight line between c… |
| [ATM metro stations](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / AMAT for the Comune di Milano | static | ok | 0 s | – | Creative Commons Attribution (cc-by, as listed on dati.comu… | Station position is the mean of its platforms; names are tidied from the lower-case GTFS names. |
| [ATM trams scheduled positions](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / AMAT for the Comune di Milano | scheduled | ok | 0 s | – | Creative Commons Attribution (cc-by, as listed on dati.comu… | ATM publishes no public real-time vehicle positions, so these are timetable positions (basis scheduled), drawn in a straight line between c… |
| [BikeMi bike share docks](https://gbfs.urbansharing.com/bikemi.com/gbfs.json) | IGPDecaux (BikeMi), via Urban Sharing | live | ok | 15 s | 543 ms | CC BY 4.0 (as listed for this feed in the Mobility Database… | Virtual stations are skipped. |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | ok | – | 360 ms | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [ARPA Lombardia river gauges (Seveso, Lambro)](https://www.dati.lombardia.it/d/647i-nhxk) | ARPA Lombardia | near-real-time | ok | 2 h | newest reading 1-3 h old | CC0 1.0 (Public Domain Dedication); attribution ARPA - Regi… | Levels are above each gauge's own zero. ARPA's flood alert thresholds are not in the open data, so no flood stages are claimed. The Navigli… |
| [ARPA Lombardia weather stations](https://www.dati.lombardia.it/d/647i-nhxk) | ARPA Lombardia | near-real-time | ok | 3 h | newest reading 1-3 h ol… | CC0 1.0 (Public Domain Dedication); attribution ARPA - Regi… | Times are ora solare (UTC+1 all year), converted. Rain is summed over the last hour of 10-minute amounts. |
| [Current weather at the city's centre](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | ok | 6 min | – | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. A city with its own weather service replaces this feed with one of the same … |

## Baked into the city (4)

| Source | Provider | License | Result | Limitations |
|---|---|---|---|---|
| [OpenStreetMap (Geofabrik Nord-Ovest Italy extract)](https://download.geofabrik.de/europe/italy/nord-ovest.html) | OpenStreetMap contributors / Geofabrik | ODbL 1.0, attribution required (© OpenStreetMap c… | 570 MB extract downloaded and parsed by the worldwide bake | Building heights are estimated from the kind of building where OSM has no height or levels. |
| [Overture Maps buildings and water](https://docs.overturemaps.org/guides/buildings/) | Overture Maps Foundation | ODbL 1.0 (buildings include OpenStreetMap data); … | Read with DuckDB by the worldwide bake | Few footprints carry a height; the rest are estimated. |
| [Terrarium elevation tiles (AWS Open Data)](https://registry.opendata.aws/terrain-tiles/) | Mapzen / AWS Open Data (Copernicus, SRT… | Various open licenses with attribution; see https… | Fetched and resampled to a 10 m ground raster by the bake | About 30 m source resolution; Milan is almost flat (100-150 m). |
| [ATM timetables in GTFS (metro, tram, bus)](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | AMAT for the Comune di Milano, from ATM… | CC BY 4.0 (Comune di Milano open data portal) | HTTP 200, 27 MB zip (feed dated 2026-12-01). Only the metro shapes are usable; tram and bus shapes all sit near 0°N 4°W, so… | Schedules only: ATM publishes no open GTFS-realtime vehicle positions. The atm-metro and atm-trams feeds place vehicles from this… |

## Verified, not integrated (2)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [Cooltra e-mopeds (GBFS)](https://maas.zeus.cooltra.com/gbfs/milan/3.0/en/gbfs.json) | Cooltra | not tested | Listed, not integrated: free-floating mopeds add little to the scene. |
| [Trenord regional and suburban (S) trains timetable](https://www.dati.lombardia.it/d/3z4k-mxz9) | Trenord | 2026-12-14: HTTP 200, 1.7 MB, but calendar_dates runs 2026-07-26 to 2026-12-12: no service for today, after the 13 December timet… | Stale until Trenord republishes. When it does, the same scheduled-position adapter as ATM's can draw the S lines (kind commuter), and the zip can go … |

## Restricted (3)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [ATM GiroMilano app API](https://giromilano.atm.it/) | ATM | not tested | Not probed: an undocumented internal API with no published terms is outside the adapter rules. |
| [Bird e-scooters (GBFS)](https://mds.bird.co/gbfs/v2/public/milan/gbfs.json) | Bird | not tested | Free-floating vehicles; licence terms not accepted here. |
| [RFI ViaggiaTreno train running information](http://www.viaggiatreno.it/) | RFI / Trenitalia | 2026-12-14: Empty reply from server (curl 52) to a departures request for Milano Centrale | Undocumented and without terms; would also need train positions inferred from station passages. |

## Unavailable (3)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [Comune di Milano real-time datasets (traffic, parking, lighting, events)](https://dati.comune.milano.it/) | Comune di Milano | 2026-12-14: CKAN API HTTP 200; no real-time dataset: "tempo reale" 0 results, "semafori" 0; parking (ds342), car-sharing areas, E… | Static registers could be baked as overlays instead. |
| [ATM real-time vehicle positions (GTFS-realtime)](https://mobilitydatabase.org/) | ATM | 2026-12-14: No GTFS-realtime feed for ATM or Milan in the Mobility Database catalogue (feeds_v2.csv) or on dati.comune.milano.it … | If ATM or AMAT publishes one, it needs no code: add it to city.json "transit". |
| Navigli and Seveso diversion levels | Consorzio di Bonifica Est Ticino Villor… | 2026-12-14: No open feed for canal levels found on dati.lombardia.it or dati.comune.milano.it; the canals are regulated, not natu… | The Seveso and Lambro gauges are covered by arpa-rivers. |

## Rejected (2)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [Area C entries per day and hour](https://dati.comune.milano.it/) | Comune di Milano | 2026-12-14: CKAN search lists yearly files (2012-2016 and later); no current-day counts | Historical only. |
| [Trenitalia GTFS-realtime trip updates (BusOne proxy)](https://proxy.busone.app/trenitalia/readme) | BusOne (third party) | not tested | Trip updates only (no positions), for Trenitalia rather than Trenord, which runs Milan's suburban trains; served by a third party. |
