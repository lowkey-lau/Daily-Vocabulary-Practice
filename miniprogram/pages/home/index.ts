import {
  addExtraWords,
  getHome,
  getSelectedBookId,
  getWrongCount,
  selectBook,
} from '../../services/store';
import { getFamilyOverview } from '../../services/family-store';
import {
  getBookSummaries,
  getRecommendedBookId,
} from '../../services/book-service';

let pickerOpened = false;

Page({
  data: {
    todayLabel: '今天',
    bookTitle: '',
    bookSubtitle: '',
    learned: 0,
    mastered: 0,
    totalWords: 0,
    planTotal: 0,
    answered: 0,
    remaining: 0,
    completed: false,
    hasPlan: false,
    progressPercent: 0,
    bookPercent: 0,
    streak: 0,
    remainingNew: 0,
    planNewCount: 0,
    planReviewCount: 0,
    wrongCount: 0,
    familyRecorded: 0,
    familySubtitle: '让长辈录下家里的说法',
    heroMode: 'plan',
    heroBadgeText: '',
    heroNote: '',
    bookId: 'main',
    bookKind: 'main',
    hasSelectedBook: false,
  },

  onShow() {
    if (!pickerOpened) {
      pickerOpened = true;
      if (!getSelectedBookId()) {
        wx.navigateTo({ url: '/pages/book-select/index?first=1' });
      }
    }
    this.refresh();
  },

  refresh() {
    const home = getHome();
    const family = getFamilyOverview();
    const books = getBookSummaries();
    const recommendedId = getRecommendedBookId();
    const book = books.find((item) => item.id === recommendedId) || books[0];
    const isFamily = book.id === 'family';
    const hasSelected = Boolean(getSelectedBookId());
    const familyDone =
      isFamily && book.totalWords > 0 && book.learned >= book.totalWords;

    let heroNote = '';
    if (!hasSelected) {
      heroNote = '先选一本词书：主书看词选义，家庭书听音选词。';
    } else if (isFamily) {
      heroNote = familyDone
        ? '这本家庭词书都听过了，可以再听一遍。'
        : `已听 ${book.learned} / ${book.totalWords} 个，今天再听几个。`;
    } else if (home.completed) {
      heroNote = '今天学完了，明天再来。';
    } else if (home.hasPlan) {
      heroNote = `还剩 ${home.remaining} 个，三分钟就能搞定。`;
    } else {
      heroNote = '这本书学完了，去复习错词吧。';
    }

    const familyHero = isFamily
      ? {
          answered: book.learned,
          planTotal: book.totalWords,
          remaining: Math.max(0, book.totalWords - book.learned),
          progressPercent: book.percent,
          completed: familyDone,
          hasPlan: book.totalWords > 0,
        }
      : {};

    this.setData({
      ...home,
      ...familyHero,
      bookId: book.id,
      bookKind: book.kind,
      bookTitle: book.title,
      bookSubtitle: book.subtitle,
      learned: book.learned,
      totalWords: book.totalWords,
      bookPercent: book.percent,
      heroMode: isFamily ? 'family' : 'plan',
      heroBadgeText: !hasSelected
        ? '先选词书'
        : isFamily
        ? `家庭 · 已录 ${book.totalWords}`
        : `${home.planNewCount} 新 · ${home.planReviewCount} 复习`,
      heroNote,
      wrongCount: getWrongCount(),
      familyRecorded: family.recordedCount,
      familySubtitle: family.recordedCount
        ? `已录 ${family.recordedCount} 个词 · 去听听`
        : '让长辈录下家里的说法',
      hasSelectedBook: hasSelected,
    });
  },

  startPractice() {
    selectBook('main');
    wx.navigateTo({ url: '/pages/practice/index?mode=plan' });
  },

  extraPractice() {
    selectBook('main');
    const added = addExtraWords(3);
    if (!added) {
      wx.showToast({ title: '都学完啦', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/practice/index?mode=plan' });
  },

  goBooks() {
    wx.switchTab({ url: '/pages/books/index' });
  },

  goBookSelect() {
    wx.navigateTo({ url: '/pages/book-select/index' });
  },

  goBookDetail() {
    if (this.data.bookKind === 'family') {
      selectBook('family');
      wx.navigateTo({ url: '/pages/family/index' });
      return;
    }
    selectBook('main');
    wx.navigateTo({ url: '/pages/book-detail/index' });
  },

  goFamilyPractice() {
    if (!this.data.familyRecorded) {
      wx.navigateTo({ url: '/pages/family/index' });
      return;
    }
    selectBook('family');
    wx.navigateTo({ url: '/pages/family-practice/index' });
  },

  goWrong() {
    wx.navigateTo({ url: '/pages/wrongbook/index' });
  },

  goStats() {
    wx.navigateTo({ url: '/pages/stats/index' });
  },

  goFamily() {
    wx.navigateTo({ url: '/pages/family/index' });
  },
});
