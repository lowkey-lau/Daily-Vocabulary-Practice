import { Word } from '../../data/words';
import {
  FamilyVoice,
  getFamilyWords,
  deleteAudioFile,
  getDefaultVoiceId,
  getRecording,
  getVoiceLabel,
  getVoices,
  saveRecording,
  saveRecordingFile,
} from '../../services/family-store';

const MAX_SECONDS = 15;

Page({
  data: {
    word: null as Word | null,
    index: 0,
    total: 0,
    recordedCount: 0,
    progressPercent: 0,
    isRecording: false,
    isPlaying: false,
    hasTake: false,
    pressing: false,
    willCancel: false,
    seconds: 0,
    audioPath: '',
    localTerm: '',
    permissionDenied: false,
    permissionChecked: false,
    permissionGranted: false,
    lastWord: false,
    voices: [] as FamilyVoice[],
    voiceId: '',
    voiceLabel: '',
  },

  words: [] as Word[],
  libraryId: '',
  recorder: null as any,
  audioCtx: null as any,
  timer: null as any,
  recordStartedAt: 0,
  touchStartY: 0,
  touchStartTime: 0,
  holding: false,
  recordingActive: false,
  cancelRecording: false,
  willCancelFlag: false,
  pendingPath: '',
  savedPath: '',
  unloaded: false,
  currentVoiceId: '',
  permissionRequesting: false,

  onLoad(options: Record<string, string>) {
    wx.setNavigationBarTitle({ title: '家庭录音' });
    this.libraryId = options.libraryId || '';
    this.words = getFamilyWords(this.libraryId || undefined);
    if (!this.words.length) {
      wx.showToast({ title: '先给词库添加几个词', icon: 'none' });
      wx.redirectTo({ url: '/pages/family-library/index' });
      return;
    }
    const voices = getVoices();
    const voiceId = getDefaultVoiceId();
    this.currentVoiceId = voiceId;
    this.setData({
      voices,
      voiceId,
      voiceLabel: getVoiceLabel(voiceId),
    });
    this.unloaded = false;
    this.initRecorder();
    this.preparePermission();

    let startIndex = 0;
    if (options.wordId) {
      const found = this.words.findIndex((w) => w.id === options.wordId);
      if (found >= 0) startIndex = found;
    } else {
      const firstUnrecorded = this.words.findIndex(
        (w) => !getRecording(w.id, this.currentVoiceId)
      );
      if (firstUnrecorded >= 0) startIndex = firstUnrecorded;
    }
    this.loadWord(startIndex);
  },

  onShow() {
    if (this.data.permissionChecked) {
      this.preparePermission();
    }
  },

  onHide() {
    this.stopForLifecycle();
  },

  onUnload() {
    this.stopForLifecycle();
    this.unloaded = true;
    this.holding = false;
    this.recordingActive = false;
    this.clearTimer();
    if (this.data.isRecording && this.recorder) {
      try {
        this.recorder.stop();
      } catch (err) {
        // 忽略退出时的停止失败。
      }
    }
    this.stopPlayback();
    if (this.pendingPath && this.pendingPath !== this.savedPath) {
      deleteAudioFile(this.pendingPath);
    }
  },

  stopForLifecycle() {
    if (this.recordingActive || this.data.isRecording) {
      this.recordingActive = false;
      this.holding = false;
      this.cancelRecording = true;
      this.willCancelFlag = false;
      this.clearTimer();
      this.setData({ isRecording: false, pressing: false, willCancel: false });
      if (this.recorder) {
        try {
          this.recorder.stop();
        } catch (err) {
          // 忽略生命周期停止失败。
        }
      }
    }
    this.stopPlayback();
  },

  initRecorder() {
    const recorder = wx.getRecorderManager();
    recorder.onStart(() => {
      this.setData({ isRecording: true });
    });
    recorder.onStop((res: any) => {
      this.handleRecorderStop(res);
    });
    recorder.onError(() => {
      this.recordingActive = false;
      this.clearTimer();
      this.setData({ isRecording: false, pressing: false, willCancel: false });
      wx.showToast({ title: '录音失败，请用真机试试', icon: 'none' });
    });
    this.recorder = recorder;
  },

  preparePermission() {
    wx.getSetting({
      success: (res) => {
        const auth = res.authSetting['scope.record'];
        if (auth === true) {
          this.setData({
            permissionGranted: true,
            permissionDenied: false,
            permissionChecked: true,
          });
          return;
        }
        if (auth === false) {
          this.setData({
            permissionGranted: false,
            permissionDenied: true,
            permissionChecked: true,
          });
          return;
        }
        // 不在页面加载时弹授权框，等用户真正按住录音再请求。
        this.setData({
          permissionGranted: false,
          permissionDenied: false,
          permissionChecked: true,
        });
      },
      fail: () => {
        this.setData({ permissionChecked: true });
      },
    });
  },

  requestPermission() {
    if (this.permissionRequesting) return;
    this.permissionRequesting = true;
    wx.authorize({
      scope: 'scope.record',
      success: () => {
        this.setData({
          permissionGranted: true,
          permissionDenied: false,
          permissionChecked: true,
        });
        wx.showToast({ title: '已授权，请再按住录音', icon: 'none' });
      },
      fail: () => {
        this.setData({
          permissionGranted: false,
          permissionDenied: true,
          permissionChecked: true,
        });
      },
      complete: () => {
        this.permissionRequesting = false;
      },
    });
  },

  openSettings() {
    wx.openSetting({
      success: (res) => {
        if (res.authSetting['scope.record']) {
          this.setData({ permissionGranted: true, permissionDenied: false });
        }
      },
    });
  },

  loadWord(index: number) {
    const word = this.words[index];
    if (!word) return;
    const existing = getRecording(word.id, this.currentVoiceId);
    this.holding = false;
    this.recordingActive = false;
    this.cancelRecording = false;
    this.willCancelFlag = false;
    this.stopPlayback();
    this.savedPath = existing ? existing.audioPath : '';
    this.pendingPath = '';
    this.setData({
      word,
      index,
      total: this.words.length,
      recordedCount: getFamilyWords(this.libraryId || undefined).filter((word) => Boolean(getRecording(word.id))).length,
      progressPercent: Math.round(((index + 1) / this.words.length) * 100),
      isRecording: false,
      isPlaying: false,
      pressing: false,
      willCancel: false,
      hasTake: Boolean(existing),
      seconds: existing ? existing.duration : 0,
      audioPath: existing ? existing.audioPath : '',
      localTerm: existing ? existing.localTerm : '',
      lastWord: index === this.words.length - 1,
    });
  },

  onVoiceChange(event: WechatMiniprogram.TouchEvent) {
    if (this.data.isRecording) return;
    const voiceId = event.currentTarget.dataset.id as string;
    if (!voiceId || voiceId === this.currentVoiceId) return;
    if (this.pendingPath && this.pendingPath !== this.savedPath) {
      wx.showToast({ title: '先保存这段录音', icon: 'none' });
      return;
    }
    this.currentVoiceId = voiceId;
    this.setData({
      voiceId,
      voiceLabel: getVoiceLabel(voiceId),
    });
    this.loadWord(this.data.index);
  },

  startTimer() {
    this.clearTimer();
    this.timer = setInterval(() => {
      const seconds = Math.min(
        MAX_SECONDS,
        Math.floor((Date.now() - this.recordStartedAt) / 1000)
      );
      this.setData({ seconds });
    }, 250);
  },

  clearTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  onTouchStart(event: any) {
    if (this.data.permissionDenied) {
      wx.showModal({
        title: '需要麦克风权限',
        content: '请在设置里打开麦克风权限后再录音。',
        confirmText: '去设置',
        success: (res) => {
          if (res.confirm) this.openSettings();
        },
      });
      return;
    }
    if (!this.data.permissionGranted) {
      this.requestPermission();
      return;
    }
    if (this.recordingActive || this.data.isRecording) return;
    if (!this.data.word || !this.recorder) return;

    const touch = event.touches && event.touches[0];
    this.holding = true;
    this.touchStartY = touch ? touch.clientY : 0;
    this.touchStartTime = Date.now();
    this.willCancelFlag = false;
    this.setData({ pressing: true, willCancel: false });
    this.beginRecording();
  },

  beginRecording() {
    if (!this.holding || this.recordingActive || !this.recorder) return;
    this.stopPlayback();
    if (this.pendingPath && this.pendingPath !== this.savedPath) {
      deleteAudioFile(this.pendingPath);
    }
    this.pendingPath = '';
    this.recordStartedAt = Date.now();
    this.recordingActive = true;
    this.cancelRecording = false;
    this.willCancelFlag = false;
    this.setData({
      isRecording: true,
      isPlaying: false,
      seconds: 0,
      willCancel: false,
    });

    try {
      this.recorder.start({
        duration: MAX_SECONDS * 1000,
        sampleRate: 16000,
        numberOfChannels: 1,
        encodeBitRate: 48000,
        format: 'mp3',
      });
      this.startTimer();
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
    } catch (err) {
      this.recordingActive = false;
      this.clearTimer();
      this.setData({ isRecording: false, pressing: false });
      wx.showToast({ title: '开始录音失败', icon: 'none' });
    }
  },

  onTouchMove(event: any) {
    if (!this.holding || !this.recordingActive) return;
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    const delta = this.touchStartY - touch.clientY;
    if (delta > 60 && !this.willCancelFlag) {
      this.willCancelFlag = true;
      this.setData({ willCancel: true });
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
    } else if (delta < 30 && this.willCancelFlag) {
      this.willCancelFlag = false;
      this.setData({ willCancel: false });
    }
  },

  onTouchEnd() {
    const heldFor = Date.now() - this.touchStartTime;
    this.holding = false;
    this.setData({ pressing: false });

    if (!this.recordingActive) {
      this.setData({ willCancel: false });
      return;
    }

    this.recordingActive = false;
    const cancelled = this.willCancelFlag || heldFor < 200;
    const message = this.willCancelFlag
      ? '已取消'
      : '长按录音，松开结束';
    this.willCancelFlag = false;
    this.setData({ isRecording: false, willCancel: false });

    if (cancelled) {
      this.cancelRecording = true;
      if (this.recorder) this.recorder.stop();
      wx.showToast({ title: message, icon: 'none' });
      return;
    }

    if (this.recorder) this.recorder.stop();
  },

  onTouchCancel() {
    this.holding = false;
    this.setData({ pressing: false, willCancel: false });
    if (this.recordingActive) {
      this.recordingActive = false;
      this.cancelRecording = true;
      this.willCancelFlag = false;
      if (this.recorder) this.recorder.stop();
      wx.showToast({ title: '已取消', icon: 'none' });
    }
  },

  stopRecording() {
    if (!this.recordingActive && !this.data.isRecording) return;
    this.holding = false;
    this.recordingActive = false;
    this.cancelRecording = false;
    this.willCancelFlag = false;
    this.clearTimer();
    this.setData({ isRecording: false, pressing: false, willCancel: false });
    if (this.recorder) {
      try {
        this.recorder.stop();
      } catch (err) {
        wx.showToast({ title: '停止录音失败', icon: 'none' });
      }
    }
  },

  handleRecorderStop(res: any) {
    if (this.unloaded) return;
    this.recordingActive = false;
    this.clearTimer();
    this.setData({ isRecording: false, pressing: false, willCancel: false });

    if (this.holding) {
      this.holding = false;
      wx.showToast({ title: '已录满 15 秒', icon: 'none' });
    }

    const word = this.data.word;
    const tempFilePath = res && res.tempFilePath;
    if (this.cancelRecording) {
      this.cancelRecording = false;
      if (tempFilePath) deleteAudioFile(tempFilePath);
      return;
    }
    if (!word || !tempFilePath) {
      wx.showToast({ title: '没有录到声音，再试一次', icon: 'none' });
      return;
    }

    const duration = Math.min(
      MAX_SECONDS,
      Math.max(
        1,
        Math.round((res.duration || Date.now() - this.recordStartedAt) / 1000)
      )
    );

    let audioPath = '';
    try {
      audioPath = saveRecordingFile(tempFilePath, word.id);
    } catch (err) {
      wx.showToast({ title: '保存录音失败，请重试', icon: 'none' });
      return;
    }

    this.pendingPath = audioPath;
    this.setData({
      audioPath,
      seconds: duration,
      hasTake: true,
      isPlaying: false,
    });
    this.playPath(audioPath);
  },

  playTake() {
    if (!this.data.audioPath || this.data.isRecording) return;
    if (this.data.isPlaying) {
      this.stopPlayback();
      return;
    }
    this.playPath(this.data.audioPath);
  },

  playPath(path: string) {
    this.stopPlayback();
    const ctx = wx.createInnerAudioContext();
    ctx.src = path;
    ctx.obeyMuteSwitch = false;
    ctx.onEnded(() => {
      this.setData({ isPlaying: false });
    });
    ctx.onError(() => {
      this.setData({ isPlaying: false });
      wx.showToast({ title: '播放失败', icon: 'none' });
    });
    ctx.play();
    this.audioCtx = ctx;
    this.setData({ isPlaying: true });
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
    if (this.data.isPlaying) {
      this.setData({ isPlaying: false });
    }
  },

  onLocalTermInput(event: any) {
    this.setData({ localTerm: event.detail.value });
  },

  saveAndNext() {
    const word = this.data.word;
    if (!word || !this.data.hasTake || !this.data.audioPath) {
      wx.showToast({ title: '先录一段', icon: 'none' });
      return;
    }
    saveRecording(
      word.id,
      this.data.localTerm,
      this.data.audioPath,
      this.data.seconds,
      this.currentVoiceId
    );
    this.savedPath = this.data.audioPath;
    this.pendingPath = '';
    this.setData({ recordedCount: getFamilyWords(this.libraryId || undefined).filter((word) => Boolean(getRecording(word.id))).length });
    wx.showToast({ title: '保存好了', icon: 'none' });
    this.goNext();
  },

  goNext() {
    if (this.data.index + 1 >= this.words.length) {
      wx.showModal({
        title: '这一轮过完了',
        content: '可以回家庭主页看看进度，也可以再回来补录。',
        showCancel: false,
        confirmText: '回家庭',
        success: () => {
          wx.navigateBack();
        },
      });
      return;
    }
    this.loadWord(this.data.index + 1);
  },

  skip() {
    if (this.pendingPath && this.pendingPath !== this.savedPath) {
      deleteAudioFile(this.pendingPath);
    }
    this.pendingPath = '';
    this.goNext();
  },

  goBack() {
    wx.navigateBack();
  },
});
