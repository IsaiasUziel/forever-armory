import { z } from 'zod';
import type { ComputedStepId } from '../shared/computed-steps';
import { isGoal, MAX_GOALS } from '../shared/gear-goals';
import { MAX_PLAN_CHOICES, MAX_STEP_TITLE } from '../shared/plan-choices';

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
export const searchRecordSchema = lookupSchema;
export const spellQuerySchema = z.object({
  region: z.enum(['us', 'eu', 'kr', 'tw']),
  class: z.string().trim().min(3).max(30),
  race: z.string().trim().min(2).max(40).optional(),
});
export const talentTreeQuerySchema = z.object({
  region: z.enum(['us', 'eu', 'kr', 'tw']),
  class: z.string().trim().min(3).max(30).regex(/^[A-Za-z ]+$/),
});
/** Up to 80 distinct recipe ids, comma separated, in ascending order so
    equal lists share one CDN entry. */
export const recipeIconQuerySchema = z.object({
  region: z.enum(['us', 'eu', 'kr', 'tw']),
  ids: z
    .string()
    .regex(/^\d{1,7}(,\d{1,7}){0,79}$/)
    .transform((value) => value.split(',').map(Number))
    .refine(
      (ids) =>
        ids.every((id, index) => id > 0 && (index === 0 || id > ids[index - 1])),
      'Use distinct ids in ascending order.',
    ),
});
export const selectedSpellSchema = z.object({
  key: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  rank: z.number().int().min(1).max(20),
  source: z.enum(['player-reported', 'level-suggestion']).default('player-reported'),
});
const chosenTips = z
  .array(z.string().trim().min(1).max(MAX_STEP_TITLE))
  .max(MAX_PLAN_CHOICES)
  .default([]);
export const guideRequestSchema = z.object({
  character: lookupSchema,
  goal: z.enum(['leveling', 'raids', 'dungeons', 'pvp']),
  spellRanks: z.array(selectedSpellSchema).max(60).default([]),
  location: z.string().trim().max(200),
  budgetGold: z.number().finite().min(0).max(1000000).nullable(),
  question: z.string().trim().max(2000),
  playstyle: z.string().trim().max(40).nullable().default(null),
  collectedLoot: z.array(z.number().int().min(1).max(9999999)).max(1000).default([]),
  gearGoals: z.array(z.string().max(30).refine(isGoal)).max(MAX_GOALS).default([]),
  pinnedTips: chosenTips,
  dismissedTips: chosenTips,
  dismissedSteps: chosenTips,
  language: z.enum(['en', 'es']).default('en'),
});
export const guideOutputSchema = z.object({
  summary: z.string().min(1).max(1500),
  actions: z
    .array(
      z.object({
        title: z.string().min(1).max(MAX_STEP_TITLE),
        category: z.enum(['training', 'talents', 'gear', 'route']),
        priority: z.enum(['high', 'medium', 'low']),
        reason: z.string().min(1).max(1500),
        nextStep: z.string().min(1).max(1500),
        trainer: z.string().max(200).nullable(),
        location: z.string().max(300).nullable(),
        evidence: z.enum([
          'blizzard-reference',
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
const { priority, reason } = guideOutputSchema.shape.actions.element.shape;
const stepNoteSchema = z.object({ priority, reason });
export type StepNote = z.infer<typeof stepNoteSchema>;

export const computedGuideAnswerSchema = z.object({
  computedSteps: z.record(z.string(), stepNoteSchema).default({}),
  ...guideOutputSchema.shape,
  actions: z.array(guideOutputSchema.shape.actions.element).max(8),
});
export const computedGuideOutputSchema = (ids: ComputedStepId[]) =>
  computedGuideAnswerSchema.extend({
    computedSteps: z.object(
      Object.fromEntries(ids.map((id) => [id, stepNoteSchema] as const)),
    ),
  });
