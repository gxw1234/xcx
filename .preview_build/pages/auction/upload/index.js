Page({
  data: {
    allowed: false,
    name: '',
    price: '',
    imageTempPath: '',
    roleName: '',
    zones: ['一战区', '二战区'],
    zoneIndex: 0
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
        wx.setNavigationBarTitle({ title: '上传内容' });
      }
    } catch (e) {
      wx.setNavigationBarTitle({ title: '功能页面' });
      wx.showToast({ title: '功能预留', icon: 'none' });
      setTimeout(()=>wx.navigateBack({}), 300);
      return;
    }
    this.setData({ allowed: true });
  },
  onNameInput(e) { this.setData({ name: (e.detail && e.detail.value) || '' }); },
  onPriceInput(e) { this.setData({ price: (e.detail && e.detail.value) || '' }); },
  onRoleInput(e) { this.setData({ roleName: (e.detail && e.detail.value) || '' }); },
  onZoneChange(e) { const i = Number((e.detail && e.detail.value) || 0); this.setData({ zoneIndex: isNaN(i) ? 0 : i }); },
  chooseImage() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album','camera'],
      success: (res) => {
        const p = (res.tempFilePaths && res.tempFilePaths[0]) || '';
        if (!p) return;
        this.setData({ imageTempPath: p });
      }
    });
  },
  previewImage(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.previewImage({ current: url, urls: [url] });
  },
  submit() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    const nm = (this.data.name || '').trim();
    const pr = Number(this.data.price);
    const imageTempPath = this.data.imageTempPath;
    const role = (this.data.roleName || '').trim();
    const zone = (this.data.zones && this.data.zones[this.data.zoneIndex]) || '一战区';
    if (!nm) { wx.showToast({ title: '请填写名称', icon: 'none' }); return; }
    if (!(pr > 0)) { wx.showToast({ title: '请输入有效价格', icon: 'none' }); return; }
    if (!imageTempPath) { wx.showToast({ title: '请选择图片', icon: 'none' }); return; }
    if (!role) { wx.showToast({ title: '请填写角色名', icon: 'none' }); return; }

    const extMatch = /\.\w+$/.exec(imageTempPath);
    const ext = (extMatch && extMatch[0]) || '.jpg';
    const d = new Date();
    const pad = (n) => n.toString().padStart(2, '0');
    const folder = `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}`;
    const cloudPath = `auctions/${folder}/${Date.now()}-${Math.floor(Math.random()*100000)}${ext}`;

    wx.showLoading({ title: '上传中...' });
    wx.cloud.uploadFile({ cloudPath, filePath: imageTempPath })
      .then(up => {
        const fileID = up.fileID;
        const db = wx.cloud.database();
        return db.collection('auctions').add({
          data: { name: nm, price: pr, fileID, roleName: role, zone, status: 'active', createdAt: db.serverDate() }
        });
      })
      .then(() => {
        wx.showToast({ title: '发布成功', icon: 'success' });
        setTimeout(() => { wx.navigateBack({}); }, 500);
      })
      .catch(err => { console.warn('auction upload error', err); wx.showToast({ title: '上传失败', icon: 'none' }); })
      .finally(() => wx.hideLoading());
  }
});