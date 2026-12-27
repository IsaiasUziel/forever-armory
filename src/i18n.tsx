import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { policyReasonEs } from '../shared/training-policies.es';
import type { Language } from '../shared/types';
import { ApiError } from './lib/api';
import { readLanguage, writeLanguage } from './lib/storage';
import { en, type Messages } from './locales/en';
import { es } from './locales/es';

export const locales: Record<Language, Messages> = { en, es };

interface I18n {
  lang: Language;
  t: Messages;
  setLang: (language: Language) => void;
}

const I18nContext = createContext<I18n>({
  lang: 'en',
  t: en,
  setLang: () => undefined,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>(readLanguage);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <I18nContext.Provider
      value={{
        lang,
        t: locales[lang],
        setLang: (next) => {
          writeLanguage(next);
          setLang(next);
        },
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export const useI18n = () => useContext(I18nContext);

/** Text the server or the game sends in English; unknown text stays as is. */
export const gameText = (table: Record<string, string>, value: string) =>
  table[value] ?? value;

/** "Level 32 Dwarf Paladin", agreeing with the character's own gender. */
export function identityText(
  t: Messages,
  character: { level: number; race: string; class: string; gender?: string },
): string {
  const table =
    character.gender === 'FEMALE' ? { ...t.game, ...t.gameFemale } : t.game;
  return `${t.character.level(character.level)} · ${gameText(table, character.race)} · ${gameText(table, character.class)}`;
}

export const policyReason = (lang: Language, reason: string) =>
  lang === 'es' ? policyReasonEs(reason) : reason;

export function errorText(t: Messages, error: unknown): string {
  if (!(error instanceof ApiError)) return t.errors.UNKNOWN;
  if (error.code === 'RATE_LIMITED')
    return t.limits[error.limit ?? ''] ?? t.errors.RATE_LIMITED;
  return t.errors[error.code] ?? (error.message || t.errors.UNKNOWN);
}

export function formatWait(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  if (total >= 3600)
    return `${Math.floor(total / 3600)} h ${Math.ceil((total % 3600) / 60)} min`;
  return total >= 60
    ? `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} min`
    : `${total} s`;
}

export function formatCopper(copper: number): string {
  const parts = [
    [Math.floor(copper / 10000), 'g'],
    [Math.floor((copper % 10000) / 100), 's'],
    [copper % 100, 'c'],
  ] as const;
  return (
    parts
      .filter(([value]) => value > 0)
      .map(([value, unit]) => `${value}${unit}`)
      .join(' ') || '0c'
  );
}
