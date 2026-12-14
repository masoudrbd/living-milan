# Data sources

Generated 2026-12-14 21:53 UTC by `npm run registry` from the registry files. Do not edit by hand; edit the registry.

**57 sources investigated.** 30 integrated with no credentials, 4 integrated but waiting for a key, 4 baked into the city, 0 verified but not integrated, 3 restricted by terms or access, 11 unavailable, 5 rejected.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| Inter and AC Milan home matches | JSON | Register at https://www.football-data.org/client/register and set FOOTBALL_DATA_API_KEY in .env |
| Birds | JSON | EBIRD_API_KEY |
| AIS Stream | AIS position and static messages over websocket | AISSTREAM_API_KEY (free at aisstream.io) |
| AISHub data exchange | Latest vessel positions JSON | AISHUB_USERNAME (run and share an AIS receiver) |

## Integrated (30)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [Modelled air quality, UV and pollen](https://open-meteo.com/en/docs/air-quality-api) | Open-Meteo (CAMS European model) | near-real-time | – | – | – | CC BY 4.0 (Copernicus CAMS, Open-Meteo) | Model estimates (basis estimated), not ARPA station measurements; pollen is seasonal (zero in winter). |
| [ARPA Lombardia air quality network](https://www.dati.lombardia.it/d/nicp-bhqi) | ARPA Lombardia | near-real-time | – | – | hourly values about 2 h… | CC0 1.0 (Public Domain Dedication); attribution ARPA LOMBAR… | An air-quality event is raised when a station's newest PM10 daily mean is above the EU limit of 50 µg/m³; it is not an official smog alert … |
| [Sensor.Community volunteer air sensors](https://github.com/opendata-stuttgart/meta/wiki/APIs) | Sensor.Community | live | – | – | 0.5-1 s | Open Database License (ODbL) | Low-cost sensors, uncalibrated; humidity inflates PM readings. |
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | – | – | ~0.2 s HTTP, position a… | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Italian public holidays (+ Sant'Ambrogio)](https://date.nager.at/Api) | Nager.Date | scheduled | – | – | – | MIT (Nager.Date) | 7 December (Milan's patron saint) is added in code; it is a local, not national, holiday. |
| [Transport strikes (scioperi) relevant to Milan](https://scioperi.mit.gov.it/mit2/public/scioperi/rss) | Ministero delle Infrastrutture e dei Tr… | scheduled | – | – | – | CC BY 4.0 (MIT open data catalogue, dataset "Scioperi dei t… | Transport strikes only: the MIT calendar does not list school, health or other general strikes. Announced strikes can be revoked or reduced… |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | – | – | 0.29 s | US Government work, public domain | Small events can appear hours later, after review. |
| [Weekly street markets and farmers' markets](https://dati.comune.milano.it/dataset/ds291-economia-mercati-settimanali-scoperti) | Comune di Milano | scheduled | – | – | – | CC BY 4.0 (Comune di Milano) | Scheduled from the register: holiday cancellations or temporary moves are not published. |
| [Public EV charging sites](https://dati.comune.milano.it/dataset/ds540_colonnine-di-ricarica) | Comune di Milano / AMAT | static | – | – | – | CC BY 4.0 (Comune di Milano) | Locations, operators and point counts only; live availability is not published openly. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | – | – | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Open now: places with OpenStreetMap opening hours](https://wiki.openstreetmap.org/wiki/Key:opening_hours) | OpenStreetMap contributors via Overpass… | scheduled | – | – | – | ODbL 1.0 (© OpenStreetMap contributors) | Hours are as mapped; holiday closures not in the tag are unknown. Bounded to about 600 places, Wikidata-tagged ones first. Hours rules the … |
| [Area C gates and charge hours](https://dati.comune.milano.it/dataset/ds82_infogeo_varchi_elettronici_localizzazione_) | Comune di Milano / AMAT | scheduled | – | – | – | Creative Commons Attribution (cc-by, as listed on dati.comu… | In force is computed from the published rule and Milan's public holidays (national ones plus 7 December). Suspensions by ordinance are not … |
| [INGV earthquakes near Milan](https://webservices.ingv.it/) | INGV (Istituto Nazionale di Geofisica e… | near-real-time | – | – | – | CC BY 4.0 (INGV) | Reviewed locations can change in the first hours; the engine's USGS feed only lists bigger quakes. |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | – | – | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | – | – | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | – | – | 0.46 to 3.8 s | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [ATM buses (scheduled positions)](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / Comune di Milano | scheduled | – | – | – | CC BY 4.0 (Comune di Milano) | Where the timetable says a bus should be, not a GPS fix: ATM publishes no open real-time feed. Capped to a few hundred vehicles. |
| [ATM metro (M1-M5) scheduled positions](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / AMAT for the Comune di Milano | scheduled | – | – | 27.5 MB in about 6 s | Creative Commons Attribution (cc-by, as listed on dati.comu… | ATM publishes no public real-time vehicle positions, so these are timetable positions (basis scheduled), drawn in a straight line between c… |
| [ATM metro stations](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / AMAT for the Comune di Milano | static | – | – | – | Creative Commons Attribution (cc-by, as listed on dati.comu… | Station position is the mean of its platforms; names are tidied from the lower-case GTFS names. |
| [ATM trams scheduled positions](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | ATM / AMAT for the Comune di Milano | scheduled | – | – | – | Creative Commons Attribution (cc-by, as listed on dati.comu… | ATM publishes no public real-time vehicle positions, so these are timetable positions (basis scheduled), drawn in a straight line between c… |
| [BikeMi bike share docks](https://gbfs.urbansharing.com/bikemi.com/gbfs.json) | IGPDecaux (BikeMi), via Urban Sharing | live | – | – | 0.5-0.7 s HTTP; last_re… | CC BY 4.0 (as listed for this feed in the Mobility Database… | Virtual stations are skipped. |
| [Cooltra e-mopeds and e-scooters](https://github.com/MobilityData/gbfs/blob/master/systems.csv) | Cooltra | live | – | – | – | CC BY 4.0 (per MobilityData systems.csv) | Free-floating vehicles only while the service runs; ids rotate per GBFS privacy rules. |
| [RFI rail infomobility notices (Lombardy)](https://www.rfi.it/it/news-e-media/infomobilita.html) | RFI (Rete Ferroviaria Italiana) | near-real-time | – | – | – | RFI public RSS (attribution) | Line-level notices without coordinates; Italian text, title only. |
| [Trenord regional and suburban (S) trains (scheduled positions)](https://www.dati.lombardia.it/d/3z4k-mxz9) | Trenord / Regione Lombardia | scheduled | – | – | – | CC BY 4.0 (Regione Lombardia open data portal) | Scheduled positions only. Starts drawing by itself once Trenord republishes the GTFS. |
| [San Siro stadium](https://www.sansiro.it/) | Living Milan | static | – | – | – | n/a (coordinates from OSM, ODbL) | Gives match events a place. |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | – | – | median 40 s, 90% under … | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [ARPA Lombardia river gauges (Seveso, Lambro)](https://www.dati.lombardia.it/d/647i-nhxk) | ARPA Lombardia | near-real-time | – | – | newest reading 1-3 h old | CC0 1.0 (Public Domain Dedication); attribution ARPA - Regi… | Levels are above each gauge's own zero. ARPA's flood alert thresholds are not in the open data, so no flood stages are claimed. The Navigli… |
| [48-hour forecast and 10-day history](https://open-meteo.com/en/docs) | Open-Meteo | scheduled | – | – | – | CC BY 4.0 | Model forecast for one point, not observations (ARPA stations give those). |
| [ARPA Lombardia weather stations](https://www.dati.lombardia.it/d/647i-nhxk) | ARPA Lombardia | near-real-time | – | – | newest reading 1-3 h ol… | CC0 1.0 (Public Domain Dedication); attribution ARPA - Regi… | Times are ora solare (UTC+1 all year), converted. Rain is summed over the last hour of 10-minute amounts. |
| [Current weather at the city's centre](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | – | – | – | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. A city with its own weather service replaces this feed with one of the same … |

## Baked into the city (4)

| Source | Provider | License | Result | Limitations |
|---|---|---|---|---|
| [OpenStreetMap (Geofabrik Nord-Ovest Italy extract)](https://download.geofabrik.de/europe/italy/nord-ovest.html) | OpenStreetMap contributors / Geofabrik | ODbL 1.0, attribution required (© OpenStreetMap c… | 570 MB extract downloaded and parsed by the worldwide bake | Building heights are estimated from the kind of building where OSM has no height or levels. |
| [Overture Maps buildings and water](https://docs.overturemaps.org/guides/buildings/) | Overture Maps Foundation | ODbL 1.0 (buildings include OpenStreetMap data); … | Read with DuckDB by the worldwide bake | Few footprints carry a height; the rest are estimated. |
| [Terrarium elevation tiles (AWS Open Data)](https://registry.opendata.aws/terrain-tiles/) | Mapzen / AWS Open Data (Copernicus, SRT… | Various open licenses with attribution; see https… | Fetched and resampled to a 10 m ground raster by the bake | About 30 m source resolution; Milan is almost flat (100-150 m). |
| [ATM timetables in GTFS (metro, tram, bus)](https://dati.comune.milano.it/dataset/ds929-orari-del-trasporto-pubblico-locale-nel-comune-di-milano-in-formato-gtfs) | AMAT for the Comune di Milano, from ATM… | CC BY 4.0 (Comune di Milano open data portal) | HTTP 200, 27 MB zip (feed dated 2026-12-01). Only the metro shapes are usable; tram and bus shapes all sit near 0°N 4°W, so citie… | Schedules only: ATM publishes no open GTFS-realtime vehicle positions. The atm-metro and atm-trams feeds place vehicles from this… |

## Restricted (3)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [ATM GiroMilano app API](https://giromilano.atm.it/) | ATM | not tested | Not probed: an undocumented internal API with no published terms is outside the adapter rules. |
| [Bird e-scooters (GBFS)](https://mds.bird.co/gbfs/v2/public/milan/gbfs.json) | Bird | not tested | Free-floating vehicles; licence terms not accepted here. |
| [RFI ViaggiaTreno train running information](http://www.viaggiatreno.it/) | RFI / Trenitalia | 2026-12-14: Empty reply from server (curl 52) to a departures request for Milano Centrale | Undocumented and without terms; would also need train positions inferred from station passages. |

## Unavailable (11)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [Commissione di Garanzia Sciopero strike calendar](https://cgsse.it/calendario-scioperi) | Commissione di Garanzia dell'attuazione… | 2026-12-14: Calendar is an HTML search with no export; /rss.xml lists internal "Sindacato N Sciopero N" adhesion and revocation r… | No usable machine-readable calendar published. Would add general, school and health strikes. |
| [Comune di Milano real-time datasets (traffic, parking, lighting, events)](https://dati.comune.milano.it/) | Comune di Milano | 2026-12-14: CKAN API HTTP 200; no real-time dataset: "tempo reale" 0 results, "semafori" 0; parking (ds342), car-sharing areas, E… | Static registers could be baked as overlays instead. |
| [Comune di Milano, ATM and Trenord strike notices](https://www.comune.milano.it/home/scioperi-e-assemblee) | Comune di Milano / ATM / Trenord | 2026-12-14: Comune page answered 403 to automated requests; ATM and Trenord publish strike notices as web pages and app messages,… | Not scraped. ATM and Trenord pages were used only to confirm the published guaranteed bands. |
| [Teatro alla Scala programme](https://www.teatroallascala.org/) | Teatro alla Scala | 2026-12-14: Calendar only as HTML; no feed or API | Not scraped. |
| [YesMilano / Comune event listings](https://www.yesmilano.it/) | Comune di Milano | 2026-12-14: RSS endpoints return 403; no documented API | Not scraped. |
| [ATM real-time vehicle positions (GTFS-realtime)](https://mobilitydatabase.org/) | ATM | 2026-12-14: No GTFS-realtime feed for ATM or Milan in the Mobility Database catalogue (feeds_v2.csv) or on dati.comune.milano.it … | If ATM or AMAT publishes one, it needs no code: add it to city.json "transit". |
| [ATM service news and infomobility](https://www.atm.it/it/ViaggiaConNoi/Infomobilita/Pagine/default.aspx) | ATM | 2026-12-14: No RSS or API (feed URLs 404); only HTML pages and the app | Not scraped. |
| [Linate and Malpensa departures and arrivals](https://www.milanolinate-airport.com/) | SEA Milan Airports | 2026-12-14: No documented public API; the site uses an undocumented internal endpoint | Not used. Aircraft positions come from the engine's aircraft feed. |
| [Other Milan sharing operators (Voi, Dott, Lime, MiMoto, Share Now)](https://github.com/MobilityData/gbfs/blob/master/systems.csv) | various | 2026-12-14: MobilityData systems.csv lists only Bird, Cooltra and BikeMi for Milan | No open GBFS published for these operators; their app APIs are private and are not used. |
| [Trenord service news](https://www.trenord.it/) | Trenord | 2026-12-14: No RSS or API found (404); the real-time line status in the Trenord app uses an undocumented API | Not used. RFI notices cover planned works on the network. |
| Navigli and Seveso diversion levels | Consorzio di Bonifica Est Ticino Villor… | 2026-12-14: No open feed for canal levels found on dati.lombardia.it or dati.comune.milano.it; the canals are regulated, not natu… | The Seveso and Lambro gauges are covered by arpa-rivers. |

## Rejected (5)

| Source | Provider | Tested | Why |
|---|---|---|---|
| [Pharmacies on duty (farmacie di turno)](https://www.federfarmalombardia.it/servizi/api-federfarmalombardia-intro/) | Federfarma Lombardia (E015) | 2026-12-14: The only published source for duty rosters is a private, paid API | Not used. The open-now places feed marks pharmacies open or closed from their OSM hours, which does not include night duty rotas. |
| [Area C entries per day and hour](https://dati.comune.milano.it/) | Comune di Milano | 2026-12-14: CKAN search lists yearly files (2012-2016 and later); no current-day counts | Historical only. |
| [Trenitalia GTFS-realtime trip updates (BusOne proxy)](https://proxy.busone.app/trenitalia/readme) | BusOne (third party) | not tested | Trip updates only (no positions), for Trenitalia rather than Trenord, which runs Milan's suburban trains; served by a third party. |
| [Blitzortung lightning](https://www.blitzortung.org/) | Blitzortung.org | 2026-12-14: Data may not be used in public apps without permission | Not used. |
| [RainViewer radar tiles](https://www.rainviewer.com/api.html) | RainViewer | 2026-12-14: Terms limit the free API to personal and educational use | Not used. |
