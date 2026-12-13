import type { EnglishTopic } from './englishContentTypes';

/**
 * Strip a trailing Vietnamese translation in parentheses so progress keys and
 * speech-scoring keys stay stable when translations are added to the sheet.
 * Example: "Hello. (Xin chào.)" -> "Hello."
 */
export function stripTranslation(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

/**
 * Get the English-only text of a dialogue message for speech synthesis.
 * Removes both the speaker label and the trailing Vietnamese translation.
 * Example: "A: Hello. (Xin chào.)" -> "Hello."
 */
export function getDialogueSpeechText(message: string): string {
  return stripTranslation(message).replace(/^[A-Z]:\s*/, '').trim();
}

export type TopicProgressKeys = {
  vocabTerms: string[];
  grammarExamples: string[];
  dialogueSentences: string[];
};

/**
 * Build the exact keys used by progress storage for a topic.
 * Synonym words are tracked like vocabulary items so they can be practised
 * with the same read-aloud flow and count toward topic progress.
 */
export function getTopicProgressKeys(topic: EnglishTopic, synonymWords: string[] = []): TopicProgressKeys {
  return {
    vocabTerms: [...new Set([...topic.vocab.map((item) => item.term), ...synonymWords])],
    grammarExamples: topic.grammar.map((item) => stripTranslation(item.example)),
    dialogueSentences: topic.dialogue.map(stripTranslation),
  };
}
