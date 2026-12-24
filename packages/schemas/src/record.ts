import { z } from 'zod';

/**
 * Beauty record field definitions (REC-1, REC-3). One source of truth for the form,
 * the summary tiles and validation. Stored as a JSON object per entry version; the
 * database checks shape and size, these schemas check fields and values.
 */
export const recordSectionKeys = [
  'hair',
  'locs_braids',
  'barbering',
  'skin',
  'nails',
  'lashes_brows',
  'makeup',
  'color',
  'sensitivities',
] as const;
export type RecordSectionKey = (typeof recordSectionKeys)[number];

export type FieldDef =
  | { key: string; label: string; type: 'select'; options: readonly string[]; summary?: boolean }
  | { key: string; label: string; type: 'multi'; options: readonly string[]; summary?: boolean }
  | { key: string; label: string; type: 'number'; unit?: string; min: number; max: number; summary?: boolean }
  | { key: string; label: string; type: 'text'; maxLength?: number; multiline?: boolean; summary?: boolean }
  | { key: string; label: string; type: 'date'; summary?: boolean };

export type SectionDef = { key: RecordSectionKey; label: string; hint: string; flagged?: boolean; fields: readonly FieldDef[] };

const notes: FieldDef = { key: 'notes', label: 'Notes for your provider', type: 'text', maxLength: 1000, multiline: true };

