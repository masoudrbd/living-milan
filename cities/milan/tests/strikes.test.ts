import { describe as group, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { build, classify, layerNote, mergeNotes, ownBands, parseList, parseRss, railBands, sectorEn, staffEn, windowOf, windowText, type Strike } from '../adapters/civic/strikes.ts';
import { localTime } from '../../../server/src/core/adapter.ts';

// The MIT strike calendar, from the RSS and list saved on 14 December 2026 (no network).
const rss = parseRss(readFileSync(new URL('./fixtures/mit-scioperi.rss', import.meta.url), 'utf8'));
const list = parseList(readFileSync(new URL('./fixtures/mit-scioperi.html', import.meta.url), 'utf8'));
const all = mergeNotes(rss, list), byId = (id: string) => all.find((s) => s.id === id)!;
const at = (s: string) => localTime(s)!;

group('MIT strike feed', () => {
  it('reads every item with its id, dates and fields', () => {
    expect(rss.length).toBe(45); expect(list.length).toBe(45);
    expect(byId('8631')).toMatchObject({ start: '2027-01-15', end: '2027-01-15', sector: 'Aereo', scope: 'Nazionale', region: 'Italia', unions: 'RSA UILT-UIL', staff: 'PERSONALE SOC. ENAV APT LINATE', mode: 'DALLE 00.00 ALLE 24.00'.replace(/^/, '24 ORE: ') });
    expect(byId('8658')).toMatchObject({ start: '2026-12-16', end: '2026-12-17' });
  });
  it('adds the notes column from the public list', () => {
    expect(all.filter((s) => s.notes).length).toBe(3);
    expect(byId('8687').notes).toMatch(/TPL SOCC\. FER\. SUD EST/);
  });
});

group('Relevance to Milan', () => {
  it('keeps national strikes that reach Milan and drops other regions and other airports', () => {
    expect(classify(byId('8631')).relevant).toBe(true); // ENAV Linate
    expect(classify(byId('8613')).relevant).toBe(true); // ENAV nationwide
    expect(classify(byId('8594')).relevant).toBe(false); // Rome airports
    expect(classify(byId('8641')).relevant).toBe(false); // Padova control centre
    expect(classify(byId('8664')).relevant).toBe(false); // Palermo local transport
    expect(classify(byId('8648')).relevant).toBe(false); // freight
    expect(classify(byId('8672')).relevant).toBe(false); // A1 fire watch in Tuscany/Emilia
  });
  it('does not count a multi-sector strike for ATM when its notes list only other local operators', () => {
    expect(classify(byId('8687')).services).toEqual(['rail']);
  });
  it('keeps Lombardy and Milan strikes whatever their scope', () => {
    const s: Strike = { id: 'x', start: '2027-03-01', end: '2027-03-01', sector: 'Trasporto pubblico locale', scope: 'Locale', region: 'Lombardia', province: 'Milano', mode: '24 ORE', unions: 'X', staff: 'PERSONALE SOC. ATM DI MILANO' };
    expect(classify(s)).toMatchObject({ relevant: true, services: ['atm'] });
  });
});

group('Time windows (Milan time)', () => {
  it('reads hours, overnight strikes and whole days', () => {
    expect(windowOf(byId('8659'))).toEqual({ start: at('2026-12-16 09:01'), end: at('2026-12-16 16:59'), allDay: false });
    expect(windowOf(byId('8658'))).toEqual({ start: at('2026-12-16 03:00'), end: at('2026-12-17 02:00'), allDay: false });
    expect(windowOf(byId('8687'))).toEqual({ start: at('2027-01-19 21:00'), end: at('2027-01-20 20:59'), allDay: false });
    expect(windowOf(byId('8613'))).toMatchObject({ start: at('2027-01-15 00:00'), end: at('2027-01-16 00:00'), allDay: true });
    expect(windowOf(byId('8631'))).toMatchObject({ allDay: true });
    expect(windowText(windowOf(byId('8658')))).toBe('Wed 16 Dec 03:00 – Thu 17 Dec 02:00');
  });
});

group('Events', () => {
  it('makes Milan-relevant strike events with English labels and guaranteed bands', () => {
    const b = build(all, at('2026-12-14 23:00')), ids = b.events.map((e) => e.id);
    expect(ids).toEqual(['strikes:8658', 'strikes:8659', 'strikes:8678', 'strikes:8670', 'strikes:8671', 'strikes:8613', 'strikes:8614', 'strikes:8631', 'strikes:8687']);
    const linate = b.events.find((e) => e.id === 'strikes:8631')!;
    expect(linate).toMatchObject({ kind: 'transit-alert', basis: 'scheduled', title: 'Air transport strike (Linate), Fri 15 Jan' });
    expect(b.events.find((e) => e.id === 'strikes:8670')!.detail).toContain('Guaranteed trains: 07:00–10:00 and 18:00–21:00');
    expect(b.events.find((e) => e.id === 'strikes:8659')!.title).toBe('Rail strike (Italo), Wed 16 Dec');
    expect(b.events.find((e) => e.id === 'strikes:8659')!.detail).not.toContain('Guaranteed');
  });
  it('says "on strike now" inside the window and tags rail for Trenord-type strikes only', () => {
    const b = build(all, at('2026-12-16 10:00')), e = b.events.find((x) => x.id === 'strikes:8659')!;
    expect(e.title).toBe('Rail strike (Italo), on strike now'); expect(e.props.status).toBe('On strike now'); expect(e.severity).toBe(3);
    const rfi: Strike = { ...byId('8670'), id: 'r', start: '2026-12-16', end: '2026-12-16', mode: '24 ORE' };
    const c = build([rfi], at('2026-12-16 10:00'));
    expect(layerNote(c.info, 'rail', at('2026-12-16 10:00'))).toMatch(/^Strike under way now: service may be reduced; guaranteed trains: 06:00–09:00 and 18:00–21:00/);
    expect(layerNote(c.info, 'atm', at('2026-12-16 10:00'))).toBeUndefined();
    expect(layerNote(c.info, 'rail', at('2026-12-15 10:00'))).toBeUndefined();
  });
  it('uses ATM bands for ATM strikes and a record\'s own bands when given', () => {
    const atm: Strike = { id: 'a', start: '2026-12-18', end: '2026-12-18', sector: 'Trasporto pubblico locale', scope: 'Territoriale', region: 'Lombardia', province: 'Milano', mode: '24 ORE', unions: 'USB', staff: 'PERSONALE SOC. ATM MILANO' };
    const e = build([atm], at('2026-12-14 23:00')).events[0];
    expect(e.title).toBe('Local public transport strike (ATM), Fri 18 Dec');
    expect(e.detail).toContain('ATM guaranteed service: from the start of service until 08:45 and 15:00–18:00');
    expect(ownBands({ ...atm, notes: 'FASCE DI GARANZIA 7.00-10.00 E 17.00-20.00' })).toBe('7.00-10.00 E 17.00-20.00');
  });
  it('labels sectors and staff in English', () => {
    expect(sectorEn('Trasporto pubblico locale')).toBe('Local public transport strike');
    expect(sectorEn('Generale')).toBe('General strike');
    expect(staffEn('PERSONALE OPERATIVO EQUIPAGGI SOC. ITALO NTV')).toBe('Staff: Equipaggi Italo NTV');
    expect(railBands('2026-12-19')).toContain('06:00–09:00'); expect(railBands('2026-12-20')).toContain('07:00–10:00'); expect(railBands('2026-12-25', true)).toContain('07:00–10:00');
  });
});
