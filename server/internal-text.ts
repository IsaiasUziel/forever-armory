const INTERNAL = String.raw`(?<![\p{L}\p{N}-])(?:(?:forever|blizzard)-[a-z]+(?:-[a-z]+)*|needs-verification|character-data|[a-z]+(?:[A-Z][a-z]+)+)(?![\p{L}\p{N}-])`;
const INTERNAL_NAME = new RegExp(INTERNAL, 'u');
const IN_BRACKETS = new RegExp(String.raw`\s*[([][^()[\]]*${INTERNAL}[^()[\]]*[)\]]`, 'gu');
const LAST_CLAUSE = new RegExp(String.raw`[,;][^,;]*${INTERNAL}[^,;]*?(?=[.!?]?$)`, 'u');
export const SENTENCE_END = /(?<=[.!?])\s+(?=[\p{Lu}¿¡])/u;

export const withoutInternals = (text: string): string =>
  INTERNAL_NAME.test(text)
    ? text
        .replace(IN_BRACKETS, '')
        .split(SENTENCE_END)
        .map((sentence) => sentence.replace(LAST_CLAUSE, ''))
        .filter((sentence) => !INTERNAL_NAME.test(sentence))
        .join(' ')
        .trim()
    : text;
