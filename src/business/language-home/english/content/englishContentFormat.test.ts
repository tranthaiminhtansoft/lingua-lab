import {
  getSynonymExample,
  getSynonymWord,
  groupSynonyms,
  splitTermAndPos,
  splitVocabularyMeanings,
} from './englishContentFormat';

test('splits multi-part vocabulary meanings into separate lines by part of speech', () => {
  expect(splitVocabularyMeanings(
    '(v) nối dây điện, lắp đặt hệ thống dây điện, chuyển tiền (wire money) (n) dây kim loại, dây điện, dây cáp.',
  )).toEqual([
    '(v) nối dây điện, lắp đặt hệ thống dây điện, chuyển tiền (wire money)',
    '(n) dây kim loại, dây điện, dây cáp.',
  ]);
});

test('keeps meanings with one part-of-speech label or no label intact', () => {
  expect(splitVocabularyMeanings('(n) dây kim loại.')).toEqual(['(n) dây kim loại.']);
  expect(splitVocabularyMeanings('không đặt báo thức')).toEqual(['không đặt báo thức']);
});

test('extracts synonym word and example', () => {
  expect(getSynonymWord("lately (adv)\nEx: I haven't been sleeping great lately")).toBe('lately');
  expect(getSynonymExample("lately (adv)\nEx: I haven't been sleeping great lately"))
    .toBe("Ex: I haven't been sleeping great lately");
});

test('groups synonym rows by groupId in sheet order', () => {
  const item = (groupId: string, term: string) => ({
    groupId,
    topicId: 'hectic-day',
    term,
    pronunciation: '',
    meaning: '',
    context: '',
    score: 0,
  });
  expect(groupSynonyms([
    item('1', 'lately'),
    item('2', 'quickly'),
    item('1', 'recently'),
  ]).map((group) => ({ groupId: group.groupId, terms: group.items.map((entry) => entry.term) })))
    .toEqual([
      { groupId: '1', terms: ['lately', 'recently'] },
      { groupId: '2', terms: ['quickly'] },
    ]);
});


test('splits term and POS without affecting the word', () => {
  expect(splitTermAndPos('energy level (n)')).toEqual({ word: 'energy level', pos: '(n)' });
  expect(splitTermAndPos('toast (n)(v)')).toEqual({ word: 'toast', pos: '(n)(v)' });
  expect(splitTermAndPos('piggyback (v - lit/fig)')).toEqual({ word: 'piggyback', pos: '(v - lit/fig)' });
  expect(splitTermAndPos('set off')).toEqual({ word: 'set off', pos: '' });
});
