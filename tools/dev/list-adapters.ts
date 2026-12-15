process.env.CITY ??= 'milan';
const { loadAdapters } = await import('../../server/src/core/load.ts');
for (const a of await loadAdapters()) console.log(a.id, a.intervalMs, a.poll ? 'poll' : 'stream', JSON.stringify(a.requires ?? []), JSON.stringify(a.optional ?? []));
