import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useNavigate, useBlocker } from 'react-router-dom';
import {
  formatQuizOptionLabel,
  getSynonymExample,
  getSynonymWord,
  groupSynonyms,
  splitTermAndPos,
} from './content/englishContentFormat';
import { getDialogueSpeechText, getTopicProgressKeys, stripTranslation } from './content/englishProgressKeys';
import { splitVocabularyMeanings } from './content/englishContentFormat';
import {
  checkEnglishContentApi,
  getTodayEnglishContextApi,
  isTopicAvailableApi,
} from './services/englishContentApi';
import type { TodayEnglishContext } from './content/todayEnglish';
import { getTopicTimeLimit, getHolidayTheme } from './content/todayEnglish';
import { useEnglishContent } from './content/englishContentStore';
import {
  createEmptyProgress,
  readProgress,
  writeProgress,
  getTopicProgress,
  updateVocabularyScore,
  updateGrammarScore,
  updateDialogueScore,
  resetTopicProgress,
  PASSING_SCORE,
} from './progress/englishProgress';
import { HolidayDecor } from './HolidayDecor';
import './todayEnglish.css';

type SpeechRecognitionResult = { transcript: string };
type SpeechRecognitionEventLike = { results: ArrayLike<ArrayLike<SpeechRecognitionResult>> };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionLike) | null {
  const w = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function normalizeText(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

function scoreText(spoken: string, expected: string): number {
  const spokenWords = normalizeText(spoken);
  const expectedWords = normalizeText(expected);
  if (expectedWords.length === 0) return 0;
  const used = new Set<number>();
  let score = 0;
  for (const expectedWord of expectedWords) {
    let best = 0;
    spokenWords.forEach((spokenWord, index) => {
      if (used.has(index)) return;
      if (spokenWord === expectedWord) {
        best = Math.max(best, 1);
        return;
      }
      const distance = levenshtein(spokenWord, expectedWord);
      const maxLength = Math.max(spokenWord.length, expectedWord.length);
      const similarity = maxLength === 0 ? 1 : 1 - distance / maxLength;
      if (similarity >= 0.55) best = Math.max(best, similarity * 0.75);
    });
    if (best > 0) {
      const index = spokenWords.findIndex((word, i) => !used.has(i) && (word === expectedWord || levenshtein(word, expectedWord) <= 2));
      if (index >= 0) used.add(index);
    }
    score += best;
  }
  return Math.round(Math.min(100, (score / expectedWords.length) * 100));
}

function scoreClass(score: number): string {
  if (score >= 85) return 'score-high';
  if (score >= 50) return 'score-mid';
  return 'score-low';
}

function formatIpa(pronunciation: string): string {
  return `/${pronunciation.replace(/^\/|\/$/g, '')}/`;
}

function splitBilingual(text: string): { en: string; vi?: string } {
  const m = text.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (!m) return { en: text.trim() };
  const en = m[1].trim();
  const vi = m[2].trim();
  if (!en) return { en: text.trim() };
  return { en, vi };
}

type VocabNoteBlock = { label: string; lines: string[] };

function parseVocabNotes(text: string): VocabNoteBlock[] | null {
  const chunks = text.split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);
  if (chunks.length === 0) return null;
  const blocks: VocabNoteBlock[] = [];
  for (const chunk of chunks) {
    const lines = chunk.split(/\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    const m = lines[0].match(/^\[(.+)\]$/);
    if (m) blocks.push({ label: m[1].trim(), lines: lines.slice(1) });
    else blocks.push({ label: '', lines });
  }
  return blocks.length > 0 ? blocks : null;
}

type QuizExplanation = { correct: string[]; wrong: string[] };

function parseQuizExplanation(text: string): QuizExplanation | null {
  const hasMarkers = /Lý do đúng|Lý do sai/i.test(text);
  if (!hasMarkers) return null;
  const correct: string[] = [];
  const wrong: string[] = [];
  let mode: 'correct' | 'wrong' | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^Lý do đúng/i.test(line)) { mode = 'correct'; continue; }
    if (/^Lý do sai/i.test(line)) { mode = 'wrong'; continue; }
    if (mode === 'correct') correct.push(line);
    else if (mode === 'wrong') wrong.push(line);
  }
  if (correct.length === 0 && wrong.length === 0) return null;
  return { correct, wrong };
}

type WordFeedback = 'good' | 'near' | 'missed';

function describeSpeechError(code?: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Micro đang bị chặn. Hãy cấp quyền micro cho trang này rồi thử lại.';
    case 'audio-capture':
      return 'Không tìm thấy micro. Hãy kiểm tra thiết bị ghi âm.';
    case 'no-speech':
      return 'Không nghe thấy giọng nói. Hãy thử lại và nói to hơn.';
    case 'network':
      return 'Lỗi kết nối khi nhận diện giọng nói. Hãy kiểm tra mạng và thử lại.';
    default:
      return 'Không nhận diện được giọng nói. Hãy thử lại.';
  }
}

