import { SITE } from './item-reader';
import { formulaSkills, recipesIn, type Recipe } from './recipe-page';
import type { ClientRow } from './table-text';

const PROFESSIONS = ['enchanting', 'leatherworking', 'blacksmithing', 'engineering'];

async function readPage(profession: string): Promise<Recipe[]> {
  const url = `${SITE}/en/zhuanye/${profession}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  const recipes = recipesIn(await response.text());
  if (!recipes.length) throw new Error(`${url} -> no recipes`);
  return recipes;
}

export async function openRecipeSkills(items: ClientRow[]) {
  const recipes = (await Promise.all(PROFESSIONS.map(readPage))).flat();
  const formulas = formulaSkills(items);
  const byItem = new Map(recipes.flatMap(({ item, skill }) => (item ? [[item, skill]] : [])));
  const byName = new Map(recipes.map(({ name, skill }) => [name, skill]));
  return (name: string, item?: number): number | undefined =>
    item ? byItem.get(item) : (formulas.get(name) ?? byName.get(name));
}
