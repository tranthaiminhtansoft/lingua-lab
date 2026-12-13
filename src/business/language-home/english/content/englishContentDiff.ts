import type { EnglishContentBank } from './englishContentTypes';

// (counts helper removed; diff now reports item-level changes)

/** Stable serialization so key order from parsing does not look like a change. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

function withoutLegacyScores(bank: EnglishContentBank): unknown {
  return {
    version: bank.version,
    updatedAt: bank.updatedAt,
    topics: bank.topics.map((topic) => ({
      ...topic,
      vocab: topic.vocab.map((item) => {
        const { score, ...rest } = item;
        void score;
        return rest;
      }),
    })),
    synonyms: (bank.synonyms ?? []).map((item) => {
      const { score, ...rest } = item;
      void score;
      return rest;
    }),
  };
}

function fingerprint(bank: EnglishContentBank): string {
  return stableStringify(withoutLegacyScores(bank));
}

// item-level diff below

function indexBy<T>(items: T[], key: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) map.set(key(item), item);
  return map;
}

function summarizeListDiff<T>(args: {
  label: string;
  before: T[];
  after: T[];
  key: (item: T) => string;
  describe: (item: T) => string;
}): string[] {
  const before = indexBy(args.before, args.key);
  const after = indexBy(args.after, args.key);
  const changes: string[] = [];
  for (const [key, item] of after) {
    if (!before.has(key)) changes.push(`${args.label}: thêm ${args.describe(item)}`);
  }
  for (const [key, item] of before) {
    if (!after.has(key)) changes.push(`${args.label}: xóa ${args.describe(item)}`);
  }
  for (const [key, item] of after) {
    const prev = before.get(key);
    if (prev && stableStringify(prev) !== stableStringify(item)) {
      changes.push(`${args.label}: cập nhật ${args.describe(item)}`);
    }
  }
  return changes;
}

/**
 * Compare the bank currently used (bundled or restored from localStorage)
 * with a freshly fetched bank and describe what actually changed.
 */
export function describeContentChanges(
  before: EnglishContentBank,
  after: EnglishContentBank,
): string[] {
  const changes: string[] = [];
  if (before.version !== after.version) {
    changes.push(`Meta (cột version): ${before.version} → ${after.version}`);
  }
  if (before.updatedAt !== after.updatedAt) {
    changes.push(`Meta (cột updatedAt): ${before.updatedAt} → ${after.updatedAt}`);
  }

  const beforeIds = new Set(before.topics.map((topic) => topic.id));
  const afterIds = new Set(after.topics.map((topic) => topic.id));
  const addedTopics = [...afterIds].filter((id) => !beforeIds.has(id));
  const removedTopics = [...beforeIds].filter((id) => !afterIds.has(id));
  for (const id of addedTopics) changes.push(`Tab topics: thêm dòng topicId=${id}`);
  for (const id of removedTopics) {
    const topic = before.topics.find((item) => item.id === id);
    const title = topic?.title ? ` "${topic.title}"` : '';
    changes.push(`Tab topics: đã xoá topicId=${id}${title} (bao gồm nội dung liên quan: từ vựng, ngữ pháp, quiz, hội thoại, từ đồng nghĩa)`);
  }

  const beforeTopics = indexBy(before.topics, (t) => t.id);
  const afterTopics = indexBy(after.topics, (t) => t.id);
  for (const [id, topic] of afterTopics) {
    const prev = beforeTopics.get(id);
    if (!prev) continue;
    if (prev.title !== topic.title) changes.push(`Tab topics (topicId=${id}, cột title): "${prev.title}" → "${topic.title}"`);
    if (prev.description !== topic.description) changes.push(`Tab topics (topicId=${id}, cột description): đã cập nhật`);
    if (prev.frequency !== topic.frequency) changes.push(`Tab topics (topicId=${id}, cột frequency): ${prev.frequency} → ${topic.frequency}`);
    if (prev.startDate !== topic.startDate) changes.push(`Tab topics (topicId=${id}, cột startDate): ${prev.startDate} → ${topic.startDate}`);
    if (prev.endDate !== topic.endDate) changes.push(`Tab topics (topicId=${id}, cột endDate): ${prev.endDate} → ${topic.endDate}`);
    changes.push(...summarizeListDiff({
      label: `Tab vocabulary (topicId=${id})`,
      before: prev.vocab,
      after: topic.vocab,
      key: (item) => item.term,
      describe: (item) => `term="${item.term}"`,
    }));
    changes.push(...summarizeListDiff({
      label: `Tab grammar (topicId=${id})`,
      before: prev.grammar,
      after: topic.grammar,
      key: (item) => item.formula || item.example,
      describe: (item) => `formula="${(item.formula || '').slice(0, 40)}"`,
    }));
    changes.push(...summarizeListDiff({
      label: `Tab quizzes (topicId=${id})`,
      before: prev.quizzes,
      after: topic.quizzes,
      key: (item) => item.question,
      describe: (item) => `question="${item.question.slice(0, 50)}"`,
    }));
    changes.push(...summarizeListDiff({
      label: `Tab dialogue (topicId=${id})`,
      before: prev.dialogue.map((line, i) => ({ line, i })),
      after: topic.dialogue.map((line, i) => ({ line, i })),
      key: (item) => String(item.i),
      describe: (item) => `dòng #${item.i + 1}`,
    }));
  }

  const removedTopicIds = new Set(removedTopics);
  const beforeSynonyms = (before.synonyms ?? []).filter((item) => !removedTopicIds.has(item.topicId));
  const afterSynonyms = (after.synonyms ?? []).filter((item) => !removedTopicIds.has(item.topicId));
  changes.push(...summarizeListDiff({
    label: 'Tab synonyms',
    before: beforeSynonyms,
    after: afterSynonyms,
    key: (item) => `${item.groupId}__${item.topicId}__${item.term}`,
    describe: (item) => `groupId=${item.groupId}, topicId=${item.topicId}, term="${item.term.split('\n')[0]}"`,
  }));

  if (changes.length === 0 && fingerprint(before) !== fingerprint(after)) {
    changes.push('Nội dung đã thay đổi nhưng không xác định được dòng/cột cụ thể.');
  }
  return changes;
}
