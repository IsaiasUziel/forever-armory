import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Search, X } from 'lucide-react';
import { REGIONS } from '../../shared/character-path';
import type { Region } from '../../shared/types';
import { gameText, useI18n } from '../i18n';
import { recentKey, type RecentEntry } from '../lib/storage';

export interface LookupTarget {
  region: Region;
  name: string;
  surname: string;
}

export function LookupForm({
  initial,
  searching,
  error,
  recent,
  configured,
  autoFocus = false,
  onLookup,
  onRemove,
  onClear,
}: {
  initial: LookupTarget | null;
  searching: boolean;
  error: string;
  recent: RecentEntry[];
  configured: boolean;
  autoFocus?: boolean;
  onLookup: (target: LookupTarget) => void;
  onRemove: (entry: RecentEntry) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  const [region, setRegion] = useState<Region>(initial?.region ?? 'us');
  const [name, setName] = useState(initial?.name ?? '');
  const [surname, setSurname] = useState(initial?.surname ?? '');

  // A recent character or a shared link fills the form too.
  useEffect(() => {
    if (!initial) return;
    setRegion(initial.region);
    setName(initial.name);
    setSurname(initial.surname);
  }, [initial]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onLookup({ region, name: name.trim(), surname: surname.trim() });
  }

  return (
    <section className="lookup panel" aria-label={t.lookup.label}>
      <form className="lookup-form" onSubmit={submit}>
        <label>
          {t.lookup.region}
          <select
            value={region}
            onChange={(event) => setRegion(event.target.value as Region)}
          >
            {REGIONS.map((value) => (
              <option key={value} value={value}>
                {t.lookup.regions[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.lookup.name}
          <input
            required
            autoFocus={autoFocus}
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
          />
        </label>
        <label>
          {t.lookup.surname}
          <input
            required
            maxLength={40}
            value={surname}
            onChange={(event) => setSurname(event.target.value)}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
          />
        </label>
        <button className="button primary" disabled={searching}>
          {searching ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Search size={17} />
          )}
          {searching ? t.lookup.searching : t.lookup.submit}
        </button>
      </form>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {!configured && <p className="notice">{t.lookup.notConfigured}</p>}
      {recent.length > 0 && (
        <div className="recent">
          <span className="recent-label">{t.lookup.recent}</span>
          <ul>
            {recent.map((entry) => {
              const full = `${entry.name} ${entry.surname}`;
              return (
                <li key={recentKey(entry)}>
                  <button
                    className="recent-open"
                    onClick={() => onLookup(entry)}
                    disabled={searching}
                    aria-label={t.lookup.open(full)}
                  >
                    {full}
                    <small>
                      {entry.region.toUpperCase()} · {entry.level}{' '}
                      {gameText(t.game, entry.characterClass)}
                    </small>
                  </button>
                  <button
                    className="recent-remove"
                    onClick={() => onRemove(entry)}
                    aria-label={t.lookup.remove(full)}
                  >
                    <X size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button className="text-button" onClick={onClear}>
            {t.lookup.clear}
          </button>
        </div>
      )}
    </section>
  );
}
