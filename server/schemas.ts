import { z } from 'zod';

const name = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[\p{L}\p{M}'’]+$/u, 'Use letters and apostrophes only.');
export const lookupSchema = z.object({
  region: z.enum(['us', 'eu', 'kr', 'tw']),
  name,
  surname: name,
});
export const spellQuerySchema = z.object({
  region: z.enum(['us', 'eu', 'kr', 'tw']),
  class: z.string().trim().min(3).max(30),
  race: z.string().trim().min(2).max(40).optional(),
});
export const talentTreeQuerySchema = z.object({
  region: z.enum(['us', 'eu', 'kr', 'tw']),
  class: z.string().trim().min(3).max(30).regex(/^[A-Za-z ]+$/),
});
export const selectedSpellSchema = z.object({
  key: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  rank: z.number().int().min(1).max(20),
  source: z.enum(['player-reported', 'level-suggestion']).default('player-reported'),
});
export const guideRequestSchema = z.object({
  character: lookupSchema,
  goal: z.enum(['leveling', 'dungeons', 'pvp']),
  spellRanks: z.array(selectedSpellSchema).max(60).default([]),
  location: z.string().trim().max(200),
  budgetGold: z.number().finite().min(0).max(1000000).nullable(),
  question: z.string().trim().max(2000),
  language: z.enum(['en', 'es']).default('en'),
});
export const guideOutputSchema = z.object({
  summary: z.string().min(1).max(1500),
  actions: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        category: z.enum(['training', 'talents', 'gear', 'route']),
        priority: z.enum(['high', 'medium', 'low']),
        reason: z.string().min(1).max(1500),
        nextStep: z.string().min(1).max(1500),
        trainer: z.string().max(200).nullable(),
        location: z.string().max(300).nullable(),
        evidence: z.enum([
          'classic-reference',
          'character-data',
          'needs-verification',
        ]),
        sourceIds: z.array(z.string().max(50)).max(5),
      }),
    )
    .min(1)
    .max(8),
  missingInformation: z.array(z.string().max(300)).max(12),
});
