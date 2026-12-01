import { BookSummary, getBookSummaries } from '../../services/book-service';
import { selectBook } from '../../services/store';

Page({
  data: {
    books: [] as BookSummary[],
    first: false,
  },

  onLoad(options: Record<string, string>) {
    wx.setNavigationBarTitle({ title: '选择词书' });
    this.setData({ first: options.first === '1' });
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    this.setData({
      books: getBookSummaries(),
    });
  },

  choose(event: WechatMiniprogram.TouchEvent) {
    const id = event.currentTarget.dataset.id as 'main' | 'family';
    const book = this.data.books.find((item) => item.id === id);
    if (!book) return;
    if (!book.available) {
      this.recordFirst();
      return;
    }
    selectBook(id);
    wx.showToast({ title: '已选择', icon: 'success', duration: 500 });
    setTimeout(() => this.goBack(), 520);
  },

  recordFirst() {
    const family = this.data.books.find((item) => item.id === 'family');
    if (family && family.lockedText === '先建词库') {
      wx.navigateTo({ url: '/pages/family-library/index' });
      return;
    }
    wx.navigateTo({ url: '/pages/family-record/index' });
  },

  useMain() {
    selectBook('main');
    this.goBack();
  },

  goBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({ url: '/pages/home/index' });
      },
    });
  },
});
