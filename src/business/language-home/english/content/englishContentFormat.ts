/** Shared formatting helpers for the English content pipeline. */

import type { EnglishSynonymItem } from './englishContentTypes';

export type EnglishQuizType = 'Single Best Answer' | 'Multiple Choice';

export type EnglishSynonymGroupView = {
  groupId: string;
  topicId: string;
  items: EnglishSynonymItem[];
};

/** Group synonym rows by topic + groupId, preserving sheet order. */
export function groupSynonyms(items: EnglishSynonymItem[]): EnglishSynonymGroupView[] {
  const groups = new Map<string, EnglishSynonymItem[]>();
  for (const item of items) {
    const key = `${item.topicId}::${item.groupId}`;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups].map(([, groupItems]) => ({
    groupId: groupItems[0]?.groupId ?? '',
    topicId: groupItems[0]?.topicId ?? '',
    items: groupItems,
  }));
}

/** Remove an option label such as "A. " or "B) " from a quiz option. */
export function stripQuizOptionPrefix(option: string): string {
  return option.replace(/^\s*[A-Fa-f][.)]\s*/, '').trim();
}

/** Render the label shown in front of a quiz option. */
export function formatQuizOptionLabel(index: number): string {
  return `${String.fromCharCode(65 + index)}.`;
}

const PART_OF_SPEECH_LABEL = /\((n|v|adj|adv|phrase|phr\.?\s*v|prep|pron|conj|det|aux|interj)\)/gi;

/** Split a term like "energy level (n)" into word and trailing POS/type label. */
export function splitTermAndPos(term: string): { word: string; pos: string } {
  const firstLine = (term.split(/\r?\n/)[0] ?? '').trim();
  const m = firstLine.match(/^(.*?)(\s*(?:\([^)]*\)\s*)+)$/);
  if (!m) return { word: firstLine, pos: '' };
  return { word: m[1].trim(), pos: m[2].trim() };
}

/** Get the word to speak/score from a synonym cell such as "lately (adv)\nEx: ...". */
export function getSynonymWord(term: string): string {
  return splitTermAndPos(term).word;
}

/** Get the example line below a synonym word, if any. */
export function getSynonymExample(term: string): string {
  return term.split(/\r?\n/).slice(1).join('\n').trim();
}

/** Split a vocabulary meaning into one line per recognized part-of-speech label. */
export function splitVocabularyMeanings(meaning: string): string[] {
  const matches = [...meaning.matchAll(PART_OF_SPEECH_LABEL)];
  if (matches.length < 2) return [meaning.trim()];
  return matches.map((match, index) => {
    const start = match.index ?? 0;
    const end = matches[index + 1]?.index ?? meaning.length;
    return meaning.slice(start, end).trim();
  }).filter(Boolean);
}

/**
 * Normalise the free-text `questionType` column to the two supported values.
 * Unknown values fall back to `Single Best Answer` so old rows keep working.
 */
export function normalizeQuizQuestionType(value: string | undefined): EnglishQuizType | undefined {
  const text = (value ?? '').trim();
  if (!text) return undefined;
  if (/multiple/i.test(text)) return 'Multiple Choice';
  return 'Single Best Answer';
}

/**
 * Parse a dialogue cell into messages. A line that only contains a Vietnamese
 * translation in parentheses is appended to the previous English message.
 * This supports both the `sunday-mass` layout (translation on its own line)
 * and the older inline layout (`English. (Vietnamese.)`).
 */
export function parseDialogueLines(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const messages: string[] = [];
  for (const line of lines) {
    if (/^\(.*\)$/.test(line) && messages.length > 0) {
      messages[messages.length - 1] = `${messages[messages.length - 1]} ${line}`;
      continue;
    }
    messages.push(line);
  }
  return messages;
}

/**
 * Split a message into its English text and a trailing Vietnamese translation.
 * Used when exporting back to the sheet so translations stay on their own line.
 */
export function splitDialogueMessage(message: string): { english: string; translation?: string } {
  const match = message.match(/^(.*?)\s*(\([^()]*\))\s*$/);
  if (!match) return { english: message.trim() };
  const english = match[1].trim();
  if (!english) return { english: message.trim() };
  return { english, translation: match[2].trim() };
}
