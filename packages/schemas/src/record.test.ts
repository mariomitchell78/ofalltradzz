import { describe, expect, it } from 'vitest';
import { formatFieldValue, recordCompleteness, recordSectionKeys, recordSections, sectionByKey, sectionDataSchema, sectionIsFilled, serviceCategories } from './index.js';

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
