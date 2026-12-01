import { Word } from '../data/words';
import {
  clearFamilyMode, findFamilyWord, getFamilyLibraries, getFamilyWords,
  removeFamilyCatalogLibrary, removeFamilyCatalogWord, resetFamilyCatalog,
} from './family-catalog';
export {
  FamilyMode, FamilyLibrary, FamilyWord, FamilyTemplate, getFamilyMode, setFamilyMode, clearFamilyMode,
  getFamilyLibraries, getFamilyWords, getFamilyTemplates, findFamilyWord, saveFamilyLibrary, addFamilyWord,
} from './family-catalog';

const STORAGE_KEY = 'family_demo_v5';
const LEGACY_STORAGE_KEY = 'family_demo_v4';
const AUDIO_DIR_NAME = 'family-audio';
const VOICE_A_ID = 'voice-a';
const VOICE_B_ID = 'voice-b';


export type FamilyVoice = {
  id: string;
  label: string;
  status: 'active' | 'hidden';
  isDefault: boolean;
};

export type FamilyRecording = {
  wordId: string;
  voiceId: string;
  localTerm: string;
  audioPath: string;
  duration: number;
  recordedAt: number;
  recordedBy: string;
  version: number;
  status: 'active' | 'archived';
};

export type RecordedWord = {
  id: string;
  term: string;
  meaning: string;
  localTerm: string;
  audioPath: string;
  duration: number;
  recordedAt: number;
  voiceId: string;
  voiceLabel: string;
  voiceCount: number;
};

export type FamilyVoiceOption = {
  voiceId: string;
  label: string;
  audioPath: string;
  localTerm: string;
};

export type FamilyQuestion = {
  wordId: string;
  term: string;
  localTerm: string;
  meaning: string;
  audioPath: string;
  voiceOptions: FamilyVoiceOption[];
  voiceIndex: number;
  voiceCount: number;
  voiceLabel: string;
  options: Array<{ id: string; text: string; correct: boolean }>;
};

type FamilyState = {
  version: number;
  familyName: string;
  hometown: string;
  voices: FamilyVoice[];
  takes: FamilyRecording[];
};

function defaultVoices(): FamilyVoice[] {
  return [
    {
      id: VOICE_A_ID,
      label: '音色 A',
      status: 'active',
      isDefault: true,
    },
    {
      id: VOICE_B_ID,
      label: '音色 B',
      status: 'active',
      isDefault: false,
    },
  ];
}

function defaultState(): FamilyState {
  return {
    version: 5,
    familyName: '我们家的家乡话',
    hometown: '示例家乡',
    voices: defaultVoices(),
    takes: [],
  };
}

function normalizeVoice(value: any, base: FamilyVoice): FamilyVoice {
  if (!value) return base;
  return {
    id: base.id,
    label: value.label || base.label,
    status: value.status === 'hidden' ? 'hidden' : 'active',
    isDefault: Boolean(value.isDefault),
  };
}

function normalizeVoices(values: any): FamilyVoice[] {
  const base = defaultVoices();
  if (!Array.isArray(values) || !values.length) return base;
  return base.map((voice) =>
    normalizeVoice(
      values.find((item: any) => item && item.id === voice.id),
      voice
    )
  );
}

function normalizeTake(value: any): FamilyRecording | null {
  if (!value || !value.wordId || !value.audioPath) return null;
  return {
    wordId: String(value.wordId),
    voiceId: value.voiceId || VOICE_A_ID,
    localTerm: value.localTerm || '',
    audioPath: value.audioPath,
    duration: Math.max(1, Math.round(Number(value.duration) || 1)),
    recordedAt: Number(value.recordedAt) || Date.now(),
    recordedBy: value.recordedBy || '音色 A',
    version: Math.max(1, Number(value.version) || 1),
    status: value.status === 'archived' ? 'archived' : 'active',
  };
}

