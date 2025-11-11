Page({
  data: {
    allowed: false,
    gameName: '',
    coins: '',
    ingots: '',
    rebirth: '',
    cultivate: '',
    heroPath: '',
    price: '',
    zones: ['一战区', '二战区'],
    zoneIndex: 0,
    images: [],
    list: [],
    loading: false
  },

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
        wx.setNavigationBarTitle({ title: '信息管理' });
      }
    } catch (e) {
      wx.setNavigationBarTitle({ title: '功能页面' });
      wx.showToast({ title: '功能预留', icon: 'none' });
      setTimeout(()=>wx.navigateBack({}), 300);
      return;
    }
    this.setData({ allowed: true });
    this.refresh(); 
  },

  // 输入处理
  onGameNameInput(e) { this.setData({ gameName: (e.detail && e.detail.value) || '' }); },
  onCoinsInput(e) { this.setData({ coins: (e.detail && e.detail.value) || '' }); },
  onIngotsInput(e) { this.setData({ ingots: (e.detail && e.detail.value) || '' }); },
  onRebirthInput(e) { this.setData({ rebirth: (e.detail && e.detail.value) || '' }); },
  onCultivateInput(e) { this.setData({ cultivate: (e.detail && e.detail.value) || '' }); },
  onHeroPathInput(e) { this.setData({ heroPath: (e.detail && e.detail.value) || '' }); },
  onPriceInput(e) { this.setData({ price: (e.detail && e.detail.value) || '' }); },
  onZoneChange(e) { const i = Number((e.detail && e.detail.value) || 0); this.setData({ zoneIndex: isNaN(i) ? 0 : i }); },

  // 选择与预览图片（多图）
  chooseImages() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    const remain = 9 - (this.data.images || []).length;
    if (remain <= 0) { wx.showToast({ title: '最多9张图片', icon: 'none' }); return; }
    wx.chooseImage({
      count: remain,
      sizeType: ['compressed'],
      sourceType: ['album','camera'],
      success: (res) => {
        const files = res.tempFilePaths || [];
        const imgs = (this.data.images || []).concat(files).slice(0, 9);
        this.setData({ images: imgs });
      }
    });
  },
  previewImage(e) {
    const url = e.currentTarget.dataset.url;
    const urls = (this.data.images && this.data.images.length) ? this.data.images : [url];
    if (!url) return;
    wx.previewImage({ current: url, urls });
  },

  // 提交发布
  async onSubmit() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    const gameName = (this.data.gameName || '').trim();
    const price = Number(this.data.price);
    const coins = Number(this.data.coins || 0);
    const ingots = Number(this.data.ingots || 0);
    const rebirth = Number(this.data.rebirth || 0);
    const cultivate = Number(this.data.cultivate || 0);
    const heroPath = Number(this.data.heroPath || 0);
    const zone = (this.data.zones && this.data.zones[this.data.zoneIndex]) || '一战区';
    const localImages = this.data.images || [];

    if (!gameName) { wx.showToast({ title: '请填写游戏名称', icon: 'none' }); return; }
    if (!(price > 0)) { wx.showToast({ title: '请输入有效价格', icon: 'none' }); return; }
    if (!localImages.length) { wx.showToast({ title: '请至少选择一张图片', icon: 'none' }); return; }

    wx.showLoading({ title: '上传中...' });
    try {
      // 批量上传图片
      const d = new Date();
      const pad = (n) => n.toString().padStart(2, '0');
      const folder = `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}`;
      const uploads = [];
      for (const filePath of localImages) {
        const extMatch = /\.(\w+)$/.exec(filePath);
        const ext = (extMatch && ('.' + extMatch[1])) || '.jpg';
        const cloudPath = `account_transactions/${folder}/${Date.now()}-${Math.floor(Math.random()*100000)}${ext}`;
        uploads.push(wx.cloud.uploadFile({ cloudPath, filePath }));
      }
      const upResults = await Promise.all(uploads);
      const fileIDs = upResults.map(r => r.fileID).filter(Boolean);

      const db = wx.cloud.database();
      await db.collection('account_transactions').add({
        data: {
          gameName, coins, ingots, rebirth, cultivate, heroPath,
          price, zone,
          images: fileIDs,
          status: 'active',
          createdAt: db.serverDate()
        }
      });
      wx.showToast({ title: '发布成功', icon: 'success' });
      try { wx.setStorageSync('account_need_refresh', '1'); } catch (e) {}
      setTimeout(() => { wx.navigateBack({}); }, 500);
    } catch (err) {
      console.warn('account transaction submit error', err);
      wx.showToast({ title: '上传失败', icon: 'none' });
    } finally {
      wx.hideLoading();
    }
  },

  // 列表加载
  async refresh() {
    if (!wx.cloud) return;
    this.setData({ loading: true });
    const db = wx.cloud.database();
    try {
      const res = await db.collection('account_transactions')
        .where({ status: 'active' })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      const rows = res.data || [];
      const allIds = [];
      rows.forEach(it => (it.images || []).forEach(id => allIds.push(id)));
      let urlMap = {};
      if (allIds.length) {
        const unique = Array.from(new Set(allIds));
        const r = await wx.cloud.getTempFileURL({ fileList: unique });
        (r.fileList || []).forEach(it => { urlMap[it.fileID] = it.tempFileURL || it.fileID; });
      }
      const format = (ts) => {
        if (!ts) return '';
        const d = new Date(ts.getTime ? ts.getTime() : ts);
        const p = (n) => n.toString().padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
      };
      const list = rows.map(it => ({
        ...it,
        images: (it.images || []).map(id => urlMap[id] || id),
        createdAtText: it.createdAt ? format(it.createdAt) : ''
      }));
      this.setData({ list });
    } catch (err) {
      console.warn('load account transactions error', err);
      wx.showToast({ title: '读取失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  }
});