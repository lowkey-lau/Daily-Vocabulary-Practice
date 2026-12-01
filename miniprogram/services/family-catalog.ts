import { WORDS, Word } from '../data/words';

const STORAGE_KEY = 'family_word_catalog_v1';
const MODE_KEY = 'family_mode_v1';

export type FamilyMode = 'record' | 'learn';

export type FamilyLibrary = {
  id: string;
  title: string;
  templateId?: string;
};

export type FamilyTemplate = {
  id: string;
  title: string;
  subtitle: string;
  wordCount: number;
};

export type FamilyWord = Word & {
  libraryId: string;
  custom: boolean;
  source: 'template' | 'custom';
};

type StoredWord = Word & {
  libraryId: string;
  source: 'template' | 'custom';
};

type Catalog = {
  version: 2;
  libraries: FamilyLibrary[];
  words: StoredWord[];
};

const TEMPLATE_DEFS = [
  {
    id: 'family',
    title: '家人称呼',
    subtitle: '爸爸妈妈、爷爷奶奶、亲戚称呼',
  },
  {
    id: 'daily',
    title: '日常场景',
    subtitle: '吃饭、睡觉、买菜、出门',
  },
  {
    id: 'basic',
    title: '基础词汇',
    subtitle: '米饭、杯子、手机、医院',
  },
];

function defaults(): Catalog {
  return {
    version: 2,
    libraries: [],
    words: [],
  };
}

function normalizeLibrary(value: any): FamilyLibrary | null {
  if (
    !value ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    !value.title.trim()
  ) {
    return null;
  }
  return {
    id: value.id,
    title: value.title.trim(),
    ...(typeof value.templateId === 'string' && value.templateId
      ? { templateId: value.templateId }
      : {}),
  };
}

function normalizeWord(value: any): StoredWord | null {
  if (
    !value ||
    typeof value.id !== 'string' ||
    typeof value.term !== 'string' ||
    typeof value.meaning !== 'string' ||
    typeof value.libraryId !== 'string' ||
    !value.term.trim() ||
    !value.meaning.trim()
  ) {
    return null;
  }
  return {
    id: value.id,
    term: value.term,
    meaning: value.meaning,
    reading: typeof value.reading === 'string' ? value.reading : '',
    pos: typeof value.pos === 'string' ? value.pos : '词语',
    example: typeof value.example === 'string' ? value.example : '',
    exampleMeaning:
      typeof value.exampleMeaning === 'string' ? value.exampleMeaning : '',
    tags: Array.isArray(value.tags) ? value.tags : [],
    stage: value.stage === 'family' || value.stage === 'basic' ? value.stage : 'daily',
    stageLabel: typeof value.stageLabel === 'string' ? value.stageLabel : '',
    libraryId: value.libraryId,
    source: value.source === 'custom' ? 'custom' : 'template',
  };
}

function loadV2(value: any): Catalog {
  const ids = new Set<string>();
  const libraries = (Array.isArray(value.libraries) ? value.libraries : [])
    .map(normalizeLibrary)
    .filter((book: FamilyLibrary | null): book is FamilyLibrary => Boolean(book))
    .filter((book: FamilyLibrary) => {
      if (ids.has(book.id)) return false;
      ids.add(book.id);
      return true;
    });

  const wordIds = new Set<string>();
  const words = (Array.isArray(value.words) ? value.words : [])
    .map(normalizeWord)
    .filter((word: StoredWord | null): word is StoredWord => Boolean(word))
    .filter((word: StoredWord) => {
      if (!ids.has(word.libraryId) || wordIds.has(word.id)) return false;
      wordIds.add(word.id);
      return true;
    });

  return { version: 2, libraries, words };
}

function migrateV1(value: any): Catalog {
  const libraryIds = new Set<string>();
  const libraries = (Array.isArray(value.libraries) ? value.libraries : [])
    .map(normalizeLibrary)
    .filter((book: FamilyLibrary | null): book is FamilyLibrary => Boolean(book))
    .filter((book: FamilyLibrary) => {
      if (libraryIds.has(book.id)) return false;
      libraryIds.add(book.id);
      return true;
    });

  const removed = new Set(
    Array.isArray(value.removedIds)
      ? value.removedIds.filter((id: unknown) => typeof id === 'string')
      : []
  );
  const words: StoredWord[] = [];
  const wordIds = new Set<string>();

  libraries.forEach((book) => {
    WORDS.filter(
      (word) => word.stage === book.id && !removed.has(word.id)
    ).forEach((word) => {
      if (wordIds.has(word.id)) return;
      wordIds.add(word.id);
      words.push({
        ...word,
        libraryId: book.id,
        source: 'template',
      });
    });
  });

  (Array.isArray(value.customWords) ? value.customWords : []).forEach(
    (value: any) => {
      const word = normalizeWord({ ...value, source: 'custom' });
      if (!word || !libraryIds.has(word.libraryId) || wordIds.has(word.id)) {
        return;
      }
      wordIds.add(word.id);
      words.push(word);
    }
  );

  return { version: 2, libraries, words };
}

function load(): Catalog {
  try {
    const value = wx.getStorageSync(STORAGE_KEY);
    if (value && value.version === 2) {
      return loadV2(value);
    }
    if (value && value.version === 1) {
      return migrateV1(value);
    }
  } catch (err) {
    // 本地缓存不可用时，仍可从模板创建词库。
  }
  return defaults();
}

