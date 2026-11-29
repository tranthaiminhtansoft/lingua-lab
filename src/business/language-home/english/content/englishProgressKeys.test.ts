import { getDialogueSpeechText, stripTranslation } from './englishProgressKeys';

test('stripTranslation removes only the trailing Vietnamese translation', () => {
  expect(stripTranslation('Hello. (Xin chào.)')).toBe('Hello.');
  expect(stripTranslation('Hello.')).toBe('Hello.');
});

test('getDialogueSpeechText removes speaker label and translation', () => {
  expect(getDialogueSpeechText('A: Hello. (Xin chào.)')).toBe('Hello.');
  expect(getDialogueSpeechText('B: Hi.')).toBe('Hi.');
  expect(getDialogueSpeechText('A: What’s up? (Có gì mới?)')).toBe('What’s up?');
});

test('getDialogueSpeechText keeps English-only dialogue variants unchanged', () => {
  expect(getDialogueSpeechText('A: Morning! What’s fresh today?')).toBe('Morning! What’s fresh today?');
});
