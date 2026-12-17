import { describe, expect, it } from 'vitest';
import { HealthResponse, ReadyResponse } from '../src/health';

describe('HealthResponse', () => {
  it('parses a valid payload', () => {
    expect(HealthResponse.parse({ status: 'ok', today: '2027-01-01' })).toEqual({
      status: 'ok',
      today: '2027-01-01',
    });
  });

  it('rejects a payload without today', () => {
    expect(HealthResponse.safeParse({ status: 'ok' }).success).toBe(false);
  });

  it('rejects a non-ISO date', () => {
    expect(HealthResponse.safeParse({ status: 'ok', today: '01/01/2027' }).success).toBe(false);
  });
});

describe('ReadyResponse', () => {
  it('parses a valid payload', () => {
    expect(ReadyResponse.parse({ status: 'ready', migrations: 1 }).migrations).toBe(1);
  });

  it('rejects a negative migration count', () => {
    expect(ReadyResponse.safeParse({ status: 'ready', migrations: -1 }).success).toBe(false);
  });
});
