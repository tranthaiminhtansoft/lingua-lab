import { splitVocabularyMeanings } from './englishContentFormat';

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

