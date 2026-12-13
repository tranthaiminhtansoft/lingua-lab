import {
  createEmptyProgress,
  getTopicProgress,
  resetTopicProgress,
  updateVocabularyScore,
  PASSING_SCORE,
} from './englishProgress';

test('resetTopicProgress clears only the requested topic', () => {
  let state = createEmptyProgress();
  state = updateVocabularyScore(state, 'autumn', 'energy level', 95, ['energy level'], []);
  state = updateVocabularyScore(state, 'work', 'on track', 95, ['on track'], []);

  const reset = resetTopicProgress(state, 'autumn');

  expect(reset.topics.autumn).toBeUndefined();
  expect(reset.topics.work.vocabulary['on track'].score).toBe(95);
  expect(getTopicProgress(reset, 'autumn', ['energy level'], []).progress).toBe(0);
});

test('pronunciation passes when the score is at least 85 percent', () => {
  let state = createEmptyProgress();
  state = updateVocabularyScore(state, 'greetings', 'Good morning', 84, ['Good morning']);
  expect(state.topics.greetings.vocabulary['Good morning'].completed).toBe(false);

  state = updateVocabularyScore(state, 'greetings', 'Good morning', 85, ['Good morning']);
  expect(state.topics.greetings.vocabulary['Good morning'].completed).toBe(true);
  expect(PASSING_SCORE).toBe(85);
});
