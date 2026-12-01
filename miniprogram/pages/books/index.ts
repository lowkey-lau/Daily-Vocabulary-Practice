import { setFamilyMode } from '../../services/family-store';
import { BOOK, UPCOMING_BOOKS } from '../../data/words';
import { getBookDetail, selectBook } from '../../services/store';
import {
  BookSummary,
  getBookSummaries,
} from '../../services/book-service';

Page({
  data: {
    book: {
      title: BOOK.title,
      subtitle: BOOK.subtitle,
      description: BOOK.description,
    },
    family: null as BookSummary | null,
    upcoming: UPCOMING_BOOKS,
    learned: 0,
    totalWords: 0,
    percent: 0,
    mastered: 0,
    hasProgress: false,
  },

  onShow() {
    wx.setNavigationBarTitle({ title: '词书' });
    this.refresh();
  },

  refresh() {
    const detail = getBookDetail();
    const family =
      getBookSummaries().find((item) => item.id === 'family') || null;
    this.setData({
      learned: detail.learned,
      totalWords: detail.totalWords,
      percent: detail.percent,
      mastered: detail.mastered,
      hasProgress: detail.learned > 0,
      family,
    });
  },

  openBook() {
    selectBook('main');
    wx.navigateTo({ url: '/pages/book-detail/index' });
  },

  start() {
    selectBook('main');
    wx.navigateTo({ url: '/pages/practice/index?mode=plan' });
  },

  openFamily() {
    if (!this.data.family || !this.data.family.available) {
      this.recordFirst();
      return;
    }
    selectBook('family');
    wx.navigateTo({ url: '/pages/family/index' });
  },

  startFamily() {
    if (!this.data.family || !this.data.family.available) {
      this.recordFirst();
      return;
    }
    selectBook('family');
    wx.navigateTo({ url: '/pages/family-practice/index' });
  },

  recordFirst() {
    if (this.data.family && this.data.family.lockedText === '先建词库') {
      wx.navigateTo({ url: '/pages/family-library/index' });
      return;
    }
    wx.navigateTo({ url: '/pages/family-record/index' });
  },

  manageLibraries() {
    setFamilyMode('record');
    wx.navigateTo({ url: '/pages/family-library/index' });
  },

  showComing() {
    wx.showToast({ title: '更多词书筹备中', icon: 'none' });
  },
});
