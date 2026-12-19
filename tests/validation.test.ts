import { describe, expect, it } from 'vitest';
import { registerSchema, subscriptionSchema, teamUpdateSchema } from '@/lib/validation';
import { tokenFromHeaders } from '@/lib/auth';

describe('registerSchema', () => {
  it('normalises the username', () => {
    expect(registerSchema.parse({ username: '  Rahul_1 ', password: 'secret1' }).username).toBe('rahul_1');
  });
  it('rejects short passwords, bad usernames and unknown keys', () => {
    expect(registerSchema.safeParse({ username: 'rahul', password: '123' }).success).toBe(false);
    expect(registerSchema.safeParse({ username: 'ra hul', password: 'secret1' }).success).toBe(false);
    expect(registerSchema.safeParse({ username: 'rahul', password: 'secret1', role: 'admin' }).success).toBe(false);
  });
});

describe('subscriptionSchema', () => {
  it('defaults to Everything and removes duplicates', () => {
    expect(subscriptionSchema.parse({}).fields).toEqual([]);
    expect(subscriptionSchema.parse({ fields: ['captain', 'captain'] }).fields).toEqual(['captain']);
  });
  it('rejects fields that cannot be followed', () => {
    expect(subscriptionSchema.safeParse({ fields: ['password'] }).success).toBe(false);
  });
});

describe('teamUpdateSchema', () => {
  it('accepts a partial update', () => {
    expect(teamUpdateSchema.parse({ wins: 10, losses: 5, points: 20 })).toEqual({ wins: 10, losses: 5, points: 20 });
  });
  it('rejects an empty update, unknown or protected fields, and bad values', () => {
    expect(teamUpdateSchema.safeParse({}).success).toBe(false);
    expect(teamUpdateSchema.safeParse({ captian: 'X' }).success).toBe(false);
    expect(teamUpdateSchema.safeParse({ short: 'XX' }).success).toBe(false);
    expect(teamUpdateSchema.safeParse({ wins: -1 }).success).toBe(false);
    expect(teamUpdateSchema.safeParse({ wins: 1.5 }).success).toBe(false);
    expect(teamUpdateSchema.safeParse({ wins: '10' }).success).toBe(false);
    expect(teamUpdateSchema.safeParse({ captain: '' }).success).toBe(false);
  });
});

describe('tokenFromHeaders', () => {
  it('prefers a Bearer header, falls back to the cookie', () => {
    expect(tokenFromHeaders('ipl_token=abc', 'Bearer xyz')).toBe('xyz');
    expect(tokenFromHeaders('theme=dark; ipl_token=abc', null)).toBe('abc');
    expect(tokenFromHeaders('theme=dark', null)).toBeNull();
  });
});
