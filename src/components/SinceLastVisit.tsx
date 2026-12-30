import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown, X } from 'lucide-react';
import type { EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import type { ReachedGoal } from '../lib/use-reached-goals';
import type { VisitChanges } from '../lib/visits';
import { stopName } from './GearGoals';
import { useItemTooltip } from './ItemTooltip';

const SHORT_LIST = 3;

function VisitItem({
  item,
  note,
  onSelect,
}: {
  item: EquipmentItem;
  note?: string;
  onSelect: (item: EquipmentItem) => void;
}) {
  const { t } = useI18n();
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', onSelect);
  const slot = t.slots[item.slot] ?? item.slotName;
  return (
    <li>
      <button className="visit-item" {...triggerProps}>
        <span className="visit-icon" ref={anchor} aria-hidden="true">
          {item.icon && <img src={item.icon} alt="" width={36} height={36} loading="lazy" />}
        </span>
        <span>
          <span className={`quality-text-${item.quality.toLowerCase()}`}>{item.name}</span>
          <small>{note ? `${slot} · ${note}` : slot}</small>
        </span>
      </button>
      {tooltip}
    </li>
  );
}

function ChangeGroup({ title, entries }: { title: string; entries: ReactNode[] }) {
  const { t } = useI18n();
  if (!entries.length) return null;
  const shown = entries.length > SHORT_LIST + 1 ? SHORT_LIST : entries.length;
  const hidden = entries.slice(shown);
  return (
    <section>
      <h3>{title}</h3>
      <ul>{entries.slice(0, shown)}</ul>
      {hidden.length > 0 && (
        <details>
          <summary>
            {t.visit.more(hidden.length)} <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <ul>{hidden}</ul>
        </details>
      )}
    </section>
  );
}

export function SinceLastVisit({
  changes,
  reached,
  onSelect,
  onDismiss,
}: {
  changes: VisitChanges;
  reached: ReachedGoal[];
  onSelect: (item: EquipmentItem) => void;
  onDismiss: () => void;
}) {
  const { t, lang } = useI18n();
  const { level, gear, quests, skills } = changes;
  return (
    <section className="panel visit" aria-labelledby="visit-title">
      <header>
        <h2 id="visit-title">{t.visit.title}</h2>
        <p className="muted">
          {new Date(changes.since).toLocaleDateString(lang, {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
        <button className="own-remove" onClick={onDismiss} aria-label={t.visit.dismiss}>
          <X size={17} />
        </button>
      </header>
      <div className="visit-groups">
        {level && (
          <section className="visit-levels">
            <h3>{t.visit.level(level.to - level.from)}</h3>
            <p className="visit-level">
              <span>{level.from}</span>
              <ArrowRight size={18} role="img" aria-label={t.visit.to} />
              <strong>{level.to}</strong>
            </p>
          </section>
        )}
        <ChangeGroup
          title={t.visit.reached(reached.length)}
          entries={reached.map(({ id, item, ...stop }) => (
            <VisitItem key={id} item={item} note={stopName(stop, t)} onSelect={onSelect} />
          ))}
        />
        <ChangeGroup
          title={t.visit.gear(gear.length)}
          entries={gear.map(({ item, replaced }) => (
            <VisitItem
              key={item.slot}
              item={item}
              note={replaced ? t.visit.replaces(replaced) : undefined}
              onSelect={onSelect}
            />
          ))}
        />
        <ChangeGroup
          title={t.visit.quests(quests.length)}
          entries={quests.map(({ id, name }) => (
            <li key={id} lang="en">
              {name}
            </li>
          ))}
        />
        <ChangeGroup
          title={t.visit.skills}
          entries={skills.map(({ name, from, to }) => (
            <li key={name} className="visit-skill">
              <span lang="en">{name}</span>
              <span>{from === null ? t.visit.learned(to) : t.visit.raised(from, to)}</span>
            </li>
          ))}
        />
      </div>
    </section>
  );
}
