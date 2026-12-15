# A static copy of the client

The client can run from any folder of an ordinary web host (shared hosting, a CDN, GitHub Pages),
with the baked city as plain files. Live feeds still need the Node server (`npm start`) somewhere.

## Build

```bash
CITY=milan BASE=./ npm run build     # dist/ with relative paths
cp -r web/public/city dist/city      # the baked tiles (kept gzipped: *.gz)
cp deploy/static.htaccess dist/.htaccess   # Apache: serve *.gz with Content-Encoding: gzip
```

In `dist/index.html` replace `%PUBLIC_URL%` with the public address of the folder
(the server does this itself when it serves the page), and add one tag after `<meta charset>`:

```html
<meta name="live-api" content="off">                      <!-- the city only, no live feeds -->
<meta name="live-api" content="https://live.example.com/"> <!-- live feeds from a server elsewhere -->
```

Without the tag the client reads the API from the server that served the page, as before.

## Pointing a static copy at a live server

Run the server anywhere reachable over HTTPS (see DEPLOY.md) and allow the static site's origin:

```bash
CORS_ORIGINS=https://masoudbanafsheh.com CITY=milan PUBLIC_URL=https://live.example.com npm start
```

Then set `<meta name="live-api" content="https://live.example.com/">` in the static copy's index.html.
The stream (`/api/stream`) is Server-Sent Events, so any proxy in front must not buffer it.


## Snapshot mode (live layers without a server)

A static copy can show the live layers as of the last snapshot, refreshed every few minutes, with no Node server:

```bash
CITY=milan npm run snapshot          # polls every feed once (about a minute), writes data/snapshot-out/
```

It writes `manifest.json` (generated time, counts and state per source) and, gzipped, `snapshot.json` (what
`/api/snapshot` and the stream open with), `sources.json` (the sources panel) and `schedule.json` (a 150-minute window
of the ATM and Trenord timetables). Upload them to `data/` next to `index.html` (the static .htaccess serves
`name.json` from `name.json.gz`), and set

```html
<meta name="live-api" content="snapshot:./data/">
```

(with `off` the client also looks for `data/manifest.json`). The client re-reads the manifest every 3 minutes,
shows "Updated HH:MM" in the status line, and moves the scheduled metro, trams, buses and trains every 2 seconds from the
timetable window, so they keep moving between snapshots. Other moving things (aircraft) are shown where the snapshot saw them,
for up to 20 minutes after they expire. Per-stop predictions, "nearby" lookups, image relays and history replay need the server.

On masoudbanafsheh.com this runs from GitHub Actions: `.github/workflows/snapshot-feeds.yml` every 15 minutes uploads only
`data/` to `wp-content/living-milan/data/`, checks it over HTTPS, and keeps one issue "Snapshot status"; the publish
watchdog flags a snapshot older than 2 hours. Feeds that need a secret which is not set stay dormant.
