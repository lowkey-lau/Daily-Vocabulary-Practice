import { WORDS, Word } from '../data/words';

const STORAGE_KEY = 'family_word_catalog_v1';
const MODE_KEY = 'family_mode_v1';
export type FamilyMode = 'record' | 'learn';
export type FamilyLibrary = { id: string; title: string };
export type FamilyWord = Word & { libraryId: string; custom: boolean };
type CustomWord = Word & { libraryId: string };
type Catalog = { version: 1; libraries: FamilyLibrary[]; customWords: CustomWord[]; removedIds: string[] };

function defaults(): Catalog {
  return {
    version: 1,
    libraries: [
      { id: 'family', title: '家人称呼' },
      { id: 'daily', title: '日常场景' },
      { id: 'basic', title: '基础词汇' },
    ],
    customWords: [],
    removedIds: [],
  };
}

function load(): Catalog {
  try {
    const value = wx.getStorageSync(STORAGE_KEY);
    if (value && value.version === 1 && Array.isArray(value.libraries)
      && Array.isArray(value.customWords) && Array.isArray(value.removedIds)) {
      const ids = new Set<string>();
      const libraries = value.libraries.filter((book: FamilyLibrary) => {
        if (!book || typeof book.id !== 'string' || typeof book.title !== 'string'
          || !book.title.trim() || ids.has(book.id)) return false;
        ids.add(book.id);
        return true;
      });
      return {
        version: 1, libraries,
        customWords: value.customWords.filter((word: CustomWord) => word
          && typeof word.id === 'string' && word.id.startsWith('local-word-')
          && typeof word.term === 'string' && typeof word.meaning === 'string'
          && word.term.trim() && word.meaning.trim() && ids.has(word.libraryId)),
        removedIds: value.removedIds.filter((id: unknown) => typeof id === 'string'),
      };
    }
  } catch (_) { /* 本地缓存不可用时，仍可使用内置词条。 */ }
  return defaults();
}

let catalog = load();

function commit(next: Catalog): void {
  wx.setStorageSync(STORAGE_KEY, next);
  catalog = next;
}

export function getFamilyMode(): FamilyMode | '' {
  try {
    const mode = wx.getStorageSync(MODE_KEY);
    return mode === 'record' || mode === 'learn' ? mode : '';
  } catch (_) { return ''; }
}

export function setFamilyMode(mode: FamilyMode): void { wx.setStorageSync(MODE_KEY, mode); }
export function clearFamilyMode(): void { wx.removeStorageSync(MODE_KEY); }

function requireRecorder(): void {
  if (getFamilyMode() !== 'record') throw new Error('请先切换到家庭录入模式');
}

function requiredText(value: string, label: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new Error(`请填写${label}`);
  if (text.length > max) throw new Error(`${label}最多 ${max} 个字`);
  return text;
}

function localId(kind: string): string {
  return `local-${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getFamilyLibraries(): FamilyLibrary[] {
  return catalog.libraries.map((book) => ({ ...book }));
}

export function getFamilyWords(libraryId?: string): FamilyWord[] {
  const removed = new Set(catalog.removedIds);
  const words: FamilyWord[] = [];
  catalog.libraries.forEach((book) => {
    if (libraryId && book.id !== libraryId) return;
    WORDS.filter((word) => word.stage === book.id && !removed.has(word.id))
      .forEach((word) => words.push({ ...word, stageLabel: book.title, libraryId: book.id, custom: false }));
    catalog.customWords.filter((word) => word.libraryId === book.id)
      .forEach((word) => words.push({ ...word, stageLabel: book.title, custom: true }));
  });
  return words;
}

export function findFamilyWord(id: string): FamilyWord | undefined {
  return getFamilyWords().find((word) => word.id === id);
}

export function saveFamilyLibrary(title: string, id?: string): FamilyLibrary {
  requireRecorder();
  const name = requiredText(title, '词库名称', 24);
  if (id && !catalog.libraries.some((book) => book.id === id)) throw new Error('词库不存在');
  if (catalog.libraries.some((book) => book.id !== id && book.title === name)) throw new Error('已有同名词库');
  const book = { id: id || localId('book'), title: name };
  commit({ ...catalog, libraries: id
    ? catalog.libraries.map((item) => item.id === id ? book : item)
    : [...catalog.libraries, book] });
  return book;
}

export function addFamilyWord(libraryId: string, term: string, meaning: string): FamilyWord {
  requireRecorder();
  const book = catalog.libraries.find((item) => item.id === libraryId);
  if (!book) throw new Error('请先选择或新建词库');
  const name = requiredText(term, '词语', 24);
  const definition = requiredText(meaning, '意思', 120);
  if (getFamilyWords(libraryId).some((word) => word.term === name)) throw new Error('这个词库里已经有这个词了');
  const stage: Word['stage'] = libraryId === 'family' ? 'family' : libraryId === 'basic' ? 'basic' : 'daily';
  const word: CustomWord = {
    id: localId('word'), libraryId, term: name, meaning: definition,
    reading: '', pos: '词语', example: '', exampleMeaning: '', tags: ['家庭录入'],
    stage, stageLabel: book.title,
  };
  commit({ ...catalog, customWords: [...catalog.customWords, word] });
  return { ...word, custom: true };
}

// 删除内置词只影响当前家庭的目录，主词书保留。
export function removeFamilyCatalogWord(id: string): void {
  requireRecorder();
  const word = findFamilyWord(id);
  if (!word) throw new Error('词条不存在');
  commit({ ...catalog,
    customWords: catalog.customWords.filter((item) => item.id !== id),
    removedIds: word.custom ? catalog.removedIds : [...catalog.removedIds, id],
  });
}

export function removeFamilyCatalogLibrary(id: string): void {
  requireRecorder();
  if (!catalog.libraries.some((book) => book.id === id)) throw new Error('词库不存在');
  commit({ ...catalog,
    libraries: catalog.libraries.filter((book) => book.id !== id),
    customWords: catalog.customWords.filter((word) => word.libraryId !== id),
  });
}

export function resetFamilyCatalog(): void {
  wx.removeStorageSync(STORAGE_KEY);
  catalog = defaults();
}