function getWordFeedback(expected: string, spoken: string): WordFeedback[] {
  const expectedWords = expected.split(/\s+/).filter(Boolean);
  const spokenWords = normalizeText(spoken);
  const used = new Set<number>();
  return expectedWords.map((rawWord) => {
    const word = rawWord.toLowerCase().replace(/[^a-z0-9']/g, '');
    if (!word) return 'missed';
    let bestIndex = -1;
    let bestSimilarity = 0;
    spokenWords.forEach((candidate, index) => {
      if (used.has(index)) return;
      if (candidate === word) {
        bestSimilarity = 1;
        bestIndex = index;
        return;
      }
      const distance = levenshtein(candidate, word);
      const maxLength = Math.max(candidate.length, word.length);
      const similarity = maxLength === 0 ? 1 : 1 - distance / maxLength;
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestIndex = index;
      }
    });
    if (bestIndex < 0 || bestSimilarity < 0.55) return 'missed';
    used.add(bestIndex);
    return bestSimilarity >= 0.9 ? 'good' : 'near';
  });
}

function playListeningSound() {
  try {
    const audioContext = new AudioContext();
    const now = audioContext.currentTime;
    const playTone = (frequency: number, start: number, duration: number, volume: number) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + start);
      gain.gain.linearRampToValueAtTime(volume, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now + start);
      oscillator.stop(now + start + duration);
    };
    playTone(520, 0, 0.1, 1.0);
    playTone(780, 0.11, 0.14, 1.0);
    window.setTimeout(() => { void audioContext.close(); }, 320);
  } catch {
    // Ignore browsers that block audio.
  }
}

function playFeedbackSound(correct: boolean) {
  try {
    const audioContext = new AudioContext();
    const now = audioContext.currentTime;
    const playTone = (frequency: number, start: number, duration: number, volume: number) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + start);
      gain.gain.linearRampToValueAtTime(volume, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now + start);
      oscillator.stop(now + start + duration);
    };
    if (correct) {
      playTone(660, 0, 0.12, 1.0);
      playTone(880, 0.13, 0.16, 1.0);
      playTone(1046, 0.3, 0.2, 1.0);
    } else {
      playTone(392, 0, 0.16, 1.0);
      playTone(294, 0.18, 0.2, 1.0);
    }
    window.setTimeout(() => {
      void audioContext.close();
    }, correct ? 700 : 500);
  } catch {
    // Ignore browsers that block audio.
  }
}

function stopSampleAudio() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function pickEnglishVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  const enVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith('en'));
  const pool = enVoices.length > 0 ? enVoices : voices;
  const preferredNames = [
    'samantha',
    'google us english',
    'microsoft aria',
    'microsoft jenny',
    'microsoft guy',
    'alex',
    'ava',
    'allison',
    'english united states',
  ];
  const score = (voice: SpeechSynthesisVoice) => {
    const name = voice.name.toLowerCase();
    const lang = voice.lang.toLowerCase();
    let value = 0;
    if (lang === 'en-us') value += 100;
    else if (lang.startsWith('en-us')) value += 90;
    else if (lang.startsWith('en')) value += 60;
    if (voice.localService) value += 20;
    const preferredIndex = preferredNames.findIndex((item) => name.includes(item));
    if (preferredIndex >= 0) value += 40 - preferredIndex;
    if (name.includes('natural')) value += 10;
    return value;
  };
  return [...pool].sort((a, b) => score(b) - score(a))[0] ?? null;
}

function speakEnglish(text: string, rate: number) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const speak = () => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickEnglishVoice();
    utterance.lang = voice?.lang || 'en-US';
    if (voice) utterance.voice = voice;
    utterance.rate = rate;
    utterance.pitch = 1;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  };
  // Small delay avoids Chrome/Safari cancel()+speak() clipping.
  window.setTimeout(speak, 60);
}

function speakText(text: string) {
  speakEnglish(text, 0.9);
}

function speakSlowly(text: string) {
  speakEnglish(text, 0.6);
}

