import { useMemo } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import {
  bestEnchant,
  ENCHANT_GROUPS,
  reviewEnchants,
  type EnchantCatalog,
  type EnchantChoice,
} from '../../shared/enchants';
import { playstyleAt, type Playstyle } from '../../shared/playstyles';
import type { Character, EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { useWayText } from '../lib/use-way-text';
import { ItemIcon, mainStats, useStatText } from './GearStats';
import { LootNote } from './LootNote';

const ICONS = 'https://render.worldofwarcraft.com/classic-us/icons/56';
const ROWS = 3;

const rowKey = ({ enchant: { id, name } }: EnchantChoice) => `${id}-${name}`;

interface PicksProps {
  catalog: EnchantCatalog;
  character: Character;
  style: Playstyle;
  item: EquipmentItem;
  pieceLevel?: number;
}

function useGives({ character, style, item }: PicksProps) {
  const { t } = useI18n();
  const statText = useStatText();
  return ({ enchant: { stats, damage, text } }: EnchantChoice): string[] => {
    if (damage) return [t.upgrades.enchant.damage(damage)];
    const main = mainStats(stats, playstyleAt(style, character.level), item.slot);
    return main.length ? main.map(({ key, value }) => statText(key, value)) : [text];
  };
}

function EnchantRow({
  choice,
  rated = false,
  ...props
}: PicksProps & { choice: EnchantChoice; rated?: boolean }) {
  const { t } = useI18n();
  const { enchant: text, gets } = t.upgrades;
  const { title, facts } = useWayText(
    { quests: props.catalog.quests, dungeons: {} },
    props.character.level,
  );
  const gives = useGives(props);
  const { enchant, known, fromLevel, ways } = choice;
  const byItem = enchant.item !== undefined;
  const source = known
    ? text.known
    : byItem
      ? title(ways[0])
      : enchant.trained
        ? text.trained
        : text.formula(title(ways[0]));
  return (
    <li className="loot-row">
      <details className="loot-piece">
        <summary>
          <span className="loot-peek">
            <ItemIcon src={`${ICONS}/${enchant.icon}.jpg`} />
            <span className="loot-copy">
              <span className="item-name" lang="en">
                {enchant.name}
              </span>
              <small>
                {source}
                {fromLevel && <LootNote>{t.dungeons.fromLevel(fromLevel)}</LootNote>}
              </small>
            </span>
          </span>
          <span className={`loot-gain ${rated ? 'is-better' : 'is-check'}`}>
            {gives(choice).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div className="upgrade-ways enchant-ways">
          {rated && <p lang="en">{enchant.text}</p>}
          <h4>{gets}</h4>
          <ul>
            {!byItem && (
              <li>
                <strong>{known ? text.known : text.ask}</strong>
                {!known && enchant.trained && <small>{text.trained}</small>}
                {!known && enchant.skill && <small>{text.skill(enchant.skill)}</small>}
              </li>
            )}
            {(byItem || !known) &&
              ways.map((way, index) => (
                <li key={index}>
                  <strong>{byItem ? title(way) : text.formula(title(way))}</strong>
                  {byItem && facts(way, false).map((fact) => <small key={fact}>{fact}</small>)}
                  {byItem && way.source.kind === 'crafted' && enchant.skill && (
                    <small>{text.skill(enchant.skill)}</small>
                  )}
                </li>
              ))}
          </ul>
          {enchant.pieceLevel && <p>{text.pieceLevel(enchant.pieceLevel)}</p>}
        </div>
      </details>
    </li>
  );
}

export function EnchantPicks(props: PicksProps) {
  const { catalog, character, style, item, pieceLevel } = props;
  const { t } = useI18n();
  const { enchant: text, groups } = t.upgrades;
  const gives = useGives(props);
  const review = useMemo(
    () => reviewEnchants(catalog, character, style, item, pieceLevel),
    [catalog, character, style, item, pieceLevel],
  );
  const { worn, compared, choices, unrated } = review;
  const best = bestEnchant(review, character.level);
  if (!choices.length && !unrated.length) return null;
  return (
    <details className="disclosure enchant-picks">
      <summary>
        <Sparkles size={16} aria-hidden="true" />
        <span>{!best || !compared ? text.others : worn ? text.better : text.add}</span>
        {best && compared && <strong>{gives(best).join(', ')}</strong>}
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      {worn && (
        <p className="muted">
          {text.worn} <span lang="en">{worn}</span>
          {!compared && <> · {text.notCompared}</>}
        </p>
      )}
      {character.weakSlots?.includes(item.slot) && <p className="muted">{text.replaceFirst}</p>}
      {ENCHANT_GROUPS.map((group) => ({
        group,
        rows: choices.filter((choice) => choice.group === group).slice(0, ROWS),
      }))
        .filter(({ rows }) => rows.length)
        .map(({ group, rows }) => (
          <section className="upgrade-group" key={group}>
            <h3>{groups[group]}</h3>
            <ul className="loot-list">
              {rows.map((choice) => (
                <EnchantRow key={rowKey(choice)} choice={choice} rated {...props} />
              ))}
            </ul>
          </section>
        ))}
      {unrated.length > 0 && (
        <details className="disclosure loot-more">
          <summary>
            {text.unrated(unrated.length)} <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <ul className="loot-list">
            {unrated.map((choice) => (
              <EnchantRow key={rowKey(choice)} choice={choice} {...props} />
            ))}
          </ul>
        </details>
      )}
    </details>
  );
}
