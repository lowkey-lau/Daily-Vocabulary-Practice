import {
  FamilyMode,
  FamilyStage,
  FamilyVoice,
  RecordedWord,
  getDefaultVoiceId,
  getFamilyMode,
  getFamilyLibraries,
  getFamilyOverview,
  getVoices,
  resetFamily,
  setDefaultVoice,
  setFamilyMode,
} from '../../services/family-store';
import { selectBook } from '../../services/store';
import {
  CloudFamilyState,
  CloudFamilyMember,
  createFamily,
  getCloudFamily,
  getInvitePath,
  refreshFamily,
  refreshInvite,
} from '../../services/family-cloud';

Page({
  data: {
    familyName: '',
    hometown: '',
    recordedCount: 0,
    totalWords: 0,
    percent: 0,
    recent: [] as RecordedWord[],
    hasRecordings: false,
    hasLibraries: false,
    stages: [] as FamilyStage[],
    mode: '' as FamilyMode | '',
    hasMode: false,
    primaryLabel: '',
    voices: [] as FamilyVoice[],
    defaultVoiceId: '',
    cloudFamily: null as CloudFamilyState | null,
    familyMembers: [] as Array<CloudFamilyMember & { joinedLabel: string }>,
    membersLoading: false,
    membersError: '',
  },

  onShow() {
    wx.setNavigationBarTitle({ title: '家庭词库' });
    this.refresh();
    this.refreshCloud();
  },

  refresh() {
    const overview = getFamilyOverview();
    const mode = getFamilyMode();
    const hasLibraries = getFamilyLibraries().length > 0;
    let primaryLabel = '';
    if (!hasLibraries) {
      primaryLabel = '先建一本家庭词库';
    } else if (mode === 'record') {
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
      hasLibraries,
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

  updateCloudFamilyView() {
    const family = getCloudFamily();
    this.setData({
      cloudFamily: family,
      familyMembers: (family?.members || []).map((member) => {
        const date = new Date(member.joinedAt);
        const joinedLabel = member.joinedAt > 0 && Number.isFinite(date.getTime())
          ? `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日加入`
          : '加入时间暂缺';
        return { ...member, joinedLabel };
      }),
    });
  },

  async refreshCloud() {
    if (this.data.membersLoading) return;
    this.updateCloudFamilyView();
    this.setData({ membersLoading: true, membersError: '' });
    try {
      await refreshFamily();
      this.updateCloudFamilyView();
    } catch (err) {
      this.setData({ membersError: this.data.familyMembers.length
        ? '暂时无法刷新，以下为上次获取的名单。' : '暂时无法获取成员名单，请刷新重试。' });
    } finally {
      this.setData({ membersLoading: false });
    }
  },

  createFamilyAction() {
    if (this.data.cloudFamily) return;
    wx.showModal({
      title: '创建家庭组',
      editable: true,
      content: this.data.familyName || '我们家的家乡话',
      placeholderText: '例如：我们家的家乡话',
      confirmText: '创建',
      success: async (res) => {
        if (!res.confirm) return;
        const name = (res.content || '').trim();
        if (name.length < 2) {
          wx.showToast({ title: '名称至少 2 个字', icon: 'none' });
          return;
        }
        try {
          wx.showLoading({ title: '创建中' });
          await createFamily(name);
          this.updateCloudFamilyView();
          wx.showToast({ title: '家庭组已创建', icon: 'success' });
        } catch (error) {
          wx.showToast({
            title: error instanceof Error ? error.message : '创建失败',
            icon: 'none',
          });
        } finally {
          wx.hideLoading();
        }
      },
    });
  },

  async refreshInviteAction() {
    try {
      await refreshInvite();
      this.updateCloudFamilyView();
      wx.showToast({ title: '邀请已刷新', icon: 'none' });
    } catch (error) {
      wx.showToast({
        title: error instanceof Error ? error.message : '刷新失败',
        icon: 'none',
      });
    }
  },

  simulateJoin() {
    const path = getInvitePath();
    if (!path) {
      wx.showToast({ title: '先刷新邀请', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: path });
  },

  onShareAppMessage() {
    const family = getCloudFamily();
    const path =
      family && family.inviteToken
        ? `/pages/family-join/index?familyId=${encodeURIComponent(
            family.familyId
          )}&invite=${encodeURIComponent(family.inviteToken)}`
        : '/pages/family/index';
    return {
      title: family
        ? `${family.name} · 一起录家里的说法`
        : '一起建一本家庭口音词书',
      path,
    };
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
    if (!this.data.hasLibraries) {
      this.manageLibraries();
      return;
    }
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
