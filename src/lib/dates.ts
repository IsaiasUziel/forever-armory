import type { Language } from '../../shared/types';

export const dataDate = (lang: Language, iso: string) =>
  new Date(iso).toLocaleDateString(lang, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