function loadState(): FamilyState {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (raw && raw.version === 5) {
      return {
        ...defaultState(),
        ...raw,
        voices: normalizeVoices(raw.voices),
        takes: (raw.takes || [])
          .map(normalizeTake)
          .filter((item: FamilyRecording | null): item is FamilyRecording =>
            Boolean(item)
          ),
      };
    }

    const legacy = wx.getStorageSync(LEGACY_STORAGE_KEY);
    if (legacy && legacy.version === 4) {
      const takes = Object.values(legacy.recordings || {})
        .map((item: any) =>
          normalizeTake({
            ...item,
            voiceId: VOICE_A_ID,
            version: 1,
            status: 'active',
          })
        )
        .filter((item): item is FamilyRecording => Boolean(item));
      return {
        ...defaultState(),
        familyName: legacy.familyName || '我们家的家乡话',
        hometown: legacy.hometown || '示例家乡',
        takes,
      };
    }
  } catch (err) {
    // 本地数据损坏时回到初始状态。
  }
  return defaultState();
}

let state = loadState();

function save(): void {
  wx.setStorageSync(STORAGE_KEY, state);
}

function audioDir(): string {
  const base = wx.env && wx.env.USER_DATA_PATH ? wx.env.USER_DATA_PATH : '';
  return base ? `${base}/${AUDIO_DIR_NAME}` : '';
}

function ensureAudioDir(): boolean {
  const dir = audioDir();
  if (!dir) return false;
  const fs = wx.getFileSystemManager();
  try {
    fs.accessSync(dir);
  } catch (err) {
    fs.mkdirSync(dir, true);
  }
  return true;
}

function fileExists(path: string): boolean {
  if (!path) return false;
  try {
    wx.getFileSystemManager().accessSync(path);
    return true;
  } catch (err) {
    return false;
  }
}

export function saveRecordingFile(
  tempFilePath: string,
  wordId: string
): string {
  if (!ensureAudioDir()) {
    throw new Error('本地文件目录不可用');
  }
  const dest = `${audioDir()}/${wordId}-${Date.now()}.mp3`;
  wx.getFileSystemManager().copyFileSync(tempFilePath, dest);
  return dest;
}

export function deleteAudioFile(path: string): void {
  if (!path) return;
  try {
    wx.getFileSystemManager().unlinkSync(path);
  } catch (err) {
    // 文件可能已被清理，忽略。
  }
}

export function getVoices(): FamilyVoice[] {
  return state.voices.filter((voice) => voice.status === 'active');
}

export function getVoiceLabel(voiceId: string): string {
  const voice = state.voices.find((item) => item.id === voiceId);
  return voice ? voice.label : '音色';
}

export function getDefaultVoiceId(): string {
  const active = getVoices();
  const preferred = active.find((voice) => voice.isDefault);
  return preferred ? preferred.id : active[0]?.id || VOICE_A_ID;
}

export function setDefaultVoice(voiceId: string): void {
  if (!getVoices().some((voice) => voice.id === voiceId)) return;
  state.voices = state.voices.map((voice) => ({
    ...voice,
    isDefault: voice.id === voiceId,
  }));
  save();
}

function activeTakesForWord(wordId: string): FamilyRecording[] {
  return state.takes.filter(
    (take) =>
      take.wordId === wordId &&
      take.status === 'active' &&
      fileExists(take.audioPath)
  );
}

export function getRecording(
  wordId: string,
  voiceId?: string
): FamilyRecording | null {
  const takes = activeTakesForWord(wordId);
  if (!takes.length) return null;
  if (voiceId) {
    return (
      takes
        .filter((take) => take.voiceId === voiceId)
        .sort((a, b) => b.version - a.version)[0] || null
    );
  }
  const defaultId = getDefaultVoiceId();
  return (
    takes.find((take) => take.voiceId === defaultId) ||
    takes.slice().sort((a, b) => b.recordedAt - a.recordedAt)[0] ||
    null
  );
}

