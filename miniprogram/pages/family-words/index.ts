import {
  FamilyLibrary,
  getFamilyMode, getFamilyLibraries, getFamilyWords, addFamilyWord, removeFamilyWord,
  getRecordedWords,
  removeRecording,
} from '../../services/family-store';

type WordRow = {
  id: string; term: string; meaning: string; localTerm: string;
  audioPath: string; duration: number; voiceCount: number;
  libraryTitle: string; recorded: boolean; custom: boolean;
};

Page({
  data: {
    words: [] as WordRow[],
    libraries: [] as FamilyLibrary[],
    libraryFilters: [] as FamilyLibrary[],
    libraryId: '', libraryIndex: 0, keyword: '', isRecorder: false,
    libraryTitle: '全部家庭词条', showEditor: false, showLibraryMenu: false,
    editorTerm: '', editorMeaning: '', editorBookIndex: 0,
    showEditorLibraryMenu: false,
    count: 0,
    totalWords: 0,
    percent: 0,
    hasRecordings: false,
    playingId: '',
  },

  audioCtx: null as any,

  onLoad(options: Record<string, string>) {
    this.setData({ libraryId: options.libraryId || '' });
  },

  onShow() {
    wx.setNavigationBarTitle({ title: '家庭词库' });
    this.refresh();
  },

  onUnload() {
    this.stopPlayback();
  },

  refresh() {
    const libraries = getFamilyLibraries();
    const isRecorder = getFamilyMode() === 'record';
    const libraryId = libraries.some((book) => book.id === this.data.libraryId) ? this.data.libraryId : '';
    const libraryFilters = [{ id: '', title: '全部词库' }, ...libraries];
    const all = getFamilyWords(libraryId || undefined);
    const recordings = new Map(getRecordedWords().map((word) => [word.id, word]));
    const count = all.filter((word) => recordings.has(word.id)).length;
    const keyword = this.data.keyword.trim();
    const words: WordRow[] = all.map((word) => {
      const take = recordings.get(word.id);
      return {
        id: word.id, term: word.term, meaning: word.meaning, custom: word.custom,
        localTerm: take?.localTerm || word.term, audioPath: take?.audioPath || '',
        duration: take?.duration || 0, voiceCount: take?.voiceCount || 0,
        libraryTitle: libraries.find((book) => book.id === word.libraryId)?.title || '',
        recorded: Boolean(take),
      };
    }).filter((word) => (isRecorder || word.recorded)
      && (!keyword || [word.term, word.localTerm, word.meaning].some((value) => value.includes(keyword))));
    this.setData({
      words, count, libraries, libraryFilters, libraryId, isRecorder,
      libraryIndex: libraryFilters.findIndex((book) => book.id === libraryId),
      libraryTitle: libraries.find((book) => book.id === libraryId)?.title || '全部家庭词条',
      totalWords: all.length, percent: all.length ? Math.round(count / all.length * 100) : 0,
      hasRecordings: count > 0,
    });
  },

  onSearch(event: WechatMiniprogram.Input) {
    this.setData({ keyword: event.detail.value, showLibraryMenu: false });
    this.refresh();
  },

  toggleLibraryMenu() {
    this.setData({ showLibraryMenu: !this.data.showLibraryMenu });
  },

  closeLibraryMenu() {
    if (this.data.showLibraryMenu) this.setData({ showLibraryMenu: false });
  },

  chooseLibrary(event: WechatMiniprogram.TouchEvent) {
    const index = Number(event.currentTarget.dataset.index);
    const book = this.data.libraryFilters[index];
    if (!book) return;
    this.stopPlayback();
    this.setData({ libraryId: book.id, showLibraryMenu: false });
    this.refresh();
  },

  openManager() { wx.navigateTo({ url: '/pages/family-library/index' }); },

  addWord() {
    if (getFamilyMode() !== 'record') return;
    if (!this.data.libraries.length) { this.openManager(); return; }
    const index = this.data.libraries.findIndex((book) => book.id === this.data.libraryId);
    this.setData({
      showLibraryMenu: false,
      showEditor: true,
      showEditorLibraryMenu: false,
      editorTerm: '',
      editorMeaning: '',
      editorBookIndex: Math.max(0, index),
    });
  },
  closeEditor() {
    this.setData({ showEditor: false, showEditorLibraryMenu: false });
  },
  toggleEditorLibraryMenu() {
    this.setData({ showEditorLibraryMenu: !this.data.showEditorLibraryMenu });
  },
  closeEditorLibraryMenu() {
    if (this.data.showEditorLibraryMenu) {
      this.setData({ showEditorLibraryMenu: false });
    }
  },
  inputTerm(event: WechatMiniprogram.Input) { this.setData({ editorTerm: event.detail.value }); },
  inputMeaning(event: WechatMiniprogram.Input) { this.setData({ editorMeaning: event.detail.value }); },
  chooseEditorLibrary(event: WechatMiniprogram.TouchEvent) {
    const index = Number(event.currentTarget.dataset.index);
    if (!Number.isFinite(index)) return;
    this.setData({ editorBookIndex: index, showEditorLibraryMenu: false });
  },
  saveWord() {
    try {
      const book = this.data.libraries[this.data.editorBookIndex];
      if (!book) {
        wx.showToast({ title: '先选一个词库', icon: 'none' });
        return;
      }
      const word = addFamilyWord(book.id, this.data.editorTerm, this.data.editorMeaning);
      this.setData({
        showEditor: false,
        showEditorLibraryMenu: false,
        libraryId: book.id,
        keyword: word.term,
      });
      this.refresh();
      wx.showToast({ title: '已添加，可以录音了', icon: 'none' });
    } catch (error) { wx.showToast({ title: error instanceof Error ? error.message : '保存失败，请重试', icon: 'none' }); }
  },

  play(event: any) {
    const id = event.currentTarget.dataset.id as string;
    const word = this.data.words.find((item) => item.id === id);
    if (!word || !word.audioPath) return;
    if (this.data.playingId === id) {
      this.stopPlayback();
      return;
    }
    this.playPath(word.audioPath, id);
  },

  playPath(path: string, id: string) {
    this.stopPlayback();
    const ctx = wx.createInnerAudioContext();
    ctx.src = path;
    ctx.obeyMuteSwitch = false;
    ctx.onEnded(() => {
      this.setData({ playingId: '' });
    });
    ctx.onError(() => {
      this.setData({ playingId: '' });
      wx.showToast({ title: '播放失败', icon: 'none' });
    });
    ctx.play();
    this.audioCtx = ctx;
    this.setData({ playingId: id });
  },

  stopPlayback() {
    if (this.audioCtx) {
      try {
        this.audioCtx.stop();
        this.audioCtx.destroy();
      } catch (err) {
        // 忽略播放器清理失败。
      }
      this.audioCtx = null;
    }
    if (this.data.playingId) {
      this.setData({ playingId: '' });
    }
  },

  rerecord(event: any) {
    if (getFamilyMode() !== 'record') return;
    const id = event.currentTarget.dataset.id as string;
    wx.navigateTo({
      url: `/pages/family-record/index?wordId=${encodeURIComponent(id)}&libraryId=${encodeURIComponent(this.data.libraryId)}`,
    });
  },

  remove(event: WechatMiniprogram.TouchEvent) {
    if (getFamilyMode() !== 'record') return;
    const id = event.currentTarget.dataset.id as string;
    const word = this.data.words.find((item) => item.id === id);
    if (!word) return;
    wx.showModal({
      title: '删除词条',
      content: `删除「${word.term}」？${word.recorded ? '这个词的所有音色和旧版本语音也会一起删除。' : ''}${word.custom ? '' : '主词书里的内置词不受影响。'}`,
      confirmText: '删除', confirmColor: '#DF6747',
      success: (res) => {
        if (!res.confirm) return;
        try { this.stopPlayback(); removeFamilyWord(id); this.refresh(); wx.showToast({ title: '词条已删除', icon: 'none' }); }
        catch (error) { wx.showToast({ title: error instanceof Error ? error.message : '删除失败，请重试', icon: 'none' }); }
      },
    });
  },

  removeAudio(event: WechatMiniprogram.TouchEvent) {
    if (getFamilyMode() !== 'record') return;
    const id = event.currentTarget.dataset.id as string;
    wx.showModal({ title: '删除语音', content: '删除这个词的所有音色和旧版本语音？词条会保留，可以重新录音。',
      confirmText: '删除', confirmColor: '#DF6747', success: (res) => {
        if (!res.confirm || getFamilyMode() !== 'record') return;
        this.stopPlayback(); removeRecording(id); this.refresh();
      } });
  },

  goRecord() {
    if (getFamilyMode() !== 'record') return;
    wx.navigateTo({ url: `/pages/family-record/index?libraryId=${encodeURIComponent(this.data.libraryId)}` });
  },

  goFamily() {
    wx.navigateBack();
  },
});
