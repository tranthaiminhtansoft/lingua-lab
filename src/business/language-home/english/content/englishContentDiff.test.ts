import { describeContentChanges } from './englishContentDiff';
import { BUNDLED_ENGLISH_CONTENT } from './englishContentStore';
import type { EnglishContentBank } from './englishContentTypes';

function clone(): EnglishContentBank {
  return JSON.parse(JSON.stringify(BUNDLED_ENGLISH_CONTENT)) as EnglishContentBank;
}

test('reports no changes for identical banks', () => {
  expect(describeContentChanges(clone(), clone())).toEqual([]);
});

test('reports version, added topic, and added synonym row with identifiers', () => {
  const before = clone();
  const after = clone();
  after.version = '2026.12.12';
  after.topics.push({ ...after.topics[0], id: 'new-topic' });
  after.synonyms = [
    ...(after.synonyms ?? []),
    { groupId: '2', topicId: 'new-topic', term: 'promptly', pronunciation: '', meaning: '', context: '' },
  ];

  const changes = describeContentChanges(before, after);
  expect(changes).toContain('Meta (cột version): 2026.11.28 → 2026.12.12');
  expect(changes).toContain('Tab topics: thêm dòng topicId=new-topic');
  expect(changes.some((c) => c.includes('Tab synonyms: thêm') && c.includes('groupId=2') && c.includes('term="promptly"'))).toBe(true);
});

test('reports specific changed content when counts stay the same', () => {
  const before = clone();
  const after = clone();
  after.topics[0] = { ...after.topics[0], title: 'Renamed topic' };

  const changes = describeContentChanges(before, after);
  expect(changes.some((c) => c.includes('Tab topics') && c.includes('cột title'))).toBe(true);
});

test('reports removed topic with related-content notice and hides its synonym removals', () => {
  const before = clone();
  const removed = before.topics[0];
  const after = clone();
  after.topics = after.topics.filter((t) => t.id !== removed.id);
  after.synonyms = (after.synonyms ?? []).filter((s) => s.topicId !== removed.id);

  const changes = describeContentChanges(before, after);
  expect(changes).toContain(
    `Tab topics: đã xoá topicId=${removed.id} "${removed.title}" (bao gồm nội dung liên quan: từ vựng, ngữ pháp, quiz, hội thoại, từ đồng nghĩa)`,
  );
  expect(changes.some((c) => c.startsWith('Tab synonyms: xóa') && c.includes(`topicId=${removed.id}`))).toBe(false);
});

