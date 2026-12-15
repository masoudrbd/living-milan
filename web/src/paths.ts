// Where the app's files and its live server are, so the client also runs from a subfolder
// (e.g. https://example.com/wp-content/living-milan/) and against a server on another origin.
//   <meta name="live-api" content="https://live.example.com/">  live feeds from that server (it must allow CORS)
//   <meta name="live-api" content="off">                         a static copy: the city without live feeds, or the snapshot in data/ if there is one
//   <meta name="live-api" content="snapshot:./data/">            a static copy that shows the snapshot files in that folder (npm run snapshot), refreshed every few minutes
//   no tag                                                       the server that served this page (the default)
const tag = typeof document === 'undefined' ? undefined : document.querySelector<HTMLMetaElement>('meta[name="live-api"]')?.content?.trim();
/** The folder this page lives in. */
export const ROOT = typeof document === 'undefined' ? '/' : new URL('.', document.baseURI).href;
/** False on a static copy with no live server. */
export const LIVE = tag !== 'off' && !tag?.startsWith('snapshot:');
/** Where a static copy looks for its snapshot files (data/manifest.json and the rest); null when following a live server. */
export const SNAPSHOT: string | null = LIVE || typeof document === 'undefined' ? null : new URL(tag?.startsWith('snapshot:') ? tag.slice(9).trim() || './data/' : './data/', ROOT).href.replace(/\/?$/, '/');
/** The sources panel: the live server's, or the snapshot's. */
export const sourcesUrl = () => (SNAPSHOT ? SNAPSHOT + 'sources.json' : api('/api/sources'));
const API_ROOT = LIVE && tag ? new URL(tag.endsWith('/') ? tag : tag + '/', ROOT).href : ROOT;
/** A baked file of the app (city tiles, places, wiki cards) by its path from the app root. */
export const asset = (p: string) => (typeof document === 'undefined' ? '/' + p.replace(/^\/+/, '') : new URL(p.replace(/^\/+/, ''), ROOT).href);
/** An endpoint of the live server by its path, e.g. api('/api/stream'). */
export const api = (p: string) => (typeof document === 'undefined' ? '/' + p.replace(/^\/+/, '') : new URL(p.replace(/^\/+/, ''), API_ROOT).href);
