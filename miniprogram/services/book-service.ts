import {
  getBookDetail,
  getLastStudiedBookId,
  getLearnedCountForIds,
  getSelectedBookId,
} from './store';
import { getFamilyOverview } from './family-store';

export type BookId = 'main' | 'family';
export type BookKind = 'main' | 'family';

export type BookSummary = {
  id: BookId;
  kind: BookKind;
  title: string;
  subtitle: string;
  description: string;
  cover: string;
  totalWords: number;
  learned: number;
  percent: number;
  available: boolean;
  lockedText: string;
  recordedTotal: number;
  isSelected: boolean;
  isRecommended: boolean;
};

function buildBooks(): BookSummary[] {
  const main = getBookDetail();
  const family = getFamilyOverview();
  const familyIds = family.recordings.map((item) => item.id);
  const familyTotal = familyIds.length;
  const familyLearned = getLearnedCountForIds(familyIds);

  return [
    {
      id: 'main',
      kind: 'main',
      title: main.title,
      subtitle: main.subtitle,
      description: main.description,
      cover: '词',
      totalWords: main.totalWords,
      learned: main.learned,
      percent: main.percent,
      available: true,
      lockedText: '',
      recordedTotal: 0,
      isSelected: false,
      isRecommended: false,
    },
    {
      id: 'family',
      kind: 'family',
      title: '家庭口音词书',
      subtitle: familyTotal
        ? `已录 ${familyTotal} 个词 · 听音选词`
        : family.stages.length
        ? '已建家庭词库 · 先录 1 条'
        : '先建家庭词库，再录 1 条',
      description: '长辈按自家口音录词，子孙听音选词。',
      cover: '家',
      totalWords: familyTotal,
      learned: familyLearned,
      percent: familyTotal
        ? Math.round((familyLearned / familyTotal) * 100)
        : 0,
      available: familyTotal > 0,
      lockedText: family.stages.length ? '先录 1 条' : '先建词库',
      recordedTotal: family.totalWords,
      isSelected: false,
      isRecommended: false,
    },
  ];
}

function pickRecommended(books: BookSummary[]): BookId {
  const byId: Record<string, BookSummary | undefined> = {};
  books.forEach((book) => {
    byId[book.id] = book;
  });

  const last = getLastStudiedBookId();
  if (last && byId[last] && byId[last]?.available) {
    return last as BookId;
  }

  const selected = getSelectedBookId();
  if (selected && byId[selected] && byId[selected]?.available) {
    return selected as BookId;
  }

  return 'main';
}

export function getBookSummaries(): BookSummary[] {
  const books = buildBooks();
  const recommended = pickRecommended(books);
  const selected = getSelectedBookId();

  return books.map((book) => ({
    ...book,
    isSelected: book.id === selected && book.available,
    isRecommended: book.id === recommended,
  }));
}

export function getRecommendedBookId(): BookId {
  return pickRecommended(buildBooks());
}

export function getBookSummary(id: BookId): BookSummary | undefined {
  return getBookSummaries().find((book) => book.id === id);
}