export const recordSections: readonly SectionDef[] = [
  {
    key: 'sensitivities',
    label: 'Sensitivities',
    hint: 'Allergies and reactions every provider should know',
    flagged: true,
    fields: [
      { key: 'allergies', label: 'Known allergies', type: 'multi', options: ['PPD (hair dye)', 'Latex', 'Fragrance', 'Nickel', 'Ammonia', 'Lanolin', 'Formaldehyde', 'Adhesive (lash glue)', 'Other'], summary: true },
      { key: 'tender_areas', label: 'Tender areas or limits', type: 'text', maxLength: 300, summary: true },
      { key: 'reactions', label: 'Past reactions', type: 'text', maxLength: 500, multiline: true },
      { key: 'patch_test_date', label: 'Last patch test', type: 'date' },
    ],
  },
  {
    key: 'hair',
    label: 'Hair',
    hint: 'Texture, porosity and history',
    fields: [
      { key: 'texture', label: 'Texture', type: 'select', options: ['1A', '1B', '1C', '2A', '2B', '2C', '3A', '3B', '3C', '4A', '4B', '4C', 'Not sure'], summary: true },
      { key: 'porosity', label: 'Porosity', type: 'select', options: ['Low', 'Normal', 'High', 'Not sure'], summary: true },
      { key: 'density', label: 'Density', type: 'select', options: ['Low', 'Medium', 'High'], summary: true },
      { key: 'length_in', label: 'Length', type: 'number', unit: 'in', min: 0, max: 80, summary: true },
      { key: 'scalp', label: 'Scalp', type: 'select', options: ['Balanced', 'Dry', 'Oily', 'Flaky', 'Sensitive'] },
      { key: 'chemical_history', label: 'Chemical history', type: 'multi', options: ['Relaxer', 'Texturizer', 'Keratin', 'Perm', 'Bleach', 'Permanent color', 'None'] },
      { key: 'heat', label: 'Heat styling', type: 'select', options: ['Never', 'Monthly', 'Weekly', 'Daily'] },
      notes,
    ],
  },
  {
    key: 'locs_braids',
    label: 'Locs & braids',
    hint: 'Style, method and maintenance',
    fields: [
      { key: 'style', label: 'Style', type: 'select', options: ['Locs', 'Sisterlocks', 'Microlocs', 'Braids', 'Twists', 'Faux locs'], summary: true },
      { key: 'method', label: 'Maintenance method', type: 'select', options: ['Interlocking', 'Palm roll', 'Crochet', 'Two-strand', 'Not sure'], summary: true },
      { key: 'started', label: 'Started', type: 'date', summary: true },
      { key: 'count', label: 'Number of locs', type: 'number', min: 0, max: 2000 },
      { key: 'interval_weeks', label: 'Maintenance every', type: 'number', unit: 'wks', min: 1, max: 52, summary: true },
      notes,
    ],
  },
  {
    key: 'barbering',
    label: 'Barbering',
    hint: 'Cut, fade and beard',
    fields: [
      { key: 'cut', label: 'Usual cut', type: 'text', maxLength: 120, summary: true },
      { key: 'fade', label: 'Fade', type: 'select', options: ['None', 'Taper', 'Low', 'Mid', 'High', 'Skin'], summary: true },
      { key: 'guards', label: 'Guard sizes', type: 'text', maxLength: 60, summary: true },
      { key: 'beard', label: 'Beard', type: 'select', options: ['None', 'Shaped', 'Full', 'Goatee'] },
      { key: 'razor_bumps', label: 'Prone to razor bumps', type: 'select', options: ['Yes', 'No'], summary: true },
      notes,
    ],
  },
  {
    key: 'skin',
    label: 'Skin',
    hint: 'Type, concerns and actives',
    fields: [
      { key: 'type', label: 'Skin type', type: 'select', options: ['Normal', 'Dry', 'Oily', 'Combination', 'Sensitive'], summary: true },
      { key: 'concerns', label: 'Concerns', type: 'multi', options: ['Acne', 'Hyperpigmentation', 'Redness', 'Dehydration', 'Texture', 'Fine lines'], summary: true },
      { key: 'actives', label: 'Actives you use', type: 'multi', options: ['Retinoid', 'AHA', 'BHA', 'Vitamin C', 'Benzoyl peroxide', 'None'], summary: true },
      { key: 'spf', label: 'Daily SPF', type: 'select', options: ['Yes', 'Sometimes', 'No'] },
      notes,
    ],
  },
  {
    key: 'nails',
    label: 'Nails',
    hint: 'Condition, shape and products',
    fields: [
      { key: 'condition', label: 'Natural nails', type: 'select', options: ['Healthy', 'Thin', 'Brittle', 'Damaged'], summary: true },
      { key: 'shape', label: 'Shape', type: 'select', options: ['Square', 'Squoval', 'Round', 'Oval', 'Almond', 'Coffin', 'Stiletto'], summary: true },
      { key: 'length', label: 'Length', type: 'select', options: ['Short', 'Medium', 'Long', 'Extra long'], summary: true },
      { key: 'system', label: 'Product', type: 'select', options: ['Natural', 'Gel', 'Builder gel', 'Acrylic', 'Dip'], summary: true },
      notes,
    ],
  },
  {
    key: 'lashes_brows',
    label: 'Lashes & brows',
    hint: 'Style, curl and brow services',
    fields: [
      { key: 'lash_style', label: 'Lash style', type: 'select', options: ['None', 'Classic', 'Hybrid', 'Volume', 'Mega volume', 'Lift'], summary: true },
      { key: 'curl', label: 'Curl', type: 'select', options: ['J', 'B', 'C', 'CC', 'D', 'L'], summary: true },
      { key: 'lengths', label: 'Lengths (mm)', type: 'text', maxLength: 40, summary: true },
      { key: 'brows', label: 'Brow services', type: 'multi', options: ['Shaping', 'Tint', 'Lamination', 'Wax', 'Thread', 'Microblading'], summary: true },
      notes,
    ],
  },
  {
    key: 'makeup',
    label: 'Makeup',
    hint: 'Undertone, shades and finish',
    fields: [
      { key: 'undertone', label: 'Undertone', type: 'select', options: ['Cool', 'Warm', 'Neutral', 'Olive'], summary: true },
      { key: 'foundation', label: 'Foundation shade', type: 'text', maxLength: 80, summary: true },
      { key: 'finish', label: 'Finish', type: 'select', options: ['Matte', 'Satin', 'Dewy'], summary: true },
      notes,
    ],
  },
  {
    key: 'color',
    label: 'Color',
    hint: 'Current color and formulas',
    fields: [
      { key: 'current', label: 'Current color', type: 'text', maxLength: 80, summary: true },
      { key: 'formula', label: 'Last formula', type: 'text', maxLength: 300, multiline: true, summary: true },
      { key: 'developer', label: 'Developer', type: 'select', options: ['10 vol', '20 vol', '30 vol', '40 vol'] },
      { key: 'last_colored', label: 'Last colored', type: 'date', summary: true },
      { key: 'processing_min', label: 'Processing time', type: 'number', unit: 'min', min: 0, max: 240 },
      notes,
    ],
  },
];

export const sectionByKey = Object.fromEntries(recordSections.map((s) => [s.key, s])) as Record<RecordSectionKey, SectionDef>;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;
const DATE_HELP = 'Use a date like 10/01/2026, 10/2026 or 2026';

/**
 * Reads a date the way people type it and returns YYYY-MM-DD, YYYY-MM or YYYY, keeping
 * only the precision given. Month comes first (US order) unless that number can only be
 * a day. Returns null when it is not a real date.
 */
