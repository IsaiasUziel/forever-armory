import type { ClientRow } from './table-text';

export interface Recipe {
  name: string;
  item?: number;
  skill: number;
}

const ROW = /<tr>(.*?)<\/tr>/gs;
const SKILL = /class="zk-t-o">(\d+)</;
const NAME = /class="zk-name[^"]*">([^<]+)</;
const ITEM = /data-item="(\d+)"/;

export const recipesIn = (page: string): Recipe[] =>
  [...page.matchAll(ROW)].flatMap(([, row]) => {
    const [made] = row.split('</td>');
    const [skill, name, item] = [SKILL.exec(row), NAME.exec(made), ITEM.exec(made)];
    if (!skill || !name) return [];
    return {
      name: name[1].replaceAll('&#x27;', "'"),
      skill: Number(skill[1]),
      ...(item ? { item: Number(item[1]) } : {}),
    };
  });

export const formulaSkills = (items: ClientRow[]): Map<string, number> =>
  new Map(
    items.flatMap(({ Display_lang: name, RequiredSkillRank: rank }) => {
      const [, made] = /^Formula: (.+)$/.exec(name) ?? [];
      return made && Number(rank) ? [[made, Number(rank)] as const] : [];
    }),
  );
