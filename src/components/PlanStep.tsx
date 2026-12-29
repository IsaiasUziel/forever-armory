import { ArrowRight, ChevronDown, ExternalLink, MapPin, Pin, ScrollText, X } from 'lucide-react';
import { characterPath } from '../../shared/character-path';
import type {
  Character,
  EquipmentItem,
  Guide,
  GuideAction,
  Language,
  PlanEntry,
  PlanLink,
  SpellCatalogResponse,
} from '../../shared/types';
import { locales, useI18n } from '../i18n';
import { stepLine } from '../lib/step-line';
import { useItemTooltip } from './ItemTooltip';
import { Link } from './Link';
import { SpellDetailsButton } from './SpellDetailsButton';

const PREVIEW_ICONS = 5;

const hideBroken = (event: { currentTarget: HTMLImageElement }) => {
  event.currentTarget.style.display = 'none';
};

function ItemEntry({
  entry,
  item,
  onOpen,
}: {
  entry: PlanEntry;
  item: EquipmentItem;
  onOpen: (item: EquipmentItem) => void;
}) {
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', onOpen);
  return (
    <li className={`plan-entry has-item quality-${item.quality.toLowerCase()}`}>
      <span className="item-icon" ref={anchor}>
        {entry.icon && <img src={entry.icon} alt="" loading="lazy" onError={hideBroken} />}
      </span>
      <span className="plan-entry-copy">
        {entry.label && <small>{entry.label}</small>}
        <button className="item-name loot-name" lang="en" {...triggerProps}>
          {entry.name}
        </button>
        {entry.detail && <small>{entry.detail}</small>}
      </span>
      {tooltip}
    </li>
  );
}

function Entry({
  entry,
  catalog,
  onOpen,
}: {
  entry: PlanEntry;
  catalog: SpellCatalogResponse | null;
  onOpen: (item: EquipmentItem) => void;
}) {
  if (entry.item) return <ItemEntry entry={entry} item={entry.item} onOpen={onOpen} />;
  const spell = catalog?.spells.find(({ key }) => key === entry.spell?.key);
  const rank = spell?.ranks.find((candidate) => candidate.rank === entry.spell?.rank);
  return (
    <li className={`plan-entry ${entry.emptySlot ? 'empty-slot' : ''}`}>
      {spell && rank ? (
        <SpellDetailsButton spell={spell} rank={rank} build={catalog?.build} icon />
      ) : entry.icon ? (
        <span className="item-icon">
          <img src={entry.icon} alt="" loading="lazy" onError={hideBroken} />
        </span>
      ) : (
        <ScrollText className="plan-entry-mark" size={17} aria-hidden="true" />
      )}
      <span className="plan-entry-copy">
        {entry.label && <small>{entry.label}</small>}
        <span lang={entry.emptySlot ? undefined : 'en'}>{entry.name}</span>
        {entry.detail && <small>{entry.detail}</small>}
      </span>
    </li>
  );
}

