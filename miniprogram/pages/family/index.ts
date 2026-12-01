import {
  FamilyMode,
  FamilyStage,
  FamilyVoice,
  RecordedWord,
  getDefaultVoiceId,
  getFamilyMode,
  getFamilyOverview,
  getVoices,
  resetFamily,
  setDefaultVoice,
  setFamilyMode,
} from '../../services/family-store';
import { selectBook } from '../../services/store';

Page({
  data: {
    familyName: '',
    hometown: '',
    recordedCount: 0,
    totalWords: 0,
    percent: 0,
    recent: [] as RecordedWord[],
    hasRecordings: false,
    stages: [] as FamilyStage[],
    mode: '' as FamilyMode | '',
    hasMode: false,
    primaryLabel: '',
    voices: [] as FamilyVoice[],
    defaultVoiceId: '',
  },

  onShow() {
    wx.setNavigationBarTitle({ title: '家庭词库' });
    this.refresh();
  },

  refresh() {
    const overview = getFamilyOverview();
    const mode = getFamilyMode();
    let primaryLabel = '';
    if (mode === 'record') {
      primaryLabel = overview.hasRecordings ? '继续录音' : '开始录音';
    } else if (mode === 'learn') {
      primaryLabel = overview.hasRecordings
        ? '开始听音选词'
        : '先让长辈录一条';
    }
    this.setData({
      familyName: overview.familyName,
      hometown: overview.hometown,
      recordedCount: overview.recordedCount,
      totalWords: overview.totalWords,
      percent: overview.percent,
      recent: overview.recent,
      hasRecordings: overview.hasRecordings,
      stages: overview.stages,
      mode,
      hasMode: Boolean(mode),
      primaryLabel,
      voices: getVoices(),
      defaultVoiceId: getDefaultVoiceId(),
    });
  },

  chooseDefaultVoice(event: WechatMiniprogram.TouchEvent) {
    const voiceId = event.currentTarget.dataset.id as string;
    if (!voiceId || voiceId === this.data.defaultVoiceId) return;
    setDefaultVoice(voiceId);
    this.refresh();
    wx.showToast({ title: '默认音色已切换', icon: 'none' });
  },

  chooseMode(event: WechatMiniprogram.TouchEvent) {
    const mode = event.currentTarget.dataset.mode as FamilyMode;
    if (mode !== 'record' && mode !== 'learn') return;
    setFamilyMode(mode);
    this.refresh();
  },

  switchMode(event: WechatMiniprogram.TouchEvent) {
    this.chooseMode(event);
  },

  startPrimary() {
    if (this.data.mode === 'record') {
      this.startRecording();
      return;
    }
    if (this.data.mode === 'learn') {
      if (this.data.hasRecordings) {
        this.startPractice();
      } else {
        this.startRecording();
      }
    }
  },

  startRecording() {
    wx.navigateTo({ url: '/pages/family-record/index' });
  },

  manageLibraries() {
    setFamilyMode('record');
    wx.navigateTo({ url: '/pages/family-library/index' });
  },

  openWords() {
    wx.navigateTo({ url: '/pages/family-words/index' });
  },

  startPractice() {
    if (!this.data.hasRecordings) {
      wx.showToast({ title: '先让长辈录几个词', icon: 'none' });
      return;
    }
    setFamilyMode('learn');
    this.setData({ mode: 'learn', hasMode: true });
    selectBook('family');
    wx.navigateTo({ url: '/pages/family-practice/index' });
  },

  resetFamily() {
    wx.showModal({
      title: '清空家庭录音',
      content: '会删除本机所有家庭录音、自建词库和手动词条，并恢复内置词条。主词书学习记录保留。',
      confirmText: '清空',
      confirmColor: '#DF6747',
      success: (res) => {
        if (!res.confirm) return;
        resetFamily();
        this.refresh();
        wx.showToast({ title: '已清空', icon: 'none' });
      },
    });
  },
});
