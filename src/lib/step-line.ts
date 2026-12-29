import type { GuideAction, PlanEntry } from '../../shared/types';

const MAX_TEXT = 90;
const MAX_NAMES = 3;
const MAX_NAMES_LENGTH = 48;
const SENTENCE_END = /(?<!(?:^|\s)\p{L}{1,2})[.!?](?=\s|$)/u;

export function splitLead(text: string, limit = MAX_TEXT): { lead: string; rest: string } {
  const whole = text.trim();
  const end = whole.search(SENTENCE_END) + 1 || whole.length;
  if (end <= limit) return { lead: whole.slice(0, end), rest: whole.slice(end).trim() };
  const space = whole.lastIndexOf(' ', limit - 1);
  const cut = space > 0 ? space : limit - 1;
  return {
    lead: `${whole.slice(0, cut).replace(/[\p{P}\s]+$/u, '')}…`,
    rest: `…${whole.slice(cut).trim()}`,
  };
}

const slotOrName = ({ item, label, name }: PlanEntry) => (item && label) || name;

function entryNames({ stepId, groups = [] }: GuideAction): string[] {
  const [first] = groups;
  if (!first) return [];
  const listsSlots = stepId === 'upgrade' || first.entries.some(({ emptySlot }) => emptySlot);
  return [
    ...new Set(
      listsSlots
        ? groups.flatMap(({ entries }) => entries.map(({ label, name }) => label ?? name))
        : first.entries.map(slotOrName),
    ),
  ];
}

export function stepLine(
  action: GuideAction,
  andMore: (names: string) => string,
): string {
  const names = entryNames(action);
  if (!names.length) return splitLead(action.nextStep).lead;
  const shown = names.slice(0, MAX_NAMES);
  while (shown.length > 1 && shown.join(', ').length > MAX_NAMES_LENGTH) shown.pop();
  const listed = shown.join(', ');
  return names.length > shown.length ? andMore(listed) : listed;
}
