import { useMemo, useState } from 'react';
import { ChevronDown, ListChecks } from 'lucide-react';
import {
  LEATHERWORKING_MAX_SKILL,
  NOTABLE_CRAFTS,
  SKINNING_BANDS,
  SKINNING_SKILL_RULE,
  planLeatherworking,
  type ReagentSource,
} from '../../shared/profession-route';

const SOURCE_LABELS: Record<ReagentSource, string> = {
  farm: 'Farm',
  vendor: 'Vendor',
  market: 'Market',
};

const SOURCE_ORDER: ReagentSource[] = ['farm', 'vendor', 'market'];

function clampSkill(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(LEATHERWORKING_MAX_SKILL, Math.max(1, Math.round(value)));
}

function formatCopper(copper: number): string {
  const gold = Math.floor(copper / 10000);
  const silver = Math.floor((copper % 10000) / 100);
  const bronze = copper % 100;
  return `${gold}g ${silver}s ${bronze}c`;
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
  const [skill, setSkill] = useState(() =>
    clampSkill(leatherworkingSkill),
  );
  const cap = leatherworkingCap ?? undefined;
  const plan = useMemo(
    () => planLeatherworking(skill, LEATHERWORKING_MAX_SKILL, cap),
    [skill, cap],
  );
  const stepsLeft = plan.steps.length;

  return (
    <details className="profession-planner">
      <summary className="profession-planner-head">
        <span className="profession-planner-heading">
          <ListChecks size={13} aria-hidden="true" />
          Leatherworking skill-up plan
        </span>
        <span
          className={`profession-planner-badge ${stepsLeft === 0 ? 'is-complete' : ''}`}
        >
          {stepsLeft === 0 ? 'Complete' : `${stepsLeft} steps left`}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="profession-planner-body">
        <p className="planner-intro">
          A reference route from your current skill to {LEATHERWORKING_MAX_SKILL}.
          Craft counts are guide estimates, and every remaining reagent is
          aggregated below.
        </p>
        <div className="planner-controls">
          <label className="planner-skill-field">
            <span className="planner-field-label">
              Current Leatherworking skill
            </span>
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

        <section className="planner-section" aria-label="Remaining route">
          <h5 className="planner-subhead">Remaining route</h5>
          {plan.steps.length ? (
            <div className="planner-table-wrap">
              <table
                className="planner-table"
                aria-label="Leatherworking skill-up steps"
              >
                <thead>
                  <tr>
                    <th scope="col">Skill band</th>
                    <th scope="col">Recipe</th>
                    <th scope="col">Crafts left</th>
                    <th scope="col">Reagents per craft</th>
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
              This character is already at {LEATHERWORKING_MAX_SKILL}{' '}
              Leatherworking.
            </p>
          )}
          {plan.steps.length > 0 && (
            <p className="planner-note">
              Crafts show the expected count, with the guide range underneath.
            </p>
          )}
        </section>

        <section className="planner-section" aria-label="Remaining materials">
          <h5 className="planner-subhead">Remaining materials</h5>
          {plan.reagents.length ? (
            <div className="planner-materials">
              {SOURCE_ORDER.map((source) => {
                const items = plan.reagents.filter(
                  (reagent) => reagent.source === source,
                );
                if (!items.length) return null;
                return (
                  <div className="planner-material-group" key={source}>
                    <h6 className="planner-material-heading">
                      {SOURCE_LABELS[source]}
                    </h6>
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
          ) : (
            <p className="muted">No materials remain for this route.</p>
          )}
          <div className="planner-total">
            <div>
              <span>Vendor</span>
              <strong>{formatCopper(plan.vendorCopper)}</strong>
            </div>
            <div>
              <span>Market estimate</span>
              <strong>{formatCopper(plan.marketCopper)}</strong>
            </div>
            <div className="planner-total-sum">
              <span>Total buy cost</span>
              <strong>{formatCopper(plan.totalCopper)}</strong>
            </div>
          </div>
          <p className="planner-note">
            Route and price data are a reference, not authoritative. Verify
            trainer costs and auction prices in game before spending gold.
          </p>
        </section>

        <section className="planner-section" aria-label="Tier gates">
          <h5 className="planner-subhead">Tier gates</h5>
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
                      <strong>{gate.tier}</strong>
                      <span>cap {gate.cap}</span>
                      {blocked && (
                        <span className="planner-gate-blocked">
                          needs level {gate.requiredLevel}
                        </span>
                      )}
                    </div>
                    <p>
                      Skill {gate.requiredSkill} · level {gate.requiredLevel} ·{' '}
                      {gate.costCopper
                        ? formatCopper(gate.costCopper)
                        : 'Free'}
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
            <p className="muted">No tier gates are ahead of this skill.</p>
          )}
        </section>

        {hasSkinning && <section className="planner-section" aria-label="Skinning reference">
          <h5 className="planner-subhead">Skinning bands</h5>
          <div className="planner-table-wrap">
            <table
              className="planner-table planner-skinning-table"
              aria-label="Skinning skill bands"
            >
              <thead>
                <tr>
                  <th scope="col">Skill</th>
                  <th scope="col">Beasts up to</th>
                  <th scope="col">Zones</th>
                </tr>
              </thead>
              <tbody>
                {SKINNING_BANDS.map((band) => (
                  <tr key={band.startSkill}>
                    <td className="planner-band">
                      {band.startSkill}–{band.endSkill}
                    </td>
                    <td>Level {band.beastLevel}</td>
                    <td>{band.zones.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="planner-note">
            Above skill {SKINNING_SKILL_RULE.fromSkill}, the highest skinnable
            beast level is skill / {SKINNING_SKILL_RULE.divisor}.
          </p>
        </section>}

        <section className="planner-section" aria-label="Notable crafts">
          <h5 className="planner-subhead">Notable crafts</h5>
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
                <small>{craft.effect}</small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </details>
  );
}
