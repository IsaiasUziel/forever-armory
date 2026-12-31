import { TABLES } from './item-reader';

export type ClientRow = Record<string, string>;

export async function readTable(name: string, build: string): Promise<ClientRow[]> {
  const response = await fetch(`${TABLES}/${name}/csv?version=${build}`);
  if (!response.ok) throw new Error(`${name} -> HTTP ${response.status}`);
  const [header, ...rows] = (await response.text())
    .trim()
    .split(/\r?\n/)
    .map((line) =>
      [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(([, cell]) =>
        cell.replace(/^"|"$/g, '').replaceAll('""', '"'),
      ),
    );
  return rows.map((row) => Object.fromEntries(header.map((key, index) => [key, row[index]])));
}
