import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';

export type TooltipSide = 'left' | 'right' | 'top';

const GAP = 10;
const MARGIN = 12;

function Coins({ copper }: { copper: number }) {
  const gold = Math.floor(copper / 10000);
  const silver = Math.floor((copper % 10000) / 100);
  const rest = copper % 100;
  return (
    <span className="coins">
      {gold > 0 && <span className="coin is-gold">{gold}</span>}
      {(gold > 0 || silver > 0) && <span className="coin is-silver">{silver}</span>}
      <span className="coin is-copper">{rest}</span>
    </span>
  );
}

function Pair({ left, right }: { left?: string; right?: string }) {
  if (!left && !right) return null;
  return (
    <p className="tip-pair">
      <span>{left}</span>
      {right && <span>{right}</span>}
    </p>
  );
}

/** The item as the game's own tooltip lists it. */
export function ItemTooltipBody({
  item,
  heading = true,
}: {
  item: EquipmentItem;
  heading?: boolean;
}) {
  const { t } = useI18n();
  const details = item.details;
  const quality = item.quality.toLowerCase();
  const enchantments = item.enchantments ?? [];
  if (!details)
    return (
      <div className="item-tip-body">
        {heading && <strong className={`tip-name quality-text-${quality}`}>{item.name}</strong>}
        {item.stats.length ? (
          item.stats.map((stat) => <p key={stat}>{stat}</p>)
        ) : (
          <p className="tip-dim">{t.character.noItemStats}</p>
        )}
        {enchantments.map((line) => (
          <p className="tip-green" key={line}>
            {line}
          </p>
        ))}
      </div>
    );
  const base = details.lines.filter((line) => !line.bonus);
  const bonus = details.lines.filter((line) => line.bonus);
  return (
    <div className="item-tip-body">
      {heading && <strong className={`tip-name quality-text-${quality}`}>{item.name}</strong>}
      {item.itemLevel !== null && (
        <p className="tip-gold">
          {t.character.itemLevel} {item.itemLevel}
        </p>
      )}
      {details.binding && <p>{details.binding}</p>}
      {details.unique && <p>{details.unique}</p>}
      <Pair left={details.slotType} right={details.subclass} />
      <Pair left={details.damage} right={details.speed} />
      {details.dps && <p>{details.dps}</p>}
      {details.armor && <p>{details.armor}</p>}
      {base.map((line, index) => (
        <p key={`${line.text}-${index}`}>{line.text}</p>
      ))}
      {bonus.map((line, index) => (
        <p className="tip-green" key={`${line.text}-${index}`}>
          {line.text}
        </p>
      ))}
      {enchantments.map((line) => (
        <p className="tip-green" key={line}>
          {line}
        </p>
      ))}
      {details.durability && <p>{details.durability}</p>}
      {details.requirements.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {details.spells.map((line) => (
        <p className="tip-green" key={line}>
          {line}
        </p>
      ))}
      {details.set && (
        <div className="tip-set">
          <p className="tip-gold">
            {details.set.name} ({details.set.equipped}/{details.set.items.length})
          </p>
          <ul>
            {details.set.items.map((piece) => (
              <li key={piece.name} className={piece.equipped ? 'is-equipped' : undefined}>
                {piece.name}
              </li>
            ))}
          </ul>
          {details.set.effects.map((effect) => (
            <p key={effect.text} className={effect.active ? 'tip-green' : 'tip-dim'}>
              {effect.text}
            </p>
          ))}
        </div>
      )}
      {details.description && <p className="tip-flavor">“{details.description}”</p>}
      {details.sellPrice !== undefined && (
        <p className="tip-price">
          {t.character.sellPrice} <Coins copper={details.sellPrice} />
        </p>
      )}
      {details.addedWeaponPower && <p className="tip-dim">{t.character.addedWeaponPower}</p>}
      {item.modelMissing && <p className="tip-dim">{t.character.modelMissing}</p>}
    </div>
  );
}

/** A floating tooltip beside `anchor`, for pointers that can hover. */
export function FloatingTooltip({
  anchor,
  side,
  id,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  side: TooltipSide;
  id: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    if (!anchor.current || !box.current) return;
    const target = anchor.current.getBoundingClientRect();
    const { width, height } = box.current.getBoundingClientRect();
    const fitsRight = target.right + GAP + width <= window.innerWidth - MARGIN;
    const fitsLeft = target.left - GAP - width >= MARGIN;
    let left: number;
    let top: number;
    if (side === 'top') {
      left = target.left + target.width / 2 - width / 2;
      top = target.top - GAP - height;
      if (top < MARGIN) top = target.bottom + GAP;
    } else {
      const right = side === 'right' ? fitsRight || !fitsLeft : !fitsLeft && fitsRight;
      left = right ? target.right + GAP : target.left - GAP - width;
      top = target.top;
    }
    setPosition({
      left: Math.max(MARGIN, Math.min(left, window.innerWidth - width - MARGIN)),
      top: Math.max(MARGIN, Math.min(top, window.innerHeight - height - MARGIN)),
    });
  }, [anchor, side, children]);
  return createPortal(
    <div
      ref={box}
      id={id}
      role="tooltip"
      className="item-tip"
      style={position ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {children}
    </div>,
    document.body,
  );
}

const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function useItemTooltip(
  item: EquipmentItem | undefined,
  side: TooltipSide,
  onOpen: (item: EquipmentItem) => void,
) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const show = () => {
    if (item && canHover()) setHovered(true);
  };
  const hide = () => setHovered(false);
  useEffect(() => {
    if (!hovered) return;
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setHovered(false);
    const scrolled = () => setHovered(false);
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('keydown', escape);
    };
  }, [hovered]);
  return {
    anchor,
    triggerProps: {
      onClick: (event: MouseEvent) => {
        if (item && (event.detail === 0 || !canHover())) onOpen(item);
      },
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus: show,
      onBlur: hide,
      'aria-describedby': hovered ? id : undefined,
    },
    tooltip: hovered && item && (
      <FloatingTooltip anchor={anchor} side={side} id={id}>
        <ItemTooltipBody item={item} />
      </FloatingTooltip>
    ),
  };
}
