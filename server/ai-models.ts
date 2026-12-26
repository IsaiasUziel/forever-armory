import type { OpenRouterTextModelOptions } from '@tanstack/ai-openrouter';

type FallbackModels = OpenRouterTextModelOptions['models'];

export const FREE_MODELS = [
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-super-vl:free',
] as const;

export const DEFAULT_MODEL: string = FREE_MODELS[0];

export const isFreeModel = (model: string) => model.endsWith(':free');

export function modelOptionsFor(model: string) {
  const shared = { temperature: 0.2, maxCompletionTokens: 3500 };
  if (!isFreeModel(model)) return shared;
  return {
    ...shared,
    models: [model, ...FREE_MODELS.filter((other) => other !== model)].slice(0, 3) as FallbackModels,
    reasoning: { effort: 'none' as const },
  };
}

const RETRY_WAITS_MS = [3000, 6000];

const SATURATED = /provider returned error|rate.?limit|overloaded/i;

export const modelsAreSaturated = (error: unknown) =>
  error instanceof Error && SATURATED.test(error.message);

export async function whenModelsAreFree<T>(
  call: () => Promise<T>,
  signal: AbortSignal,
  isFinal: (error: unknown) => boolean,
  waits = RETRY_WAITS_MS,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (!modelsAreSaturated(error) || isFinal(error) || attempt >= waits.length || signal.aborted)
        throw error;
      await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
    }
  }
}
