export type ClientRow = Record<string, string>;

const CELL = /("(?:[^"]|"")*"|[^,\r\n]*)(,|\r?\n|$)/g;

export function parseTable(text: string): ClientRow[] {
  const rows: string[][] = [[]];
  for (const [, cell, end] of text.trim().matchAll(CELL)) {
    rows.at(-1)!.push(cell.replace(/^"|"$/g, '').replaceAll('""', '"'));
    if (!end) break;
    if (end !== ',') rows.push([]);
  }
  const [header, ...body] = rows;
  return body.map((row) => Object.fromEntries(header.map((key, index) => [key, row[index]])));
}
