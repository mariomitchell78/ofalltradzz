import { describe, expect, it } from 'vitest';
import { cleanEventProps, daysLeft, pilotGate, referralCodeSchema, surveyAnswersSchema } from './index.js';

describe('growth helpers', () => {
  it('counts trial days left', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    expect(daysLeft('2026-12-13T12:00:00Z', now)).toBe(1);
    expect(daysLeft('2026-12-13T13:00:00Z', now)).toBe(2);
    expect(daysLeft('2026-12-01T00:00:00Z', now)).toBe(0);
    expect(daysLeft(null, now)).toBe(0);
  });

  it('normalizes referral codes', () => {
    expect(referralCodeSchema.parse(' abcd-2345 ')).toBe('ABCD2345');
    expect(referralCodeSchema.safeParse('ABC').success).toBe(false);
    expect(referralCodeSchema.safeParse('ABCD0OI1').success).toBe(false);
  });

  it('checks survey answers', () => {
    expect(surveyAnswersSchema.parse({ useful: 4, would_miss: 'very', would_pay: 'maybe', comment: '  ' })).toEqual({ useful: 4, would_miss: 'very', would_pay: 'maybe' });
    expect(surveyAnswersSchema.safeParse({ useful: 0, would_miss: 'very', would_pay: 'yes' }).success).toBe(false);
    expect(surveyAnswersSchema.safeParse({ useful: 3, would_miss: 'maybe', would_pay: 'yes' }).success).toBe(false);
  });

  it('keeps only safe analytics props', () => {
    expect(cleanEventProps({ screen: '/clients/[id]?x=Alice', role: 'Provider' })).toEqual({ screen: '/clients/[id]', role: 'provider' });
    expect(cleanEventProps({ screen: 'alice@example.com' })).toEqual({});
    expect(cleanEventProps({ source: '5551234567' })).toEqual({});
    expect(cleanEventProps({ email: 'x' } as never)).toEqual({});
  });

  it('checks the pilot gate', () => {
    expect(pilotGate({ live_providers: 10, gate_live_providers: 10, record_rate: 0.5, gate_record_rate: 0.5 }).passed).toBe(true);
    expect(pilotGate({ live_providers: 9, gate_live_providers: 10, record_rate: 0.9, gate_record_rate: 0.5 }).passed).toBe(false);
    expect(pilotGate({ live_providers: 12, gate_live_providers: 10, record_rate: null, gate_record_rate: 0.5 }).records).toBe(false);
  });
});