let catalog = load();
let catalogChangeHandler: ((value: Catalog) => void) | null = null;

function commit(next: Catalog): void {
  wx.setStorageSync(STORAGE_KEY, next);
  catalog = next;
  if (catalogChangeHandler) {
    catalogChangeHandler(exportCatalog());
  }
}

export function setCatalogChangeHandler(
  handler: ((value: Catalog) => void) | null
): void {
  catalogChangeHandler = handler;
}

export function exportCatalog(): Catalog {
  return JSON.parse(JSON.stringify(catalog));
}

export function importCatalog(value: any): void {
  const next = loadV2(value);
  wx.setStorageSync(STORAGE_KEY, next);
  catalog = next;
}

export function getFamilyMode(): FamilyMode | '' {
  try {
    const mode = wx.getStorageSync(MODE_KEY);
    return mode === 'record' || mode === 'learn' ? mode : '';
  } catch (err) {
    return '';
  }
}

export function setFamilyMode(mode: FamilyMode): void {
  wx.setStorageSync(MODE_KEY, mode);
}

export function clearFamilyMode(): void {
  wx.removeStorageSync(MODE_KEY);
}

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

export function getFamilyTemplates(): FamilyTemplate[] {
  return TEMPLATE_DEFS.map((template) => ({
    ...template,
    wordCount: WORDS.filter((word) => word.stage === template.id).length,
  }));
}

export function getFamilyLibraries(): FamilyLibrary[] {
  return catalog.libraries.map((book) => ({ ...book }));
}

export function getFamilyWords(libraryId?: string): FamilyWord[] {
  const words: FamilyWord[] = [];
  catalog.libraries.forEach((book) => {
    if (libraryId && book.id !== libraryId) return;
    catalog.words
      .filter((word) => word.libraryId === book.id)
      .forEach((word) =>
        words.push({
          ...word,
          stageLabel: book.title,
          custom: word.source === 'custom',
        })
      );
  });
  return words;
}

export function findFamilyWord(id: string): FamilyWord | undefined {
  return getFamilyWords().find((word) => word.id === id);
}

export function saveFamilyLibrary(
  title: string,
  id?: string,
  templateId?: string
): FamilyLibrary {
  requireRecorder();
  const name = requiredText(title, '词库名称', 24);
  if (id && !catalog.libraries.some((book) => book.id === id)) {
    throw new Error('词库不存在');
  }
  if (
    catalog.libraries.some(
      (book) => book.id !== id && book.title === name
    )
  ) {
    throw new Error('已有同名词库');
  }

  if (id) {
    const book = { ...catalog.libraries.find((item) => item.id === id)!, title: name };
    commit({
      ...catalog,
      libraries: catalog.libraries.map((item) => (item.id === id ? book : item)),
    });
    return book;
  }

  const template = templateId
    ? TEMPLATE_DEFS.find((item) => item.id === templateId)
    : undefined;
  if (templateId && !template) throw new Error('模板不存在');

  const book: FamilyLibrary = {
    id: localId('book'),
    title: name,
    ...(template ? { templateId: template.id } : {}),
  };
  const copiedWords: StoredWord[] = template
    ? WORDS.filter((word) => word.stage === template.id).map((word, index) => ({
        ...word,
        id: `${book.id}-w-${index + 1}`,
        libraryId: book.id,
        source: 'template',
      }))
    : [];

  commit({
    ...catalog,
    libraries: [...catalog.libraries, book],
    words: [...catalog.words, ...copiedWords],
  });
  return book;
}

export function addFamilyWord(
  libraryId: string,
  term: string,
  meaning: string
): FamilyWord {
  requireRecorder();
  const book = catalog.libraries.find((item) => item.id === libraryId);
  if (!book) throw new Error('请先选择或新建词库');
  const name = requiredText(term, '词语', 24);
  const definition = requiredText(meaning, '意思', 120);
  if (getFamilyWords(libraryId).some((word) => word.term === name)) {
    throw new Error('这个词库里已经有这个词了');
  }
  const stage: Word['stage'] =
    libraryId === 'family'
      ? 'family'
      : libraryId === 'basic'
      ? 'basic'
      : 'daily';
  const word: StoredWord = {
    id: localId('word'),
    libraryId,
    term: name,
    meaning: definition,
    reading: '',
    pos: '词语',
    example: '',
    exampleMeaning: '',
    tags: ['家庭录入'],
    stage,
    stageLabel: book.title,
    source: 'custom',
  };
  commit({ ...catalog, words: [...catalog.words, word] });
  return { ...word, custom: true };
}

export function removeFamilyCatalogWord(id: string): void {
  requireRecorder();
  if (!catalog.words.some((word) => word.id === id)) {
    throw new Error('词条不存在');
  }
  commit({
    ...catalog,
    words: catalog.words.filter((word) => word.id !== id),
  });
}

export function removeFamilyCatalogLibrary(id: string): void {
  requireRecorder();
  if (!catalog.libraries.some((book) => book.id === id)) {
    throw new Error('词库不存在');
  }
  commit({
    ...catalog,
    libraries: catalog.libraries.filter((book) => book.id !== id),
    words: catalog.words.filter((word) => word.libraryId !== id),
  });
}

export function resetFamilyCatalog(): void {
  wx.removeStorageSync(STORAGE_KEY);
  catalog = defaults();
}