export function getRecordedWords(libraryId?: string): RecordedWord[] {
  const byWord: Record<string, FamilyRecording[]> = {};
  state.takes
    .filter((take) => take.status === 'active' && fileExists(take.audioPath))
    .forEach((take) => {
      if (!byWord[take.wordId]) byWord[take.wordId] = [];
      byWord[take.wordId].push(take);
    });

  const out: RecordedWord[] = [];
  Object.entries(byWord).forEach(([wordId, takes]) => {
    const word = findFamilyWord(wordId);
    if (!word || (libraryId && word.libraryId !== libraryId)) return;
    const defaultId = getDefaultVoiceId();
    const preferred =
      takes.find((take) => take.voiceId === defaultId) ||
      takes.slice().sort((a, b) => b.recordedAt - a.recordedAt)[0];
    const voiceCount = new Set(takes.map((take) => take.voiceId)).size;
    out.push({
      id: word.id,
      term: word.term,
      meaning: word.meaning,
      localTerm: preferred.localTerm || word.term,
      audioPath: preferred.audioPath,
      duration: preferred.duration,
      recordedAt: preferred.recordedAt,
      voiceId: preferred.voiceId,
      voiceLabel: getVoiceLabel(preferred.voiceId),
      voiceCount,
    });
  });
  return out.sort((a, b) => b.recordedAt - a.recordedAt);
}

export function saveRecording(
  wordId: string,
  localTerm: string,
  audioPath: string,
  duration: number,
  voiceId?: string
): void {
  const targetVoice = voiceId || getDefaultVoiceId();
  const sameVoice = state.takes.filter(
    (take) => take.wordId === wordId && take.voiceId === targetVoice
  );
  const nextVersion =
    sameVoice.reduce((max, take) => Math.max(max, take.version), 0) + 1;
  state.takes = state.takes.map((take) =>
    take.wordId === wordId &&
    take.voiceId === targetVoice &&
    take.status === 'active'
      ? { ...take, status: 'archived' }
      : take
  );
  state.takes.push({
    wordId,
    voiceId: targetVoice,
    localTerm: localTerm.trim(),
    audioPath,
    duration: Math.max(1, Math.round(duration)),
    recordedAt: Date.now(),
    recordedBy: getVoiceLabel(targetVoice),
    version: nextVersion,
    status: 'active',
  });
  save();
}

export function removeRecording(wordId: string, voiceId?: string): void {
  const targets = state.takes.filter(
    (take) =>
      take.wordId === wordId && (!voiceId || take.voiceId === voiceId)
  );
  targets.forEach((take) => deleteAudioFile(take.audioPath));
  state.takes = state.takes.filter(
    (take) =>
      !(take.wordId === wordId && (!voiceId || take.voiceId === voiceId))
  );
  save();
}

export function removeFamilyWord(id: string): void {
  removeFamilyCatalogWord(id);
  removeRecording(id);
}

export function removeFamilyLibrary(id: string): void {
  const ids = new Set(getFamilyWords(id).map((word) => word.id));
  removeFamilyCatalogLibrary(id);
  const targets = state.takes.filter((take) => ids.has(take.wordId));
  state.takes = state.takes.filter((take) => !ids.has(take.wordId));
  save();
  targets.forEach((take) => deleteAudioFile(take.audioPath));
}

export function resetFamily(): void {
  state.takes.forEach((take) => {
    deleteAudioFile(take.audioPath);
  });
  state = defaultState();
  wx.removeStorageSync(STORAGE_KEY);
  wx.removeStorageSync(LEGACY_STORAGE_KEY);
  clearFamilyMode();
  resetFamilyCatalog();
  save();
}

export type FamilyStage = {
  key: string;
  label: string;
  recorded: number;
  total: number;
  percent: number;
};

