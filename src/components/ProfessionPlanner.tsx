import { useMemo, useState } from 'react';
import { ListChecks } from 'lucide-react';
import {
  LEATHERWORKING_MAX_SKILL,
  LEATHERWORKING_ROUTE_END,
  NOTABLE_CRAFTS,
  SKINNING_BANDS,
  SKINNING_SKILL_RULE,
  planLeatherworking,
  type ReagentSource,
} from '../../shared/profession-route';
import { formatCopper, gameText, useI18n } from '../i18n';

const SOURCE_ORDER: ReagentSource[] = ['farm', 'vendor', 'market'];

function clampSkill(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(LEATHERWORKING_MAX_SKILL, Math.max(1, Math.round(value)));
}

export function ProfessionPlanner({
  leatherworkingSkill,
  leatherworkingCap,
  characterLevel,
  faction,
  hasSkinning,
}: {
  leatherworkingSkill: number;
  leatherworkingCap?: number | null;
  characterLevel: number;
  faction: string;
  hasSkinning: boolean;
}) {
  const { t } = useI18n();
  const [skill, setSkill] = useState(() =>
    clampSkill(leatherworkingSkill),
  );
  const cap = leatherworkingCap ?? undefined;
  const plan = useMemo(
    () => planLeatherworking(skill, LEATHERWORKING_ROUTE_END, cap),
    [skill, cap],
  );
  const stepsLeft = plan.steps.length;
  const complete = skill >= LEATHERWORKING_MAX_SKILL;
  const beyondRoute = !complete && skill >= LEATHERWORKING_ROUTE_END;

  return (
    <section className="panel padded planner">
      <header className="section-head">
        <h2>
          <ListChecks size={19} aria-hidden="true" /> {t.planner.title}
        </h2>
        <span className={`badge ${complete ? 'is-complete' : ''}`}>
          {complete
            ? t.planner.complete
            : beyondRoute
              ? t.planner.routeEnds(LEATHERWORKING_ROUTE_END)
              : t.planner.stepsLeft(stepsLeft)}
        </span>
      </header>
      <div>
        {stepsLeft > 0 && (
          <p className="muted">{t.planner.intro(LEATHERWORKING_ROUTE_END)}</p>
        )}
        <div className="planner-controls">
          <label className="planner-skill-field">
            <span className="planner-field-label">{t.planner.current}</span>
            <input
              className="planner-skill-input"
              type="number"
              inputMode="numeric"
              min={1}
              max={LEATHERWORKING_MAX_SKILL}
              step={1}
              value={skill}
              onChange={(event) => setSkill(clampSkill(Number(event.target.value)))}
            />
          </label>
        </div>

        <section className="planner-section" aria-label={t.planner.route}>
          <h3 className="planner-subhead">{t.planner.route}</h3>
          {plan.steps.length ? (
            <div className="planner-table-wrap">
              <table
                className="planner-table"
                aria-label={t.planner.title}
              >
                <thead>
                  <tr>
                    <th scope="col">{t.planner.band}</th>
                    <th scope="col">{t.planner.recipe}</th>
                    <th scope="col">{t.planner.crafts}</th>
                    <th scope="col">{t.planner.reagents}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.steps.map((step) => (
                    <tr key={`${step.recipe}-${step.startSkill}`}>
                      <td className="planner-band">
                        {step.startSkill}–{step.endSkill}
                      </td>
                      <td>{step.recipe}</td>
                      <td className="planner-crafts">
                        <strong>{step.expectedCrafts}</strong>
                        <small>
                          {step.minCrafts}–{step.maxCrafts}
                        </small>
                      </td>
                      <td>
                        {step.reagents
                          .map(
                            (reagent) =>
                              `${reagent.quantity} ${reagent.name}`,
                          )
                          .join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">
              {complete
                ? t.planner.done(LEATHERWORKING_MAX_SKILL)
                : t.planner.beyond(
                    LEATHERWORKING_ROUTE_END,
                    LEATHERWORKING_MAX_SKILL,
                  )}
            </p>
          )}
        </section>

        {stepsLeft > 0 && (
          <section
            className="planner-section"
            aria-label={t.planner.materials}
          >
            <h3 className="planner-subhead">{t.planner.materials}</h3>
            <div className="planner-materials">
              {SOURCE_ORDER.map((source) => {
                const items = plan.reagents.filter(
                  (reagent) => reagent.source === source,
                );
                if (!items.length) return null;
                return (
                  <div className="planner-material-group" key={source}>
                    <h4 className="planner-material-heading">
                      {t.planner.sources[source]}
                    </h4>
                    <ul className="planner-material-list">
                      {items.map((reagent) => (
                        <li key={reagent.name}>
                          <span>{reagent.name}</span>
                          <strong>{reagent.quantity.toLocaleString()}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div className="planner-total">
              <div>
                <span>{t.planner.sources.vendor}</span>
                <strong>{formatCopper(plan.vendorCopper)}</strong>
              </div>
              <div>
                <span>{t.planner.market}</span>
                <strong>{formatCopper(plan.marketCopper)}</strong>
              </div>
              <div className="planner-total-sum">
                <span>{t.planner.total}</span>
                <strong>{formatCopper(plan.totalCopper)}</strong>
              </div>
            </div>
          </section>
        )}

        <section className="planner-section" aria-label={t.planner.gates}>
          <h3 className="planner-subhead">{t.planner.gates}</h3>
          {plan.gates.length ? (
            <ul className="planner-gates">
              {plan.gates.map((gate) => {
                const blocked = characterLevel < gate.requiredLevel;
                return (
                  <li
                    className={`planner-gate ${blocked ? 'is-blocked' : ''}`}
                    key={gate.tier}
                  >
                    <div className="planner-gate-head">
                      <strong>{t.professions.rank(gate.cap)}</strong>
                      <span>{t.planner.cap(gate.cap)}</span>
                      {blocked && (
                        <span className="planner-gate-blocked">
                          {t.planner.needsLevel(gate.requiredLevel)}
                        </span>
                      )}
                    </div>
                    <p>
                      {t.planner.gate(
                        gate.requiredSkill,
                        gate.requiredLevel,
                        gate.costCopper
                          ? formatCopper(gate.costCopper)
                          : t.planner.free,
                      )}
                    </p>
                    {gate.trainer && gate.faction === faction && (
                      <p className="planner-gate-where">
                        {gate.trainer}
                        {gate.location ? ` · ${gate.location}` : ''}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">{t.planner.noGates}</p>
          )}
        </section>

        {hasSkinning && <section className="planner-section" aria-label={t.planner.skinning}>
          <h3 className="planner-subhead">{t.planner.skinning}</h3>
          <div className="planner-table-wrap">
            <table
              className="planner-table planner-skinning-table"
              aria-label={t.planner.skinning}
            >
              <thead>
                <tr>
                  <th scope="col">{t.planner.skill}</th>
                  <th scope="col">{t.planner.beasts}</th>
                  <th scope="col">{t.planner.zones}</th>
                </tr>
              </thead>
              <tbody>
                {SKINNING_BANDS.map((band) => (
                  <tr key={band.startSkill}>
                    <td className="planner-band">
                      {band.startSkill}–{band.endSkill}
                    </td>
                    <td>{t.character.level(band.beastLevel)}</td>
                    <td>{band.zones[faction === 'Horde' ? 'Horde' : 'Alliance'].join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="planner-note">
            {t.planner.skinningRule(
              SKINNING_SKILL_RULE.fromSkill,
              SKINNING_SKILL_RULE.divisor,
            )}
          </p>
        </section>}

        <section className="planner-section" aria-label={t.planner.notable}>
          <h3 className="planner-subhead">{t.planner.notable}</h3>
          <ul className="planner-chips">
            {NOTABLE_CRAFTS.filter(
              (craft) => hasSkinning || craft.profession !== 'skinning',
            ).map((craft) => (
              <li className="planner-chip" key={craft.name}>
                <strong>{craft.name}</strong>
                <span>
                  {craft.profession === 'skinning' ? 'Skinning' : 'Leatherworking'}{' '}
                  {craft.skill}
                </span>
                <small>{gameText(t.planner.effects, craft.effect)}</small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}