export function parseRecordDate(input: string): string | null {
  const s = input.trim().toLowerCase();
  let y: string | undefined, m: string | undefined, d: string | undefined;
  let hit: RegExpMatchArray | null;
  if ((hit = s.match(/^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/))) [, y, m, d] = hit;
  else if ((hit = s.match(/^(\d{1,2})[-/. ](\d{4})$/))) [, m, y] = hit;
  else if ((hit = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/))) {
    [, m, d, y] = hit;
    if (Number(m) > 12) [m, d] = [d, m];
  } else if ((hit = s.match(/^([a-z]+)\.?(?: (\d{1,2})(?:st|nd|rd|th)?)?,? (\d{4})$/))) {
    [, m, d, y] = hit;
    const name = m!;
    const i = name.length >= 3 ? MONTHS.findIndex((x) => name.startsWith(x)) : -1;
    if (i < 0) return null;
    m = String(i + 1);
  } else return null;

  const year = y!.length === 2 ? 2000 + Number(y) : Number(y);
  if (year < 1900 || year > 2100) return null;
  if (m === undefined) return String(year);
  const month = Number(m);
  if (month < 1 || month > 12) return null;
  const ym = `${year}-${String(month).padStart(2, '0')}`;
  if (d === undefined) return ym;
  const day = Number(d);
  if (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${ym}-${String(day).padStart(2, '0')}`;
}

const recordDate = z.string().transform((v, ctx) => {
  const parsed = parseRecordDate(v);
  if (parsed) return parsed;
  ctx.addIssue({ code: 'custom', message: DATE_HELP });
  return z.NEVER;
});

/** "Oct 1, 2026", "Oct 2026" or "2026"; anything unreadable is shown as saved. */
function formatRecordDate(v: string): string {
  const [y, m, d] = (parseRecordDate(v) ?? '').split('-');
  if (!y) return v;
  if (!m) return y;
  const name = MONTHS[Number(m) - 1]!;
  const month = name[0]!.toUpperCase() + name.slice(1);
  return d ? `${month} ${Number(d)}, ${y}` : `${month} ${y}`;
}

function fieldSchema(f: FieldDef) {
  switch (f.type) {
    case 'select':
      return z.enum(f.options as [string, ...string[]], { message: 'Pick one of the options' });
    case 'multi':
      return z.array(z.enum(f.options as [string, ...string[]])).max(f.options.length);
    case 'number':
      return z.number({ message: 'Enter a number' }).min(f.min, `Use a number from ${f.min} to ${f.max}`).max(f.max, `Use a number from ${f.min} to ${f.max}`);
    case 'text':
      return z.string().trim().min(1).max(f.maxLength ?? 500, `Keep it under ${f.maxLength ?? 500} characters`);
    case 'date':
      return recordDate;
  }
}

/** Strict schema for one section's data: known keys only, every field optional. */
export function sectionDataSchema(key: RecordSectionKey) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of sectionByKey[key].fields) shape[f.key] = fieldSchema(f).optional();
  return z.strictObject(shape);
}
export type SectionData = Record<string, string | number | string[] | undefined>;

/** Human-readable value for tiles and lists. */
export function formatFieldValue(f: FieldDef, v: unknown): string | null {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return null;
  if (Array.isArray(v)) return v.join(', ');
  if (f.type === 'date') return formatRecordDate(String(v));
  if (f.type === 'number') return f.unit ? `${v} ${f.unit}` : String(v);
  return String(v);
}

/** A section counts as filled when at least one of its fields has a value (an entry saved empty does not). */
export function sectionIsFilled(data: SectionData | undefined | null): boolean {
  return Object.values(data ?? {}).some((v) => formatFieldValue({ key: '', label: '', type: 'text' }, v) !== null);
}

/** How many sections have at least one value. Drives the record completeness ring. */
export function recordCompleteness(filled: Partial<Record<RecordSectionKey, SectionData>>) {
  const done = recordSections.filter((s) => sectionIsFilled(filled[s.key])).length;
  return { done, total: recordSections.length, percent: Math.round((done / recordSections.length) * 100) };
}

/** Provider visit note (PROV-2). Stored as a record entry of kind 'note'. */
export const visitNoteSchema = z.strictObject({
  service: z.string().trim().min(1, 'Name the service').max(120),
  summary: z.string().trim().min(1, 'Write a short summary').max(1000, 'Keep it under 1000 characters'),
  products: z.array(z.strictObject({ name: z.string().trim().min(1).max(80), detail: z.string().trim().max(120).optional() })).max(10).optional(),
  formula: z.string().trim().max(300).optional(),
  next_visit_weeks: z.number({ message: 'Enter a number of weeks' }).int('Use whole weeks').min(1, 'Use 1 to 52 weeks').max(52, 'Use 1 to 52 weeks').optional(),
});
export type VisitNote = z.infer<typeof visitNoteSchema>;
