import { joinFamily } from '../../services/family-cloud';
import { getFamilyLibraries } from '../../services/family-store';

Page({
  data: {
    status: 'joining' as 'joining' | 'success' | 'error',
    message: '正在加入家庭组…',
    familyName: '',
  },

  familyId: '',
  invite: '',

  onLoad(options: Record<string, string>) {
    wx.setNavigationBarTitle({ title: '加入家庭组' });
    this.familyId = options.familyId || '';
    this.invite = options.invite || '';
    if (!this.familyId || !this.invite) {
      this.setData({
        status: 'error',
        message: '邀请链接不完整，请让家人重新分享。',
      });
      return;
    }
    if (getFamilyLibraries().length) {
      wx.showModal({
        title: '加入家庭组',
        content: '加入后会以家庭共享词库为准，本机现有家庭词库会被替换；本机录音不会上传。',
        confirmText: '加入',
        success: (res) => {
          if (res.confirm) this.doJoin();
          else this.setData({ status: 'error', message: '已取消加入。' });
        },
      });
      return;
    }
    this.doJoin();
  },

  async doJoin() {
    this.setData({ status: 'joining', message: '正在加入家庭组…' });
    try {
      const family = await joinFamily(this.familyId, this.invite);
      this.setData({
        status: 'success',
        familyName: family.name,
        message: `已加入「${family.name}」`,
      });
      setTimeout(() => {
        wx.redirectTo({ url: '/pages/family/index' });
      }, 800);
    } catch (error) {
      this.setData({
        status: 'error',
        message: error instanceof Error ? error.message : '加入失败，请重试',
      });
    }
  },

  retry() {
    this.doJoin();
  },

  goFamily() {
    wx.redirectTo({ url: '/pages/family/index' });
  },
});
