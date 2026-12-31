import { TABLES } from './item-reader';
import { parseTable, type ClientRow } from './table-text';

export async function readTable(name: string, build: string): Promise<ClientRow[]> {
  const response = await fetch(`${TABLES}/${name}/csv?version=${build}`);
  if (!response.ok) throw new Error(`${name} -> HTTP ${response.status}`);
  return parseTable(await response.text());
}
