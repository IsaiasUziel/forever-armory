import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Search, X } from 'lucide-react';
import { REGIONS } from '../../shared/character-path';
import type { Region, TopSearch } from '../../shared/types';
import { gameText, useI18n } from '../i18n';
import { recentKey, type RecentEntry } from '../lib/storage';
import { useTopSearches } from '../lib/use-top-searches';

export interface LookupTarget {
  region: Region;
  name: string;
  surname: string;
}

export function LookupForm({
  initial,
  searching,
  error,
  suggestions,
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
  suggestions: TopSearch[];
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
  const top = useTopSearches();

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
      {error && suggestions.length > 0 && (
        <div className="recent suggested" role="group" aria-label={t.lookup.suggestions}>
          <span className="recent-label">{t.lookup.suggestions}</span>
          <ul>
            {suggestions.map((entry) => {
              const full = `${entry.name} ${entry.surname}`;
              return (
                <li key={`${entry.region}-${full}`}>
                  <button
                    className="recent-open"
                    onClick={() => onLookup(entry)}
                    disabled={searching}
                  >
                    {full}
                    <small>
                      {t.lookup.regions[entry.region]} · {entry.level}{' '}
                      {gameText(t.game, entry.className)}
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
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
      {top.length > 0 && (
        <section className="top-searches" aria-labelledby="top-searches-title">
          <h2 id="top-searches-title" className="recent-label">
            {t.lookup.top}
          </h2>
          <ol>
            {top.map((entry) => {
              const full = `${entry.name} ${entry.surname}`;
              return (
                <li key={`${entry.region}-${entry.name}-${entry.surname}`}>
                  <button
                    className="top-open"
                    onClick={() => onLookup(entry)}
                    disabled={searching}
                    aria-label={`${t.lookup.open(full)}, ${t.lookup.searchCount(entry.searches)}`}
                  >
                    <span className="top-avatar" aria-hidden="true">
                      {entry.avatar && (
                        <img src={entry.avatar} alt="" width={32} height={32} loading="lazy" />
                      )}
                    </span>
                    <span className="top-name">
                      <span
                        className="class-text"
                        data-class={entry.className.toLowerCase()}
                      >
                        {full}
                      </span>
                      <small>
                        {entry.region.toUpperCase()} · {entry.level}{' '}
                        {gameText(t.game, entry.className)}
                      </small>
                    </span>
                    <span className="top-count" aria-hidden="true">
                      {entry.searches}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </section>
  );
}