function StepLink({ link, character }: { link: PlanLink; character: Character }) {
  const { t, lang } = useI18n();
  const hash = link.dungeon ? `#${link.dungeon.id}` : '';
  return (
    <Link
      className="button quiet"
      lang={lang}
      href={`${characterPath(character, link.tab)}${hash}`}
    >
      {link.dungeon ? t.guide.openLoot(link.dungeon.name) : t.guide.openTab[link.tab]}
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
}

const previewIcons = ({ groups = [] }: GuideAction) => [
  ...new Set(groups.flatMap(({ entries }) => entries.flatMap(({ icon }) => icon ?? []))),
];

export function PlanStep({
  action,
  language,
  character,
  catalog,
  sources,
  current,
  checked,
  pinned,
  onToggle,
  onPin,
  onDismiss,
  onOpenItem,
}: {
  action: GuideAction;
  language: Language;
  character: Character;
  catalog: SpellCatalogResponse | null;
  sources: Guide['sources'];
  current: boolean;
  checked: boolean;
  pinned: boolean;
  onToggle: () => void;
  onPin: () => void;
  onDismiss: () => void;
  onOpenItem: (item: EquipmentItem) => void;
}) {
  const { t, lang } = useI18n();
  const priority = current ? 'high' : action.priority === 'low' ? 'low' : 'medium';
  const icons = previewIcons(action);
  const place = [action.trainer, action.location]
    .filter((name) => name && !action.title.includes(name))
    .join(' · ');
  const cited = sources.filter(
    ({ id }) => id !== 'forever-api' && action.sourceIds.includes(id),
  );
  const priorityLabel = (
    <span lang={lang} className={`priority priority-${priority}`}>
      {t.guide.priority[priority]}
    </span>
  );
  return (
    <li className={`action ${checked ? 'is-done' : ''}`} lang={action.keptFrom?.language}>
      <label className="action-check">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-label={t.guide.markDone(action.title)}
        />
      </label>
      <details className="step">
        <summary>
          <h3>{action.title}</h3>
          <span className="step-meta">
            {current && priorityLabel}
            {pinned && (
              <span lang={lang} className="step-pinned">
                <Pin size={13} aria-hidden="true" /> {t.guide.pinned}
              </span>
            )}
            {icons.length > 0 && (
              <span className="step-preview" aria-hidden="true">
                {icons.slice(0, PREVIEW_ICONS).map((icon) => (
                  <img key={icon} src={icon} alt="" loading="lazy" onError={hideBroken} />
                ))}
              </span>
            )}
            <span className="step-line">{stepLine(action, locales[language].guide.andMore)}</span>
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div className="step-body">
          {action.groups?.length ? (
            action.groups.map(({ title, entries }) => (
              <section className="plan-group" key={title}>
                <h4>{title}</h4>
                <ul className={entries.every(({ spell }) => spell) ? 'is-compact' : undefined}>
                  {entries.map((entry, index) => (
                    <Entry
                      key={index}
                      entry={entry}
                      catalog={catalog}
                      onOpen={onOpenItem}
                    />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="next-step">{action.nextStep}</p>
          )}
          {action.note && <p className="step-note">{action.note}</p>}
          {place && (
            <p className="action-place">
              <MapPin size={15} aria-hidden="true" />
              {place}
            </p>
          )}
          <p className="action-reason">
            <strong lang={lang}>{t.guide.why}</strong> {action.reason}
          </p>
          {action.links && (
            <div className="step-links">
              {action.links.map((link) => (
                <StepLink
                  key={`${link.tab}-${link.dungeon?.id}`}
                  link={link}
                  character={character}
                />
              ))}
            </div>
          )}
          <p className="action-evidence" lang={lang}>
            {!current && priorityLabel}
            <span>{t.guide.evidence[action.evidence] ?? t.guide.evidence['needs-verification']}</span>
            {action.computed && <span>{t.guide.computed}</span>}
            {action.keptFrom && <span>{t.guide.keptFrom(action.keptFrom.level)}</span>}
            {cited.map(({ id, title, url }) => (
              <a className="text-link" href={url} target="_blank" rel="noreferrer" key={id}>
                {title} <ExternalLink size={13} />
              </a>
            ))}
          </p>
          <div className="step-choices" lang={lang}>
            <button
              className="text-button"
              aria-label={`${pinned ? t.guide.unpin : t.guide.pin}: ${action.title}`}
              onClick={onPin}
            >
              <Pin size={15} fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />
              {pinned ? t.guide.unpin : t.guide.pin}
            </button>
            <button
              className="text-button"
              aria-label={`${t.guide.dismiss}: ${action.title}`}
              onClick={onDismiss}
            >
              <X size={15} aria-hidden="true" /> {t.guide.dismiss}
            </button>
            {pinned && <small>{t.guide.pinnedNote}</small>}
          </div>
        </div>
      </details>
    </li>
  );
}
