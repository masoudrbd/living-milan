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
