// Where the app's files and its live server are, so the client also runs from a subfolder
// (e.g. https://example.com/wp-content/living-milan/) and against a server on another origin.
//   <meta name="live-api" content="https://live.example.com/">  live feeds from that server (it must allow CORS)
//   <meta name="live-api" content="off">                         a static copy: the city without live feeds
//   no tag                                                       the server that served this page (the default)
const tag = typeof document === 'undefined' ? undefined : document.querySelector<HTMLMetaElement>('meta[name="live-api"]')?.content?.trim();
/** The folder this page lives in. */
export const ROOT = typeof document === 'undefined' ? '/' : new URL('.', document.baseURI).href;
/** False on a static copy with no live server. */
export const LIVE = tag !== 'off';
const API_ROOT = tag && tag !== 'off' ? new URL(tag.endsWith('/') ? tag : tag + '/', ROOT).href : ROOT;
/** A baked file of the app (city tiles, places, wiki cards) by its path from the app root. */
export const asset = (p: string) => (typeof document === 'undefined' ? '/' + p.replace(/^\/+/, '') : new URL(p.replace(/^\/+/, ''), ROOT).href);
/** An endpoint of the live server by its path, e.g. api('/api/stream'). */
export const api = (p: string) => (typeof document === 'undefined' ? '/' + p.replace(/^\/+/, '') : new URL(p.replace(/^\/+/, ''), API_ROOT).href);
