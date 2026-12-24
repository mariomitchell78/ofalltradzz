import { describe, expect, it } from 'vitest';
import { formatFieldValue, parseRecordDate, recordCompleteness, recordSectionKeys, recordSections, sectionByKey, sectionDataSchema, sectionIsFilled, serviceCategories } from './index.js';

describe('beauty record definitions', () => {
  it('covers the 8 service categories plus sensitivities, with sensitivities flagged', () => {
    expect(recordSections.map((s) => s.key).sort()).toEqual([...recordSectionKeys].sort());
    for (const c of serviceCategories) expect(sectionByKey[c]).toBeDefined();
    expect(recordSections.filter((s) => s.flagged).map((s) => s.key)).toEqual(['sensitivities']);
  });

  it('has unique field keys and at least one summary field per section', () => {
    for (const s of recordSections) {
      const keys = s.fields.map((f) => f.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(s.fields.some((f) => f.summary)).toBe(true);
    }
  });

  it('accepts valid data and rejects unknown keys, bad options and out-of-range numbers', () => {
    const hair = sectionDataSchema('hair');
    expect(hair.safeParse({ texture: '4C', length_in: 8.5, chemical_history: ['None'] }).success).toBe(true);
    expect(hair.safeParse({ texture: '5Z' }).success).toBe(false);
    expect(hair.safeParse({ length_in: 500 }).success).toBe(false);
    expect(hair.safeParse({ ssn: '123' }).success).toBe(false);
    expect(sectionDataSchema('color').safeParse({ last_colored: '2026-10-01' }).success).toBe(true);
    expect(sectionDataSchema('color').safeParse({ last_colored: 'October' }).success).toBe(false);
  });

  it('reads dates the way people type them, keeping only the precision given', () => {
    const cases: [string, string | null][] = [
      ['2026-10-01', '2026-10-01'], ['10/01/2026', '2026-10-01'], ['10/1/26', '2026-10-01'], ['10-1-2026', '2026-10-01'], ['25/12/2025', '2025-12-25'],
      ['03/2024', '2024-03'], ['March 2024', '2024-03'], ['Mar 5, 2024', '2024-03-05'], [' 2024 ', '2024'],
      ['2026-13-45', null], ['02/30/2026', null], ['October', null], ['2 weeks ago', null], ['0024', null],
    ];
    for (const [typed, saved] of cases) expect([typed, parseRecordDate(typed)]).toEqual([typed, saved]);
    expect(sectionDataSchema('locs_braids').parse({ started: '03/2024' })).toEqual({ started: '2024-03' });
    const started = sectionByKey.locs_braids.fields.find((f) => f.key === 'started')!;
    expect(['2024-03-01', '2024-03', '2024'].map((v) => formatFieldValue(started, v))).toEqual(['Mar 1, 2024', 'Mar 2024', '2024']);
  });

  it('formats values and computes completeness', () => {
    const len = sectionByKey.hair.fields.find((f) => f.key === 'length_in')!;
    expect(formatFieldValue(len, 8.5)).toBe('8.5 in');
    expect(formatFieldValue(len, undefined)).toBeNull();
    expect(recordCompleteness({ hair: { texture: '4C' }, skin: {} })).toEqual({ done: 1, total: 9, percent: 11 });
    const all = Object.fromEntries(recordSections.map((s) => [s.key, { notes: 'x' }]));
    expect(recordCompleteness(all).percent).toBe(100);
    expect(sectionIsFilled({ allergies: [], notes: '' })).toBe(false);
    expect(sectionIsFilled({ allergies: ['Latex'] })).toBe(true);
  });
});

describe('visit notes', () => {
  it('requires a service and summary and bounds the rest', async () => {
    const { visitNoteSchema } = await import('./index.js');
    expect(visitNoteSchema.safeParse({ service: 'Retwist', summary: 'Low tension', next_visit_weeks: 6, products: [{ name: 'Aloe gel' }] }).success).toBe(true);
    expect(visitNoteSchema.safeParse({ service: 'Retwist' }).success).toBe(false);
    expect(visitNoteSchema.safeParse({ service: 'x', summary: 'y', next_visit_weeks: 80 }).success).toBe(false);
    expect(visitNoteSchema.safeParse({ service: 'x', summary: 'y', secret: 1 }).success).toBe(false);
  });
});