export function getFamilyOverview(): {
  familyName: string;
  hometown: string;
  recordedCount: number;
  takeCount: number;
  voiceCount: number;
  totalWords: number;
  percent: number;
  recordings: RecordedWord[];
  recent: RecordedWord[];
  hasRecordings: boolean;
  stages: FamilyStage[];
} {
  const words = getFamilyWords();
  const recordings = getRecordedWords();
  const recordedIds = new Set(recordings.map((item) => item.id));
  const activeTakes = state.takes.filter(
    (take) => take.status === 'active' && fileExists(take.audioPath)
  );
  const voiceCount = new Set(activeTakes.map((take) => take.voiceId)).size;
  const stages = getFamilyLibraries().map((book) => {
    const stageWords = words.filter((word) => word.libraryId === book.id);
    const recorded = stageWords.filter((word) =>
      recordedIds.has(word.id)
    ).length;
    return {
      key: book.id,
      label: book.title,
      recorded,
      total: stageWords.length,
      percent: stageWords.length
        ? Math.round((recorded / stageWords.length) * 100)
        : 0,
    };
  });

  return {
    familyName: state.familyName,
    hometown: state.hometown,
    recordedCount: recordings.length,
    takeCount: activeTakes.length,
    voiceCount,
    totalWords: words.length,
    percent: words.length
      ? Math.round((recordings.length / words.length) * 100)
      : 0,
    recordings,
    recent: recordings.slice(0, 3),
    hasRecordings: recordings.length > 0,
    stages,
  };
}

function shuffle<T>(list: T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function isSimilar(a: string, b: string): boolean {
  const x = a.replace(/[（）()；;、，,\s]/g, '');
  const y = b.replace(/[（）()；;、，,\s]/g, '');
  return x === y || x.includes(y) || y.includes(x);
}

export function getFamilyPracticeQuestions(count: number = 5, libraryId?: string): FamilyQuestion[] {
  const words = getFamilyWords();
  const recorded = getRecordedWords(libraryId);
  if (!recorded.length) return [];
  const defaultId = getDefaultVoiceId();
  const recordedTerms: Record<string, string> = {};
  recorded.forEach((item) => {
    recordedTerms[item.id] = item.localTerm;
  });

  return shuffle(recorded)
    .slice(0, count)
    .map((item) => {
      const word = words.find((w) => w.id === item.id);
      if (!word) return null;
      const takes = activeTakesForWord(word.id)
        .slice()
        .sort((a, b) => {
          if (a.voiceId === defaultId) return -1;
          if (b.voiceId === defaultId) return 1;
          return b.recordedAt - a.recordedAt;
        });
      const voiceOptions: FamilyVoiceOption[] = takes.map((take) => ({
        voiceId: take.voiceId,
        label: getVoiceLabel(take.voiceId),
        audioPath: take.audioPath,
        localTerm: take.localTerm || word.term,
      }));
      if (!voiceOptions.length) return null;
      const first = voiceOptions[0];
      const pool = words.filter((w) => w.id !== word.id);
      const optionText = (item: Word): string =>
        item.id === word.id
          ? first.localTerm
          : recordedTerms[item.id] || item.term;
      const usedTexts = new Set([optionText(word)]);
      const distractors: Word[] = [];
      shuffle(pool).forEach((item) => {
        const text = optionText(item);
        if (usedTexts.has(text)) return;
        usedTexts.add(text);
        distractors.push(item);
      });
      const options = shuffle([word, ...distractors.slice(0, 3)]).map(
        (item, index) => ({
          id: `${word.id}-opt-${index}-${item.id}`,
          text: optionText(item),
          correct: item.id === word.id,
        })
      );
      return {
        wordId: word.id,
        term: word.term,
        localTerm: first.localTerm,
        meaning: word.meaning,
        audioPath: first.audioPath,
        voiceOptions,
        voiceIndex: 0,
        voiceCount: voiceOptions.length,
        voiceLabel: first.label,
        options,
      };
    })
    .filter((q): q is FamilyQuestion => Boolean(q));
}

export function getRecordedCount(): number {
  return getRecordedWords().length;
}
