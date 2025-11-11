Page({
  data: { allowed: false, title: '', content: '', images: [], gameId: '' },
  async onLoad() {
    if (!wx.cloud) { 
      wx.setNavigationBarTitle({ title: '功能页面' });
      wx.showToast({ title: '功能预留', icon: 'none' }); 
      setTimeout(()=>wx.navigateBack({}), 300); 
      return; 
    }
    try {
      const db = wx.cloud.database();
      const res = await db.collection('config').doc('app').get();
      const cfg = res.data || {};
      if (!cfg.forumEnabled) {
        wx.setNavigationBarTitle({ title: '功能页面' });
        wx.showToast({ title: '功能预留', icon: 'none' });
        setTimeout(()=>wx.navigateBack({}), 300);
        return;
      } else {
        wx.setNavigationBarTitle({ title: '编辑内容' });
      }
    } catch (e) {
      wx.setNavigationBarTitle({ title: '功能页面' });
      wx.showToast({ title: '功能预留', icon: 'none' });
      setTimeout(()=>wx.navigateBack({}), 300);
      return;
    }
    this.setData({ allowed: true });
  },
  onTitleInput(e) { this.setData({ title: e.detail.value }); },
  onContentInput(e) { this.setData({ content: e.detail.value }); },
  onGameIdInput(e) { this.setData({ gameId: e.detail.value }); },
  chooseImages() {
    wx.chooseImage({ count: 6 - this.data.images.length, sizeType: ['compressed'], success: (res) => {
      const files = res.tempFilePaths || [];
      const images = (this.data.images || []).concat(files).slice(0, 6);
      this.setData({ images });
    }});
  },
  previewImage(e) { const url = e.currentTarget.dataset.url; wx.previewImage({ current: url, urls: this.data.images }); },
  onSubmit() {
    console.log('create:onSubmit tapped');
    try { if (wx.vibrateShort) wx.vibrateShort({ type: 'light' }); } catch (e) {}
    this.submit();
  },
  async submit() {
    wx.showToast({ title: '正在提交...', icon: 'none' });
    if (this._submitting) return;
    this._submitting = true;

    const title = (this.data.title || '').trim();
    const content = (this.data.content || '').trim();
    if (!title) { this._submitting = false; wx.showToast({ title: '请填写标题', icon: 'none' }); return; }
    if (!content) { this._submitting = false; wx.showToast({ title: '请填写正文', icon: 'none' }); return; }
    if (!wx.cloud) { this._submitting = false; wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }

    wx.showLoading({ title: '发布中...' });
    try {
      const fileIDs = [];
      for (const filePath of (this.data.images || [])) {
        const extMatch = /\.\w+$/.exec(filePath);
        const ext = (extMatch && extMatch[0]) || '.jpg';
        const cloudPath = `posts/${Date.now()}-${Math.floor(Math.random()*100000)}${ext}`;
        const up = await wx.cloud.uploadFile({ cloudPath, filePath });
        fileIDs.push(up.fileID);
      }
      const db = wx.cloud.database();
      const gameId = (this.data.gameId || '').trim();
      const res = await db.collection('posts').add({ data: { title, content, gameId, images: fileIDs, createdAt: db.serverDate(), likes: 0, views: 0 } });
      wx.hideLoading();
      // 标记列表需要刷新
      try { wx.setStorageSync('forum_need_refresh', '1'); } catch (e) {}
      wx.showToast({ title: '发布成功', icon: 'success' });
      setTimeout(() => { wx.redirectTo({ url: `/pages/forum/detail/index?id=${res._id}` }); }, 300);
    } catch (err) {
      console.warn('create post error', err);
      wx.hideLoading();
      const msg = (err && err.errMsg) || '';
      if (msg.includes('collection not exists') || msg.includes('not found collection')) {
        wx.showToast({ title: '请先在云数据库创建 posts 集合', icon: 'none' });
      } else {
        wx.showToast({ title: '发布失败', icon: 'none' });
      }
    } finally {
      this._submitting = false;
    }
  }
});
