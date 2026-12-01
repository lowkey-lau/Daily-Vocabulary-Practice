import {
  FamilyTemplate,
  getFamilyLibraries, getFamilyWords, getFamilyTemplates, getRecordedWords, getFamilyMode,
  setFamilyMode, saveFamilyLibrary, removeFamilyLibrary,
} from '../../services/family-store';
import { selectBook } from '../../services/store';

type LibraryRow = { id: string; title: string; total: number; recorded: number; percent: number };

Page({
  data: { libraries: [] as LibraryRow[], templates: [] as FamilyTemplate[], isRecorder: false },

  onShow() {
    wx.setNavigationBarTitle({ title: '家庭词库管理' });
    this.refresh();
  },

  refresh() {
    const recordedIds = new Set(getRecordedWords().map((word) => word.id));
    this.setData({
      isRecorder: getFamilyMode() === 'record',
      templates: getFamilyTemplates(),
      libraries: getFamilyLibraries().map((book) => {
        const words = getFamilyWords(book.id);
        const recorded = words.filter((word) => recordedIds.has(word.id)).length;
        return { ...book, total: words.length, recorded, percent: words.length ? Math.round(recorded / words.length * 100) : 0 };
      }),
    });
  },

  enterRecorder() { setFamilyMode('record'); this.refresh(); },

  editLibrary(event?: WechatMiniprogram.TouchEvent) {
    if (getFamilyMode() !== 'record') return;
    const id = event?.currentTarget.dataset.id as string | undefined;
    const book = this.data.libraries.find((item) => item.id === id);
    wx.showModal({
      title: book ? '修改词库名称' : '新建家庭词库',
      editable: true, content: book?.title || '', placeholderText: '例如：厨房里的话',
      confirmText: '保存',
      success: (res) => {
        if (!res.confirm) return;
        try {
          const saved = saveFamilyLibrary(res.content || '', book?.id);
          this.refresh();
          if (!book) wx.navigateTo({ url: `/pages/family-words/index?libraryId=${encodeURIComponent(saved.id)}` });
          else wx.showToast({ title: '名称已更新', icon: 'none' });
        } catch (error) { wx.showToast({ title: error instanceof Error ? error.message : '保存失败，请重试', icon: 'none' }); }
      },
    });
  },

  createFromTemplate(event: WechatMiniprogram.TouchEvent) {
    if (getFamilyMode() !== 'record') return;
    const template = this.data.templates.find(
      (item) => item.id === event.currentTarget.dataset.id
    );
    if (!template) return;
    wx.showModal({
      title: '从模板新建词库',
      editable: true,
      content: template.title,
      placeholderText: '给词库起个名字',
      confirmText: '创建',
      success: (res) => {
        if (!res.confirm) return;
        try {
          const saved = saveFamilyLibrary(
            res.content || template.title,
            undefined,
            template.id
          );
          this.refresh();
          wx.navigateTo({
            url: `/pages/family-words/index?libraryId=${encodeURIComponent(saved.id)}`,
          });
        } catch (error) {
          wx.showToast({
            title: error instanceof Error ? error.message : '创建失败，请重试',
            icon: 'none',
          });
        }
      },
    });
  },

  removeLibrary(event: WechatMiniprogram.TouchEvent) {
    if (getFamilyMode() !== 'record') return;
    const book = this.data.libraries.find((item) => item.id === event.currentTarget.dataset.id);
    if (!book) return;
    wx.showModal({
      title: '删除家庭词库',
      content: `删除「${book.title}」及其中 ${book.total} 个词条？${book.recorded ? `已录的 ${book.recorded} 个词、所有音色和旧版本录音也会删除。` : ''}主词书不受影响。`,
      confirmText: '删除', confirmColor: '#DF6747',
      success: (res) => {
        if (!res.confirm) return;
        try { removeFamilyLibrary(book.id); this.refresh(); wx.showToast({ title: '词库已删除', icon: 'none' }); }
        catch (error) { wx.showToast({ title: error instanceof Error ? error.message : '删除失败，请重试', icon: 'none' }); }
      },
    });
  },

  openWords(event: WechatMiniprogram.TouchEvent) {
    wx.navigateTo({ url: `/pages/family-words/index?libraryId=${encodeURIComponent(event.currentTarget.dataset.id)}` });
  },

  startLearning(event: WechatMiniprogram.TouchEvent) {
    const book = this.data.libraries.find((item) => item.id === event.currentTarget.dataset.id);
    if (!book?.recorded) { wx.showToast({ title: '先给这个词库录几个词', icon: 'none' }); return; }
    setFamilyMode('learn'); selectBook('family');
    wx.navigateTo({ url: `/pages/family-practice/index?libraryId=${encodeURIComponent(book.id)}` });
  },
});
