import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles } from 'lucide-react';
import type { CatalogSpell, CatalogSpellRank } from '../../shared/types';

export function SpellRankDescription({ spell, rank, build }: { spell: CatalogSpell; rank: CatalogSpellRank; build?: string }) {
  return (
    <>
      <div className="spell-tooltip-header">
        {spell.icon ? (
          <img className="spell-tooltip-icon" src={spell.icon} alt="" width={36} height={36} />
        ) : (
          <span className="spell-tooltip-icon" aria-hidden="true"><Sparkles size={20} /></span>
        )}
        <div>
          <strong>{spell.name} · Rank {rank.rank}</strong>
          <span className="spell-tooltip-level">Requires level {rank.level}</span>
        </div>
      </div>
      <p>{rank.description || 'No description is available for this rank. Check your spellbook or trainer.'}</p>
      <dl>
        {([
          ['Cost', rank.cost], ['Range', rank.range],
          ['Cast', rank.castTime], ['Cooldown', rank.cooldown],
        ] as const).map(([label, value]) => value ? (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ) : null)}
      </dl>
      <small>WCLBox · Forever {build ?? 'unknown build'}. Reference values; gear, talents and character level can change the result. Mana cost is not the gold cost to train.</small>
    </>
  );
}

export function SpellDetailsButton({
  spell, rank, build, icon = false, locked = false, selected = false, assumed = false, onSelect,
}: {
  spell: CatalogSpell;
  rank: CatalogSpellRank;
  build?: string;
  icon?: boolean;
  locked?: boolean;
  selected?: boolean;
  assumed?: boolean;
  onSelect?: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });

  function keepOpen() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(true);
  }
  function closeSoon() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  }
  useEffect(() => {
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);
  useLayoutEffect(() => {
    if (!open || !trigger.current || !tooltip.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const box = tooltip.current.getBoundingClientRect();
    const preferredTop = anchor.bottom + 8 + box.height <= window.innerHeight - 12
      ? anchor.bottom + 8 : anchor.top - box.height - 8;
    setPosition({
      left: Math.max(12, Math.min(anchor.left, window.innerWidth - box.width - 12)),
      top: Math.max(12, Math.min(preferredTop, window.innerHeight - box.height - 12)),
    });
  }, [open, rank]);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent | Event) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event.target instanceof Node && tooltip.current?.contains(event.target)) return;
      setOpen(false);
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node &&
          !trigger.current?.contains(event.target) && !tooltip.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={icon ? 'spell-icon' : `spell-rank ${selected ? (assumed ? 'assumed' : 'selected') : ''}`}
        aria-label={`${spell.name}, rank ${rank.rank}${icon ? ', spell details' : selected ? (assumed ? ', assumed' : ', player-reported') : ''}`}
        aria-describedby={open ? id : undefined}
        aria-pressed={icon ? undefined : selected}
        aria-disabled={icon ? undefined : locked}
        onMouseEnter={keepOpen}
        onMouseLeave={closeSoon}
        onFocus={keepOpen}
        onBlur={closeSoon}
        onClick={() => {
          keepOpen();
          if (!icon && !locked) onSelect?.();
        }}
      >
        {icon ? (spell.icon ? <img src={spell.icon} alt="" loading="lazy" /> : <Sparkles size={12} />) : rank.rank}
      </button>
      {open && createPortal(
        <div
          ref={tooltip}
          role="tooltip"
          id={id}
          className="spell-tooltip"
          style={position}
          onMouseEnter={keepOpen}
          onMouseLeave={closeSoon}
        >
          <SpellRankDescription spell={spell} rank={rank} build={build} />
          {locked && <p className="spell-tooltip-locked">Above your current level. You can inspect this rank, but cannot select it.</p>}
        </div>,
        document.body,
      )}
    </>
  );
}
