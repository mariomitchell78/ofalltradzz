/**
 * Client list CSV import (GROW-1). Parsed on the device so the file never leaves it;
 * only the rows the provider confirms are sent. Accepts common exports (Square, Google
 * Contacts, spreadsheets): a header row with name / first name + last name, email, phone.
 */
export type ImportRow = { name: string; email?: string; phone?: string };
export type ParsedCsv = { rows: ImportRow[]; skipped: number; error?: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function parseCsvLines(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) out.push(row);
  return out;
}

const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z]/g, '');

export function parseClientCsv(text: string, maxRows = 2000): ParsedCsv {
  const lines = parseCsvLines(text);
  if (lines.length < 2) return { rows: [], skipped: 0, error: 'The file needs a header row and at least one client.' };
  const header = lines[0]!.map(norm);
  const find = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const iName = find('name', 'fullname', 'clientname', 'customername', 'displayname');
  const iFirst = find('firstname', 'givenname', 'first');
  const iLast = find('lastname', 'familyname', 'surname', 'last');
  const iEmail = find('email', 'emailaddress', 'email1value', 'emailaddress1');
  const iPhone = find('phone', 'phonenumber', 'mobile', 'mobilephone', 'cell', 'phone1value');
  if (iName < 0 && iFirst < 0) return { rows: [], skipped: 0, error: 'We could not find a name column. Add a header called "Name" or "First name".' };
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const l of lines.slice(1)) {
    const get = (i: number) => (i >= 0 ? (l[i] ?? '').trim() : '');
    const name = (get(iName) || [get(iFirst), get(iLast)].filter(Boolean).join(' ')).slice(0, 120);
    const email = get(iEmail).toLowerCase();
    const phone = get(iPhone).slice(0, 32);
    if (!name || (email && !EMAIL.test(email))) { skipped++; continue; }
    if (rows.length >= maxRows) { skipped++; continue; }
    rows.push({ name, ...(email ? { email } : {}), ...(phone ? { phone } : {}) });
  }
  return { rows, skipped };
}
