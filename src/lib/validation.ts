/**
 * Input validation for every request body. Strict objects reject unknown keys, so a typo
 * such as `{ "captian": ... }` becomes a clear 400 instead of a silent no-op.
 */
import { z } from 'zod';
import { FOLLOWABLE_FIELDS } from './fields';

export const registerSchema = z.strictObject({
  username: z
    .string({ error: 'Username is required' })
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be at most 20 characters')
    .regex(/^[a-z0-9_]+$/, 'Use only letters, numbers and underscores'),
  password: z
    .string({ error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters')
    .max(72, 'Password must be at most 72 characters'),
});

/** Login only checks presence; the rules above are not revealed to someone guessing. */
export const loginSchema = z.strictObject({
  username: z.string({ error: 'Username is required' }).trim().toLowerCase().min(1, 'Username is required'),
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required'),
});

export const subscriptionSchema = z.strictObject({
  /** Omit or send [] to follow every field. */
  fields: z
    .array(z.enum(FOLLOWABLE_FIELDS, { error: `Fields must be any of: ${FOLLOWABLE_FIELDS.join(', ')}` }))
    .default([])
    .transform((fields) => [...new Set(fields)]),
});

const text = (label: string) =>
  z
    .string({ error: `${label} must be text` })
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(60, `${label} must be at most 60 characters`);

const count = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number`)
    .min(0, `${label} cannot be negative`)
    .max(1000, `${label} is too large`);

/** Admin team update. `short` is deliberately not editable: it is the team's stable code. */
export const teamUpdateSchema = z
  .strictObject({
    name: text('Name'),
    captain: text('Captain'),
    headCoach: text('Head coach'),
    homeGround: text('Home ground'),
    titles: count('Titles'),
    wins: count('Wins'),
    losses: count('Losses'),
    points: count('Points'),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { error: 'Provide at least one field to update' });

export type TeamUpdate = z.infer<typeof teamUpdateSchema>;
