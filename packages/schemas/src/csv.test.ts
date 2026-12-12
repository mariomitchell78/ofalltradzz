import { describe, expect, it } from 'vitest';
import { parseClientCsv } from './index.js';

describe('client CSV import', () => {
  it('reads name, email and phone with quotes, BOM and CRLF', () => {
    const r = parseClientCsv('﻿Name,Email,Phone\r\n"Mitchell, Mario",MARIO@Example.com,555-0100\r\nKrit,,\r\n');
    expect(r.rows).toEqual([{ name: 'Mitchell, Mario', email: 'mario@example.com', phone: '555-0100' }, { name: 'Krit' }]);
    expect(r.skipped).toBe(0);
  });
  it('joins first and last name and skips bad rows', () => {
    const r = parseClientCsv('First Name;Last Name;Email Address\nNami;Lee;nami@x.io\n;;\nBad;Email;not-an-email\n');
    expect(r.rows).toEqual([{ name: 'Nami Lee', email: 'nami@x.io' }]);
    expect(r.skipped).toBe(1);
  });
  it('explains a missing name column and caps rows', () => {
    expect(parseClientCsv('Email\na@b.co').error).toMatch(/name column/);
    expect(parseClientCsv('Name\n' + Array.from({ length: 5 }, (_, i) => `n${i}`).join('\n'), 3).rows).toHaveLength(3);
  });
});