export function EnglishTopicPage() {
  const { topicId } = useParams();
  const navigate = useNavigate();
  const content = useEnglishContent();
  const synonymWords = useMemo(
    () => (content.synonyms ?? []).map((item) => getSynonymWord(item.term)).filter(Boolean),
    [content.synonyms],
  );
  const [context, setContext] = useState<TodayEnglishContext | null>(null);
  const [progress, setProgress] = useState(() => createEmptyProgress());
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [dialogueIndex, setDialogueIndex] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [readFeedback, setReadFeedback] = useState<Record<string, string>>({});
  const [readNotice, setReadNotice] = useState<{ target: string; message: string } | null>(null);
  const [timerDeadline, setTimerDeadline] = useState<number | null>(null);
  const [timerRemaining, setTimerRemaining] = useState(0);
  const [showFailModal, setShowFailModal] = useState(false);
  const [showFloatingClock, setShowFloatingClock] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const timerRef = useRef<HTMLDivElement | null>(null);
  const dialogueInitRef = useRef<string | null>(null);
  const blocker = useBlocker(timerDeadline !== null && !showFailModal);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => window.speechSynthesis.getVoices();
    load();
    window.speechSynthesis.addEventListener?.('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', load);
  }, []);

  useEffect(() => {
    void checkEnglishContentApi();
  }, []);

  useEffect(() => {
    void getTodayEnglishContextApi(new Date(), content).then(setContext);
  }, [content]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const stored = sessionStorage.getItem(`english-timer-${topicId}`);
      if (stored) {
        const deadline = Number(stored);
        if (Number.isFinite(deadline)) {
          setTimerDeadline(deadline);
          setTimerRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
        }
      } else {
        setTimerDeadline(null);
        setTimerRemaining(0);
      }
      setShowFailModal(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [topicId]);

  // Draft attempt starts from 0% on entry; official progress is only updated on submit.


  const topic = useMemo(
    () => context?.topics.find((item) => item.id === topicId) ?? null,
    [context, topicId],
  );

  const topicProgress = useMemo(() => {
    if (!topic) return null;
    const keys = getTopicProgressKeys(topic, synonymWords);
    return getTopicProgress(progress, topic.id, keys.vocabTerms, keys.grammarExamples, keys.dialogueSentences);
  }, [progress, topic, synonymWords]);


  useEffect(() => {
    if (!topic) return;
    if (dialogueInitRef.current === topic.id) return;
    dialogueInitRef.current = topic.id;
    const { vocabTerms, grammarExamples, dialogueSentences } = getTopicProgressKeys(topic, synonymWords);
    const fresh = resetTopicProgress(createEmptyProgress(), topic.id);
    // ensure topic exists in draft
    getTopicProgress(fresh, topic.id, vocabTerms, grammarExamples, dialogueSentences);
    queueMicrotask(() => {
      setProgress(fresh);
      setReadFeedback({});
      setReadNotice(null);
      setQuizAnswers({});
      setDialogueIndex(0);
    });
  }, [topic, synonymWords]);

  useEffect(() => {
    if (!timerDeadline) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [timerDeadline]);

  useEffect(() => {
    if (!timerDeadline) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
      setTimerRemaining(remaining);
      if (remaining <= 0) {
        const tp = topicProgress;
        if (!tp?.completed) setShowFailModal(true);
        sessionStorage.removeItem(`english-timer-${topicId}`);
        setTimerDeadline(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [timerDeadline, topicProgress, topicId]);

  useEffect(() => {
    if (!timerDeadline || !timerRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowFloatingClock(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(timerRef.current);
    return () => observer.disconnect();
  }, [timerDeadline]);

  useEffect(() => {
    if (topicProgress?.completed && timerDeadline) {
      sessionStorage.removeItem(`english-timer-${topicId}`);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTimerDeadline(null);
      setShowFailModal(false);
    }
  }, [topicProgress?.completed, timerDeadline, topicId]);

  useEffect(() => {
    if (!context || !topic) return;
    if (!isTopicAvailableApi(topic)) {
      window.alert('Chủ đề này đang Coming soon và sẽ mở từ ' + topic.startDate + '.');
      navigate('/english');
    }
  }, [context, topic, navigate]);

  function handleResetTopic() {
    if (!topic) return;
    const confirmed = window.confirm('Luyện tập lại sẽ xoá toàn bộ điểm của chủ đề này. Bạn có chắc không?');
    if (!confirmed) return;
    const nextState = resetTopicProgress(progress, topic.id);
    setProgress(nextState);
    setReadFeedback({});
    setReadNotice(null);
    setDialogueIndex(0);
    setQuizAnswers({});
    try { sessionStorage.removeItem(`english-dialogue-session-${topic.id}`); } catch { /* ignore */ }
    dialogueInitRef.current = null;
  }

  function handleSubmitTopic() {
    if (!topic) return;
    const keys = getTopicProgressKeys(topic, synonymWords);
    const draft = getTopicProgress(progress, topic.id, keys.vocabTerms, keys.grammarExamples, keys.dialogueSentences);
    const officialState = readProgress();
    const official = getTopicProgress(officialState, topic.id, keys.vocabTerms, keys.grammarExamples, keys.dialogueSentences);
    const draftIsBetter = draft.progress > official.progress || (draft.progress === official.progress && draft.completed && !official.completed);
    if (draftIsBetter) {
      const next = { ...officialState, topics: { ...officialState.topics, [topic.id]: draft } };
      writeProgress(next);
      window.alert(`Đã nộp bài. Đã lưu kết quả mới: ${draft.progress}%.`);
    } else {
      window.alert(`Đã nộp bài. Giữ kết quả cao hơn: ${official.progress}% (lần này: ${draft.progress}%).`);
    }
    sessionStorage.removeItem(`english-timer-${topic.id}`);
    try { sessionStorage.removeItem(`english-dialogue-session-${topic.id}`); } catch { /* ignore */ }
    setTimerDeadline(null);
    setShowFailModal(false);
    setReadFeedback({});
    setReadNotice(null);
    dialogueInitRef.current = null;
    navigate('/english');
  }

  function handleQuizAnswer(questionIndex: number, optionIndex: number) {
    setQuizAnswers((current) => ({ ...current, [questionIndex]: optionIndex }));
    const quizItem = topic?.quizzes[questionIndex];
    const correctIndices = quizItem?.answerIndices && quizItem.answerIndices.length > 0
      ? quizItem.answerIndices
      : [quizItem?.answerIndex ?? -1];
    playFeedbackSound(correctIndices.includes(optionIndex));
  }

  function cleanSentence(value: string): string {
    return value.replace(/^[A-Z]:\s*/, '');
  }

  function formatTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function retryTopic() {
    if (!topic) return;
    const minutes = getTopicTimeLimit(topic);
    if (minutes > 0) {
      sessionStorage.setItem(`english-timer-${topic.id}`, String(Date.now() + minutes * 60 * 1000));
    } else {
      sessionStorage.removeItem(`english-timer-${topic.id}`);
    }
    setReadFeedback({});
    setReadNotice(null);
    setDialogueIndex(0);
    setQuizAnswers({});
    const nextState = resetTopicProgress(progress, topic.id);
    setProgress(nextState);
    setShowFailModal(false);
    try { sessionStorage.removeItem(`english-dialogue-session-${topic.id}`); } catch { /* ignore */ }
    dialogueInitRef.current = null;
    if (minutes > 0) {
      const deadline = Number(sessionStorage.getItem(`english-timer-${topic.id}`));
      setTimerDeadline(deadline);
      setTimerRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    } else {
      setTimerDeadline(null);
      setTimerRemaining(0);
    }
  }

  function exitToHome() {
    if (topic) {
      sessionStorage.removeItem(`english-timer-${topic.id}`);
      try { sessionStorage.removeItem(`english-dialogue-session-${topic.id}`); } catch { /* ignore */ }
      const nextState = resetTopicProgress(progress, topic.id);
      setProgress(nextState);
      }
    setReadFeedback({});
    setReadNotice(null);
    setDialogueIndex(0);
    setQuizAnswers({});
    dialogueInitRef.current = null;
    setTimerDeadline(null);
    setShowFailModal(false);
    navigate('/english');
  }

  function requestStopPractice() {
    setShowExitConfirm(true);
  }

  function cancelExitPractice() {
    setShowExitConfirm(false);
    if (blocker.state === 'blocked') blocker.reset();
  }

  function confirmExitPractice() {
    if (topic) {
      sessionStorage.removeItem(`english-timer-${topic.id}`);
      try { sessionStorage.removeItem(`english-dialogue-session-${topic.id}`); } catch { /* ignore */ }
      const nextState = resetTopicProgress(progress, topic.id);
      setProgress(nextState);
      }
    setReadFeedback({});
    setReadNotice(null);
    setDialogueIndex(0);
    setQuizAnswers({});
    dialogueInitRef.current = null;
    setTimerDeadline(null);
    setShowFailModal(false);
    setShowExitConfirm(false);
    if (blocker.state === 'blocked') {
      setTimeout(() => blocker.proceed(), 0);
      return;
    }
    setTimeout(() => navigate('/english'), 0);
  }

  function applyReadScore(score: number, key?: string, kind: 'vocab' | 'grammar' | 'dialogue' = 'vocab') {
    if (!topic) return;
    const topicIdValue = topic.id;
    const { vocabTerms, grammarExamples, dialogueSentences } = getTopicProgressKeys(topic, synonymWords);
    let nextState = progress;
    if (key && kind === 'vocab') {
      nextState = updateVocabularyScore(nextState, topicIdValue, key, score, vocabTerms, grammarExamples, dialogueSentences);
    } else if (key && kind === 'grammar') {
      nextState = updateGrammarScore(nextState, topicIdValue, key, score, vocabTerms, grammarExamples, dialogueSentences);
    } else if (key && kind === 'dialogue') {
      nextState = updateDialogueScore(nextState, topicIdValue, key, score, vocabTerms, grammarExamples, dialogueSentences);
    } else {
      const current = getTopicProgress(nextState, topicIdValue, vocabTerms, grammarExamples, dialogueSentences);
      const incomplete = vocabTerms.find((item) => !current.vocabulary[item]?.completed)
        ?? grammarExamples.find((item) => !current.grammar[item]?.completed)
        ?? dialogueSentences.find((item) => !current.dialogue[item]?.completed);
      if (incomplete) {
        const isGrammar = grammarExamples.includes(incomplete);
        const isDialogue = dialogueSentences.includes(incomplete);
        if (isDialogue) nextState = updateDialogueScore(nextState, topicIdValue, incomplete, score, vocabTerms, grammarExamples, dialogueSentences);
        else if (isGrammar) nextState = updateGrammarScore(nextState, topicIdValue, incomplete, score, vocabTerms, grammarExamples, dialogueSentences);
        else nextState = updateVocabularyScore(nextState, topicIdValue, incomplete, score, vocabTerms, grammarExamples, dialogueSentences);
      }
    }
    setProgress(nextState);
    playFeedbackSound(score >= PASSING_SCORE);
    if (key && kind === 'dialogue' && score >= PASSING_SCORE) {
      const completedIndex = dialogueSentences.indexOf(key);
      if (completedIndex >= 0) {
        setDialogueIndex((current) => Math.max(current, Math.min(completedIndex + 1, topic.dialogue.length - 1)));
      }
    }
  }

  function recordSpoken(expected: string, transcript: string) {
    setReadFeedback((current) => ({ ...current, [expected]: transcript }));
  }

  function handleReadAloud(target: string, key?: string, kind: 'vocab' | 'grammar' | 'dialogue' = 'vocab') {
    const expected = cleanSentence(target);
    if (!expected) return;
    setReadNotice(null);
    stopSampleAudio();
    const Constructor = getSpeechRecognitionConstructor();
    if (!Constructor) {
      setReadNotice({
        target: expected,
        message: 'Trình duyệt không hỗ trợ nhận diện giọng nói. Hãy dùng Chrome hoặc Edge và cấp quyền micro.',
      });
      return;
    }
    const recognition = new Constructor();
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;
    setIsListening(true);
    let receivedResult = false;
    let hadError = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (!transcript) return;
      receivedResult = true;
      recordSpoken(expected, transcript);
      applyReadScore(scoreText(transcript, expected), key, kind);
    };
    recognition.onerror = (event) => {
      hadError = true;
      setIsListening(false);
      setReadNotice({ target: expected, message: describeSpeechError(event.error) });
    };
    recognition.onend = () => {
      setIsListening(false);
      if (hadError || receivedResult) return;
      setReadNotice({
        target: expected,
        message: 'Không nghe thấy giọng nói. Hãy thử lại và nói to, rõ hơn.',
      });
    };
    playListeningSound();
    window.setTimeout(() => {
      try {
        recognition.start();
      } catch {
        setIsListening(false);
        setReadNotice({ target: expected, message: 'Không bắt đầu được micro. Hãy thử lại.' });
      }
    }, 180);
  }

  if (!context) {
    return <main className="english-today-page"><p>Đang tải chủ đề…</p></main>;
  }

  if (!topic) {
    return (
      <main className="english-today-page">
        <p>Không tìm thấy chủ đề.</p>
        <Link className="english-today-button" to="/english">Quay lại danh sách</Link>
      </main>
    );
  }


  const holidayTheme = getHolidayTheme(topic);

  return (
    <main className={`english-today-page${holidayTheme ? ` holiday-theme holiday-theme-${holidayTheme}` : ''}`} data-holiday-theme={holidayTheme ?? undefined}>
      <div className="english-today-topbar">
        <div className="english-today-crumb">
          English <span aria-hidden="true">/</span> <Link to="/english">Today’s English</Link> <span aria-hidden="true">/</span> <b>{topic.title}</b>
        </div>
        <div className="english-today-tag">Daily English</div>
      </div>

      <section className={`english-today-card english-today-detail${holidayTheme ? ` holiday-theme-detail` : ''}`} style={{ marginTop: 0 }}>
        <div className={`english-today-detail-head${holidayTheme ? ' holiday-theme-banner' : ''}`}>
          <div>
            {holidayTheme && <span className="holiday-theme-label">{holidayTheme === 'tet' ? 'Tết theme' : holidayTheme === 'christmas' ? 'Christmas theme' : holidayTheme === 'new-year' ? 'New Year theme' : holidayTheme === 'valentine' ? 'Valentine theme' : 'Black Friday theme'}</span>}
            <h1 className="english-today-title" style={{ fontSize: 28 }}>{topic.title}</h1>
            <p>{topic.description}</p>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#697382' }}>
              ⏱ {getTopicTimeLimit(topic) === 0 ? 'Không giới hạn thời gian' : `Thời gian: ${getTopicTimeLimit(topic)} phút`}
            </p>
          </div>
          <div className="english-topic-page-actions">
            {holidayTheme && <HolidayDecor theme={holidayTheme} className="holiday-decor-inline" />}
            <Link className="english-today-button ghost" to="/english">Danh sách chủ đề</Link>
          </div>
        </div>
        {timerDeadline && (
          <div ref={timerRef} className="english-topic-timer">
            ⏱ {formatTime(timerRemaining)}
          </div>
        )}

        {topicProgress && (
          <div className="english-today-block">
            <h4>Tiến độ chủ đề</h4>
            <div className="english-today-score">
              <div>
                <strong className={scoreClass(topicProgress.progress)}>{topicProgress.progress}%</strong> (lần làm này) · Nộp bài để lưu nếu cao hơn kết quả cũ.
              </div>
              <div className="english-today-score-bar">
                <i style={{ width: `${topicProgress.progress}%` }} />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <button className="english-today-button" type="button" onClick={handleSubmitTopic}>
                  Nộp bài
                </button>
                <button className="english-today-button ghost" type="button" onClick={handleResetTopic}>
                  Luyện tập lại chủ đề
                </button>
                {timerDeadline && (
                  <button className="english-today-button ghost" type="button" onClick={requestStopPractice}>
                    Dừng luyện tập
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="english-today-block">
          <h4>Từ vựng hôm nay</h4>
          <div className="english-today-list english-today-vocab-grid">
            {topic.vocab.map((item) => {
                const vp = topicProgress?.vocabulary[item.term] ?? { score: 0, completed: false };
                const { word: speakWord, pos: termPos } = splitTermAndPos(item.term);
                const spoken = readFeedback[speakWord];
                const termFeedback = spoken ? getWordFeedback(speakWord, spoken) : null;
                const meanings = splitVocabularyMeanings(item.meaning);
                return (
                  <div className="english-today-item" key={item.term}>
                    <div className="english-vocab-term">
                      <strong>
                        {speakWord.split(/\s+/).map((word, wordIndex) => (
                          <span
                            key={`${item.term}-${wordIndex}`}
                            className={termFeedback
                              ? termFeedback[wordIndex] === 'good'
                                ? 'score-high'
                                : termFeedback[wordIndex] === 'near'
                                  ? 'score-mid'
                                  : 'score-low'
                              : undefined}
                            style={{ marginRight: 4 }}
                          >
                            {word}{' '}
                          </span>
                        ))}
                      </strong>
                      {termPos && <span className="english-term-pos">{termPos}</span>}
                    </div>
                  <div className="english-vocab-pronunciation">{formatIpa(item.pronunciation)}</div>
                  <div className="english-vocab-meanings">
                    {meanings.map((meaning, index) => <div key={`${item.term}-meaning-${index}`}>{meaning}</div>)}
                  </div>
                  <div className="english-vocab-score">
                    Phát âm: <span className={scoreClass(vp.score)}>{vp.score}%</span>
                    {vp.completed ? ' (đạt ngưỡng)' : ' (chưa đạt)'}
                  </div>
                  {item.synonyms && (() => {
                    const blocks = parseVocabNotes(item.synonyms);
                    if (!blocks) {
                      return <span style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#35405a', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{item.synonyms}</span>;
                    }
                    return (
                      <div className="english-vocab-notes">
                        {blocks.map((block, bi) => (
                          <div className="english-vocab-note" key={`${item.term}-note-${bi}`}>
                            {block.label && <div className="english-vocab-note-label">{block.label}</div>}
                            {block.lines.map((line, li) => {
                              const biMatch = line.match(/^\((.+)\)$/);
                              if (biMatch) return <div key={li} className="english-vocab-note-vi">{biMatch[1]}</div>;
                              const syn = line.match(/^(.+?)\s+-\s+(\/.+?\/)\s+-\s+(.+)$/);
                              if (syn) return <div key={li} className="english-vocab-note-syn"><span>{syn[1]}</span> <span className="ipa">{syn[2]}</span> <span>{syn[3]}</span></div>;
                              return <div key={li} className="english-vocab-note-en">{line}</div>;
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className={`english-today-button secondary${isListening ? ' listening' : ''}`}
                      type="button"
                      onClick={() => handleReadAloud(speakWord, item.term, 'vocab')}
                      disabled={isListening || vp.completed}
                    >
                      {vp.completed ? 'Đã đạt' : isListening ? 'Đang nghe…' : vp.score > 0 ? 'Đọc lại' : 'Đọc từ này'}
                    </button>
                    <button className="english-today-button ghost" type="button" onClick={() => speakText(speakWord)} disabled={isListening}>
                      🔊 Nghe mẫu
                    </button>
                    <button className="english-today-button ghost" type="button" onClick={() => speakSlowly(speakWord)} disabled={isListening}>
                      🐢 Chậm
                    </button>
                  </div>
                  {readNotice?.target === speakWord && (
                    <div style={{ marginTop: 8, fontSize: 11, color: '#c0392b', lineHeight: 1.5 }}>
                      {readNotice.message}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {(() => {
          const topicSynonyms = (content.synonyms ?? []).filter((s) => s.topicId === topic.id);
          if (topicSynonyms.length === 0) return null;
          return (
          <div className="english-today-block">
            <h4>Top từ đồng nghĩa</h4>
            <div className="english-synonym-groups">
              {groupSynonyms(topicSynonyms).map((group) => {
                const groupMeaning = group.items[0]?.meaning ?? '';
                const groupKey = `${group.topicId}__${group.groupId}`;
                return (
                  <div className="english-synonym-group" key={groupKey}>
                    <div className="english-synonym-group-title">
                      {group.groupId}. {groupMeaning}
                    </div>
                    <div className="english-synonym-list">
                      {group.items.map((item, index) => {
                        const { word, pos } = splitTermAndPos(item.term);
                        const example = getSynonymExample(item.term);
                        const sp = topicProgress?.vocabulary[word] ?? { score: 0, completed: false };
                        const spoken = readFeedback[word];
                        const feedback = spoken ? getWordFeedback(word, spoken) : null;
                        return (
                          <div className="english-synonym-row" key={`${groupKey}-${index}`}>
                            <div className="english-synonym-main">
                              <div className="english-synonym-term">
                                <strong className={feedback?.[0] === 'missed' ? 'score-low' : undefined}>{word}</strong>
                                {pos && <span className="english-term-pos">{pos}</span>}
                              </div>
                              {item.pronunciation && <div className="english-synonym-ipa">{item.pronunciation}</div>}
                              {example && <div className="english-synonym-example">{example}</div>}
                              <div className="english-synonym-score">
                                Phát âm: <span className={scoreClass(sp.score)}>{sp.score}%</span>
                                {sp.completed ? ' (đạt ngưỡng)' : ' (chưa đạt)'}
                              </div>
                              <div className="english-synonym-actions">
                                <button
                                  className={`english-today-button secondary${isListening ? ' listening' : ''}`}
                                  type="button"
                                  onClick={() => handleReadAloud(word, word, 'vocab')}
                                  disabled={isListening || sp.completed}
                                >
                                  {sp.completed ? 'Đã đạt' : isListening ? 'Đang nghe…' : sp.score > 0 ? 'Đọc lại' : 'Đọc từ này'}
                                </button>
                                <button className="english-today-button ghost" type="button" onClick={() => speakText(word)} disabled={isListening}>
                                  🔊 Nghe mẫu
                                </button>
                                <button className="english-today-button ghost" type="button" onClick={() => speakSlowly(word)} disabled={isListening}>
                                  🐢 Chậm
                                </button>
                              </div>
                              {readNotice?.target === word && (
                                <div className="english-synonym-notice">{readNotice.message}</div>
                              )}
                            </div>
                            <div className="english-synonym-context">{item.context}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          );
        })()}

        <div className="english-today-block">
          <h4>Grammar tương ứng</h4>
          <div className="english-today-list">
            {topic.grammar.map((item, grammarIndex) => {
              const englishExample = stripTranslation(item.example);
              const gp = topicProgress?.grammar[englishExample] ?? { score: 0, completed: false };
              const spoken = readFeedback[englishExample];
              const feedback = spoken ? getWordFeedback(englishExample, spoken) : null;
              return (
                <div className="english-today-item" key={`${item.title ?? 'grammar'}-${grammarIndex}`}>
                  <div className="english-today-grammar-head">
                    <strong>{item.title ?? `Ngữ pháp ${grammarIndex + 1}`}</strong>
                    {item.category && <span className="english-today-grammar-tag">{item.category}</span>}
                  </div>
                  {item.usage && (
                    <div className="english-today-grammar-usage">
                      <span className="usage-label">Khi nào dùng</span>
                      <span>{item.usage}</span>
                    </div>
                  )}
                  <span className="english-today-formula">
                    <span className="formula-label">Công thức</span>
                    {item.formula.split(' · ').map((part) => (
                      <code key={part}>{part}</code>
                    ))}
                  </span>
                  <div className="english-bilingual">
                    <div className="english-bilingual-en">
                      {englishExample.split(/\s+/).map((word, wi) => (
                        <span
                          key={`${englishExample}-${wi}`}
                          className={feedback ? (feedback[wi] === 'good' ? 'score-high' : feedback[wi] === 'near' ? 'score-mid' : 'score-low') : undefined}
                          style={{ marginRight: 4 }}
                        >
                          {word}{' '}
                        </span>
                      ))}
                    </div>
                  </div>
                  {item.pronunciation && (
                    <span style={{ display: 'block', marginTop: 2, color: '#697382', fontSize: 12, fontStyle: 'italic' }}>
                      {formatIpa(item.pronunciation)}
                    </span>
                  )}
                  {(item.meaning ?? splitBilingual(item.example).vi) && (
                    <div className="english-bilingual-vi">{item.meaning ?? splitBilingual(item.example).vi}</div>
                  )}
                  <span style={{ display: 'block', marginTop: 4, color: '#697382', fontSize: 12 }}>
                    Phát âm: <span className={scoreClass(gp.score)}>{gp.score}%</span>
                    {gp.completed ? ' (đạt ngưỡng)' : ' (chưa đạt)'}
                  </span>
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className={`english-today-button secondary${isListening ? ' listening' : ''}`}
                      type="button"
                      onClick={() => handleReadAloud(englishExample, englishExample, 'grammar')}
                      disabled={isListening || gp.completed}
                    >
                      {gp.completed ? 'Đã đạt' : isListening ? 'Đang nghe…' : gp.score > 0 ? 'Đọc lại ví dụ' : 'Đọc ví dụ'}
                    </button>
                    <button className="english-today-button ghost" type="button" onClick={() => speakText(englishExample)} disabled={isListening}>
                      🔊 Nghe mẫu
                    </button>
                    <button className="english-today-button ghost" type="button" onClick={() => speakSlowly(englishExample)} disabled={isListening}>
                      🐢 Chậm
                    </button>
                  </div>

                </div>
              );
            })}
          </div>
        </div>

        <div className="english-today-practice">
          <section className="english-today-card" style={{ padding: 18 }}>
            <h4 style={{ margin: '0 0 10px', fontSize: 13, color: '#394eaa', textTransform: 'uppercase' }}>Trắc nghiệm củng cố</h4>
            <div style={{ display: 'grid', gap: 18 }}>
              {topic.quizzes.map((quizItem, questionIndex) => {
                const answer = quizAnswers[questionIndex];
                const correctIndices = quizItem.answerIndices && quizItem.answerIndices.length > 0
                  ? quizItem.answerIndices
                  : [quizItem.answerIndex];
                const correct = answer !== undefined && correctIndices.includes(answer);
                return (
                  <div key={quizItem.question}>
                    <p className="english-today-quiz-question">{questionIndex + 1}. {quizItem.question}</p>
                    <div className="english-today-options">
                      {quizItem.options.map((option, optionIndex) => (
                        <button
                          key={option}
                          type="button"
                          className={`english-today-option${answer === optionIndex ? (correctIndices.includes(optionIndex) ? ' correct' : ' wrong') : ''}`}
                          onClick={() => handleQuizAnswer(questionIndex, optionIndex)}
                        >
                          {formatQuizOptionLabel(optionIndex)} {option}
                        </button>
                      ))}
                    </div>
                    <div className="english-today-feedback">
                      {answer === undefined ? (
                        'Chọn một đáp án.'
                      ) : correct ? (() => {
                        const parsed = parseQuizExplanation(quizItem.explanation);
                        if (!parsed) return <div style={{ whiteSpace: 'pre-wrap' }}>{quizItem.explanation}</div>;
                        return (
                          <div className="english-quiz-explain">
                            {parsed.correct.length > 0 && (
                              <div className="english-quiz-explain-group is-correct">
                                <div className="english-quiz-explain-title">Lý do đúng</div>
                                {parsed.correct.map((line, i) => <div key={i} className="english-quiz-explain-line">{line}</div>)}
                              </div>
                            )}
                            {parsed.wrong.length > 0 && (
                              <div className="english-quiz-explain-group is-wrong">
                                <div className="english-quiz-explain-title">Lý do sai</div>
                                {parsed.wrong.map((line, i) => <div key={i} className="english-quiz-explain-line">{line}</div>)}
                              </div>
                            )}
                          </div>
                        );
                      })() : (
                        'Chưa đúng. Hãy xem lại và thử lại.'
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="english-today-card" style={{ padding: 18 }}>
            <h4 style={{ margin: '0 0 10px', fontSize: 13, color: '#394eaa', textTransform: 'uppercase' }}>Kiểm tra đoạn hội thoại</h4>
            <p style={{ margin: '0 0 12px', color: '#697382', fontSize: 12 }}>
              Đọc từng tin nhắn. Đạt từ {PASSING_SCORE}% mới mở tin nhắn tiếp theo.
            </p>
            <div style={{ display: 'grid', gap: 10 }}>
              {topic.dialogue.slice(0, dialogueIndex + 1).map((sentence, index) => {
                const englishSentence = stripTranslation(sentence);
                const record = topicProgress?.dialogue[englishSentence] ?? { score: 0, completed: false };
                const isCurrent = index === dialogueIndex;
                const isRight = sentence.startsWith('B:');
                const isLast = index === topic.dialogue.length - 1;
                const messageText = getDialogueSpeechText(sentence);
                const spoken = readFeedback[messageText];
                const messageFeedback = spoken ? getWordFeedback(messageText, spoken) : null;
                return (
                  <div key={sentence} style={{ display: 'flex', justifyContent: isRight ? 'flex-end' : 'flex-start' }}>
                    <div style={{ maxWidth: '88%', padding: '10px 12px', borderRadius: 14, background: isRight ? '#e9edff' : '#fbfaf6', border: '1px solid #e7e5de' }}>
                      <strong style={{ display: 'block', fontSize: 11, color: '#697382' }}>{isRight ? 'B' : 'A'}</strong>
                      <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                        {messageText.split(/\s+/).map((word, wordIndex) => (
                          <span
                            key={`${sentence}-${wordIndex}`}
                            className={messageFeedback
                              ? messageFeedback[wordIndex] === 'good'
                                ? 'score-high'
                                : messageFeedback[wordIndex] === 'near'
                                  ? 'score-mid'
                                  : 'score-low'
                              : undefined}
                            style={{ marginRight: 4 }}
                          >
                            {word}{' '}
                          </span>
                        ))}
                      </div>
                      {splitBilingual(sentence).vi && (
                        <div className="english-bilingual-vi" style={{ marginTop: 4 }}>
                          {splitBilingual(sentence).vi}
                        </div>
                      )}
                      {topic.dialogueGuides?.[sentence] && (
                        <div style={{ marginTop: 6, fontSize: 11, lineHeight: 1.5, color: '#697382' }}>
                          <div>{topic.dialogueGuides[sentence].pronunciation}</div>
                          {record.completed && (
                            <div style={{ color: '#2f7a55' }}>{topic.dialogueGuides[sentence].meaning}</div>
                          )}
                        </div>
                      )}
                      {record.completed && (
                        <div className="score-high" style={{ marginTop: 6, fontSize: 11 }}>Đã đạt {record.score}%</div>
                      )}
                      {!record.completed && isCurrent && (
                        <>
                          <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              className={`english-today-button secondary${isListening ? ' listening' : ''}`}
                              type="button"
                              onClick={() => handleReadAloud(englishSentence, englishSentence, 'dialogue')}
                              disabled={isListening}
                            >
                              {isListening ? 'Đang nghe…' : record.score > 0 ? 'Đọc lại' : 'Đọc tin nhắn'}
                            </button>
                            <button className="english-today-button ghost" type="button" onClick={() => speakText(messageText)} disabled={isListening}>
                              🔊 Nghe mẫu
                            </button>
                            <button className="english-today-button ghost" type="button" onClick={() => speakSlowly(messageText)} disabled={isListening}>
                              🐢 Chậm
                            </button>
                          </div>
                          {readNotice?.target === messageText && (
                            <div style={{ marginTop: 8, fontSize: 11, color: '#c0392b', lineHeight: 1.5 }}>
                              {readNotice.message}
                            </div>
                          )}
                          {record.score > 0 && (
                            <div style={{ marginTop: 6, fontSize: 11 }}>
                              Đọc: <span className={scoreClass(record.score)}>{record.score}%</span>
                            </div>
                          )}
                        </>
                      )}
                      {record.completed && isLast && (
                        <div className="score-high" style={{ marginTop: 6, fontSize: 11 }}>Hoàn thành đoạn hội thoại.</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </section>
      {showFloatingClock && timerDeadline && (
        <div className="english-floating-clock">⏱ {formatTime(timerRemaining)}</div>
      )}
      {showFailModal && (
        <div className="english-timer-modal-backdrop" role="dialog" aria-modal="true">
          <div className="english-timer-modal">
            <h2>Hết giờ!</h2>
            <p>Bạn chưa hoàn thành chủ đề này.</p>
            <div className="english-timer-modal-time">
              Tiến độ hiện tại: <strong>{topicProgress?.progress ?? 0}%</strong>
            </div>
            <p style={{ fontSize: 12, color: '#697382' }}>
              Chọn làm lại để thử lại từ đầu, hoặc thoát về trang chủ.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="english-today-button ghost" type="button" onClick={exitToHome}>
                Về trang chủ
              </button>
              <button className="english-today-button" type="button" onClick={retryTopic}>
                Làm lại
              </button>
            </div>
          </div>
        </div>
      )}
      {(showExitConfirm || blocker.state === 'blocked') && !showFailModal && (
        <div className="english-timer-modal-backdrop" role="dialog" aria-modal="true">
          <div className="english-timer-modal">
            <h2>Thoát luyện tập?</h2>
            <p>Hành động này sẽ thoát luyện tập hiện tại. Nếu chưa nộp bài, kết quả lần làm này sẽ không được lưu (giữ kết quả đã nộp trước đó).</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="english-today-button ghost" type="button" onClick={cancelExitPractice}>
                Ở lại
              </button>
              <button className="english-today-button" type="button" onClick={confirmExitPractice}>
                Thoát luyện tập
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
