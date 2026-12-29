import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { useI18n } from '../i18n';
import { MAX_NAME_LENGTH } from '../../shared/talent-plan';
import { MAX_PLANS, planName, type PlanEntry } from '../lib/talent-plans';

function PlanNameForm({
  name,
  onSave,
  onCancel,
}: {
  name: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const text = t.talents.plan.picker;
  const [value, setValue] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (value.trim()) onSave(value.trim());
  }
  return (
    <form className="plan-name" onSubmit={submit}>
      <input
        ref={input}
        aria-label={text.name}
        value={value}
        maxLength={MAX_NAME_LENGTH}
        required
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      />
      <button type="submit" className="button quiet">
        {text.saveName}
      </button>
      <button type="button" className="text-button" onClick={onCancel}>
        {text.cancel}
      </button>
    </form>
  );
}

export function PlanPicker({
  entries,
  current,
  followed,
  onPick,
  onCreate,
  onRename,
  onFollow,
}: {
  entries: PlanEntry[];
  current: { id: string; name?: string; saved: boolean };
  followed: PlanEntry;
  onPick: (id: string) => void;
  onCreate: () => void;
  onRename: (name: string) => void;
  onFollow: () => void;
}) {
  const { t } = useI18n();
  const text = t.talents.plan.picker;
  const [renaming, setRenaming] = useState<string | null>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const isRenaming = renaming === current.id;
  useEffect(() => {
    if (isRenaming || !returnFocus.current) return;
    returnFocus.current = false;
    renameButton.current?.focus();
  }, [isRenaming]);
  function closeForm() {
    returnFocus.current = true;
    setRenaming(null);
  }
  const plans = [
    ...entries.map(({ id, plan }) => ({ id, name: planName(plan.name) })),
    ...(current.saved ? [] : [{ id: current.id, name: planName(current.name) }]),
  ];
  const isFull = entries.length >= MAX_PLANS;
  const follows = current.id === followed.id;
  return (
    <div className="plan-picker">
      <div className="plan-start" role="group" aria-label={text.label}>
        {plans.length > 1 &&
          plans.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className="button quiet"
              aria-pressed={id === current.id}
              onClick={() => onPick(id)}
            >
              {id === followed.id && <Check size={16} aria-hidden="true" />}
              {name}
              {id === followed.id && <span className="visually-hidden">, {text.inUse}</span>}
            </button>
          ))}
        <button
          type="button"
          className="button quiet"
          disabled={isFull || !current.saved}
          onClick={onCreate}
        >
          <Plus size={16} aria-hidden="true" /> {text.create}
        </button>
      </div>
      {isFull && <p className="muted">{text.full(MAX_PLANS)}</p>}
      {plans.length > 1 && (
        <div className="plan-follow">
          <p className="muted">
            {follows ? text.follows : text.followsOther(planName(followed.plan.name))}
          </p>
          {current.saved && !follows && (
            <button type="button" className="button quiet" onClick={onFollow}>
              <Check size={16} aria-hidden="true" /> {text.follow}
            </button>
          )}
          {isRenaming ? (
            <PlanNameForm
              name={planName(current.name)}
              onSave={(name) => {
                onRename(name);
                closeForm();
              }}
              onCancel={closeForm}
            />
          ) : (
            <button
              ref={renameButton}
              type="button"
              className="button quiet"
              onClick={() => setRenaming(current.id)}
            >
              <Pencil size={16} aria-hidden="true" /> {text.rename}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
