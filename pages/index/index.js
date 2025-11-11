const VIDEO_FILE_ID = 'cloud://cloud1-5g4f1yzs8d3e5db6.636c-cloud1-5g4f1yzs8d3e5db6-1385401387/video.mp4';

Page({
  data: {
    currentTab: 'notice',
    serviceWeChat: '客服微信：nbcq2025',
    events: [],
    myRegs: [],
    galleryImages: [],
    galleryVideo: '',
    todayOpenCount: 0,
    auctions: [],
    cloudImages: [],
    loadingAuctions: false,
    // 账号交易（首页展示）
    accountTx: [],
    loadingAccountTx: false,
    isAdmin: false,
    adminInput: '',
    // 远程配置
    config: { forumEnabled: false }
  },
  // 切换标签
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ currentTab: tab });
    // 只有在 forumEnabled 为 true 时才加载数据库数据
    if (this.data.config && this.data.config.forumEnabled) {
      if (tab === 'server') { this.loadAccountTransactions(); }
      if (tab === 'auction') { this.loadAuctions(); }
    }
    if (wx && wx.vibrateShort) { try { wx.vibrateShort({ type: 'light' }); } catch (err) {} }
  },
  // 简单管理员登录（本地，非持久化）
  onAdminInput(e) { this.setData({ adminInput: (e.detail && e.detail.value) || '' }); },
  loginAdmin() {
    const pwd = (this.data.adminInput || '').trim();
    if (!pwd) {
      wx.showToast({ title: '请输入密码', icon: 'none' });
      return;
    }
    if (!wx.cloud) {
      wx.showToast({ title: '云开发未开启', icon: 'none' });
      return;
    }
    
    wx.showLoading({ title: '验证中...' });
    const db = wx.cloud.database();
    
    console.log('开始验证管理员密码:', pwd);
    
    db.collection('Management').doc('dlzh').get()
      .then(res => {
        console.log('数据库查询结果:', res);
        
        if (!res.data) {
          console.warn('未找到管理员数据');
          wx.showToast({ title: '管理员数据不存在', icon: 'none' });
          return;
        }
        
        const adminData = res.data;
        const correctPassword = adminData.dl;
        
        console.log('数据库中的密码:', correctPassword);
        console.log('用户输入的密码:', pwd);
        
        const ok = pwd === String(correctPassword);
        
        console.log('密码验证结果:', ok);
        
        this.setData({ isAdmin: ok });
        try { const app = getApp(); if (app && app.globalData) app.globalData.isAdmin = ok; } catch (e) {}
        wx.showToast({ title: ok ? '登录成功' : '密码错误', icon: ok ? 'success' : 'none' });
      })
      .catch(err => {
        console.error('Admin login error:', err);
        wx.showToast({ title: '验证失败: ' + (err.errMsg || err.message || '未知错误'), icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
      });
  },
  // 每次进入页面默认未登录管理员
  loadAdmin() { this.setData({ isAdmin: false }); },
  // 跳转上传页面
  goAuctionUpload() { wx.navigateTo({ url: '/pages/auction/upload/index' }); },
  goAccountUpload() { wx.navigateTo({ url: '/pages/Account/Transaction/index' }); },
  // 云端读取账号交易列表（首页展示）
  loadAccountTransactions() {
    if (!wx.cloud) { return; }
    // 检查 forumEnabled 配置，如果为false则不加载数据库数据
    if (!this.data.config || !this.data.config.forumEnabled) {
      return;
    }
    this.setData({ loadingAccountTx: true });
    const db = wx.cloud.database();
    db.collection('account_transactions')
      .where({ status: db.command.in(['active', 'sold']) })
      .orderBy('createdAt','desc')
      .limit(50)
      .get()
      .then(async res => {
        const rows = res.data || [];
        const all = rows.map(it => ({
          id: it._id,
          gameName: it.gameName,
          price: it.price,
          zone: it.zone || '',
          coins: it.coins || 0,
          ingots: it.ingots || 0,
          rebirth: it.rebirth || 0,
          cultivate: it.cultivate || 0,
          heroPath: it.heroPath || 0,
          images: it.images || [],
          createdAt: it.createdAt,
          status: it.status || 'active'
        }));
        const fileIDs = Array.from(new Set(all.flatMap(it => it.images))).filter(Boolean);
        let map = {};
        if (fileIDs.length) {
          const r = await wx.cloud.getTempFileURL({ fileList: fileIDs });
          (r.fileList || []).forEach(it => { map[it.fileID] = it.tempFileURL || it.fileID; });
        }
        const list = all.map(it => {
          const createdAtMs = (it.createdAt && (it.createdAt.getTime ? it.createdAt.getTime() : new Date(it.createdAt).getTime())) || 0;
          const endTime = createdAtMs ? (createdAtMs + 168 * 3600 * 1000) : 0;
          return {
            ...it,
            cover: (it.images && it.images.length ? (map[it.images[0]] || it.images[0]) : ''),
            gallery: (it.images || []).map(fid => map[fid] || fid),
            endTime,
            status: it.status || 'active'
          };
        });
        this.setData({ accountTx: list });
      })
      .catch(err => { console.warn('loadAccountTransactions error', err); wx.showToast({ title: '读取失败', icon: 'none' }); })
      .finally(() => { this.setData({ loadingAccountTx: false }); });
  },

  // 云端读取拍卖列表
  loadAuctions() {
    if (!wx.cloud) { return; }
    // 检查 forumEnabled 配置，如果为false则不加载数据库数据
    if (!this.data.config || !this.data.config.forumEnabled) {
      return;
    }
    this.setData({ loadingAuctions: true });
    const db = wx.cloud.database();
    db.collection('auctions')
      .where({ status: db.command.in(['active', 'sold']) })
      .orderBy('createdAt','desc')
      .limit(50)
      .get()
      .then(res => {
        const list = res.data || [];
        const fileIDs = list.map(it => it.fileID).filter(Boolean);
        if (!fileIDs.length) { this.setData({ auctions: [] }); return; }
        return wx.cloud.getTempFileURL({ fileList: fileIDs }).then(r => {
          const map = {}; (r.fileList || []).forEach(it => { map[it.fileID] = it.tempFileURL || it.fileID; });
          const now = Date.now();
          const all = list.map(it => {
            const createdAtMs = (it.createdAt && (it.createdAt.getTime ? it.createdAt.getTime() : new Date(it.createdAt).getTime())) || 0;
            const endTime = createdAtMs ? (createdAtMs + 168 * 3600 * 1000) : 0;
            return {
              id: it._id,
              name: it.name,
              price: it.price,
              image: map[it.fileID] || it.fileID,
              createdAt: it.createdAt,
              endTime,
              roleName: it.roleName || '',
              zone: it.zone || '',
              status: it.status || 'active'
            };
          });
          const active = all.filter(it => !it.endTime || it.endTime > now);
          const expired = all.filter(it => it.endTime && it.endTime <= now);
          this.setData({ auctions: active });
          if (expired.length) { this.deleteAuctionsByIds(expired.map(x => x.id)); }
        });
      })
      .catch(err => { console.warn('loadAuctions error', err); wx.showToast({ title: '读取失败', icon: 'none' }); })
      .finally(() => { this.setData({ loadingAuctions: false }); });
  },
  // 复制客服微信
  copyWeChat() {
    const text = this.data.serviceWeChat;
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制客服微信', icon: 'success' })
    });
  },
  // 提交反馈
  onSubmitFeedback(e) {
    const content = (e.detail.value && e.detail.value.content || '').trim();
    if (!content) {
      wx.showToast({ title: '请填写反馈内容', icon: 'none' });
      return;
    }
    wx.showToast({ title: '已提交', icon: 'success' });
  },
  // 报名活动（本地持久化）
  signup(e) {
    const id = e.currentTarget.dataset.id;
    const ev = this.data.events.find(x => x.id === id);
    if (!ev) return;
    const now = Date.now();
    const reg = { id: ev.id, title: ev.title, applyTime: now, applyTimeText: this.formatTime(now) };
    const exists = this.data.myRegs.some(x => x.id === ev.id);
    const myRegs = exists ? this.data.myRegs : [reg, ...this.data.myRegs];
    this.setData({ myRegs });
    try { wx.setStorageSync('myRegs', myRegs); } catch (e) {}
    wx.showToast({ title: '报名成功', icon: 'success' });
  },
  // 预览图片
  previewImage(e) {
    const url = e.currentTarget.dataset.url;
    const inLocal = (this.data.galleryImages || []).includes(url);
    const urls = inLocal ? this.data.galleryImages : [url];
    wx.previewImage({ current: url, urls });
  },
  // 复制任意文本
  copyText(e) {
    const text = e.currentTarget.dataset.text || '';
    if (!text) { wx.showToast({ title: '内容为空', icon: 'none' }); return; }
    wx.setClipboardData({ data: text, success: () => wx.showToast({ title: '已复制', icon: 'success' }) });
  },
  // 预览单张图片（用于二维码）
  previewSingleImage(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.previewImage({ current: url, urls: [url] });
  },
  // 保存图片到相册（处理本地打包图片与远程图片）
  saveImage(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    const save = (filePath) => {
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
        fail: (err) => {
          if (err.errMsg && err.errMsg.includes('auth deny')) {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中开启“保存到相册”权限后重试',
              confirmText: '去设置',
              success: (res) => { if (res.confirm) wx.openSetting({}); }
            });
          } else {
            wx.showToast({ title: '保存失败', icon: 'none' });
          }
        }
      });
    };
    if (url.startsWith('http')) {
      wx.downloadFile({ url, success: (res) => res.tempFilePath ? save(res.tempFilePath) : wx.showToast({ title: '下载失败', icon: 'none' }), fail: () => wx.showToast({ title: '下载失败', icon: 'none' }) });
    } else {
      // 本地打包资源，先转临时文件路径
      wx.getImageInfo({ src: url, success: (res) => save(res.path), fail: () => wx.showToast({ title: '获取图片失败', icon: 'none' }) });
    }
  },
  // 云端图片：读取
  loadCloudImages() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    wx.showLoading({ title: '加载中...' });
    const db = wx.cloud.database();
    db.collection('images').orderBy('createdAt', 'desc').limit(50).get()
      .then(res => {
        const list = res.data || [];
        const fileIDs = list.map(it => it.fileID).filter(Boolean);
        if (!fileIDs.length) { this.setData({ cloudImages: [] }); return; }
        return wx.cloud.getTempFileURL({ fileList: fileIDs }).then(r => {
          const map = {};
          (r.fileList || []).forEach(it => { map[it.fileID] = it.tempFileURL; });
          const cloudImages = list.map(it => ({ id: it._id, fileID: it.fileID, url: map[it.fileID] || it.fileID }));
          this.setData({ cloudImages });
        });
      })
      .catch((err) => {
        wx.showToast({ title: '云图片读取失败', icon: 'none' });
        console.warn('loadCloudImages error', err);
      })
      .finally(() => { wx.hideLoading(); });
  },
  // 云端图片：上传
  uploadToCloud() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const filePath = (res.tempFilePaths && res.tempFilePaths[0]) || '';
        if (!filePath) return;
        const extMatch = /\.\w+$/.exec(filePath);
        const ext = (extMatch && extMatch[0]) || '.jpg';
        const d = new Date();
        const pad = (n) => n.toString().padStart(2, '0');
        const folder = `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}`;
        const cloudPath = `uploads/${folder}/${Date.now()}-${Math.floor(Math.random()*100000)}${ext}`;
        wx.showLoading({ title: '上传中...' });
        wx.cloud.uploadFile({
          cloudPath,
          filePath,
          success: (upRes) => {
            const db = wx.cloud.database();
            db.collection('images').add({ data: { fileID: upRes.fileID, createdAt: db.serverDate() } })
              .then(() => {
                wx.cloud.getTempFileURL({ fileList: [upRes.fileID] })
                  .then(r => {
                    const url = (r.fileList && r.fileList[0] && r.fileList[0].tempFileURL) || upRes.fileID;
                    const cloudImages = [{ id: 'temp-'+Date.now(), fileID: upRes.fileID, url }, ...(this.data.cloudImages || [])];
                    this.setData({ cloudImages });
                  })
                  .catch(() => { this.loadCloudImages(); });
                wx.showToast({ title: '上传成功', icon: 'success' });
              })
              .catch((err) => { wx.showToast({ title: '记录失败', icon: 'none' }); console.warn('db add error', err); });
          },
          fail: (err) => { wx.showToast({ title: '上传失败', icon: 'none' }); console.warn('upload error', err); },
          complete: () => wx.hideLoading()
        });
      }
    });
  },

  // 固定视频：根据 fileID 获取可播放链接
  loadFixedVideo() {
    if (!wx.cloud) return;
    const fid = (typeof VIDEO_FILE_ID === 'string' && VIDEO_FILE_ID) || '';
    if (!fid) return;
    wx.cloud.getTempFileURL({ fileList: [fid] })
      .then(r => {
        const it = (r.fileList && r.fileList[0]) || {};
        if (it.status === 0 && it.tempFileURL) {
          this.setData({ galleryVideo: it.tempFileURL });
        }
      })
      .catch(err => { console.warn('loadFixedVideo error', err); });
  },

  // 倒计时相关
  formatTime(ts) {
    const d = new Date(ts);
    const pad = (n) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },
  formatCountdown(ms) {
    if (ms <= 0) return '已开始';
    const s = Math.floor(ms / 1000);
    const dd = Math.floor(s / 86400);
    const hh = Math.floor((s % 86400) / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    const parts = [];
    if (dd) parts.push(`${dd}天`);
    parts.push(`${hh}时${mm}分${ss}秒`);
    return parts.join(' ');
  },
  updateCountdowns() {
    const now = Date.now();
    const events = (this.data.events || []).map(ev => ({
      ...ev,
      countdown: this.formatCountdown(ev.startTime - now)
    }));
    const auctions = (this.data.auctions || []).map(it => ({
      ...it,
      countdown: (it.endTime ? this.formatCountdown(it.endTime - now) : '')
    }));
    const accountTx = (this.data.accountTx || []).map(it => ({
      ...it,
      countdown: (it.endTime ? this.formatCountdown(it.endTime - now) : '')
    }));
    this.setData({ events, auctions, accountTx });
    if (!this._lastPurgeAt || (now - this._lastPurgeAt > 30000)) {
      this._lastPurgeAt = now;
      this.purgeExpiredAuctions();
      this.purgeExpiredAccountTx();
    }
  },
  startTimer() {
    if (this._timer) return;
    this._timer = setInterval(() => this.updateCountdowns(), 1000);
  },
  stopTimer() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  },
  // 生命周期
  onLoad() { this.loadAdmin(); this.loadConfig();
    const now = Date.now();
    const list = [
      { id: 'ev1', title: '新区开始时间', startTime: new Date(2025, 9, 25, 0, 0, 0).getTime() },
      { id: 'ev2', title: '跨服挑战赛（奖励丰厚）', startTime: new Date(2025, 9, 29, 0, 0, 0).getTime() }
    ].map(ev => ({
      ...ev,
      startTimeText: this.formatTime(ev.startTime),
      countdown: ''
    }));
    let myRegs = [];
    try { myRegs = wx.getStorageSync('myRegs') || []; } catch (e) {}

    const galleryImages = [
      '/images/1.jpg',
      '/images/2.jpg',
      '/images/3.jpg',
      '/images/4.jpg'
    ];
    const galleryVideo = '';

    const auctions = [];

    try {
      const d = new Date();
      const pad = (n) => n.toString().padStart(2, '0');
      const dayKey = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
      const k = 'openCount_' + dayKey;
      const c = (wx.getStorageSync(k) || 0) + 1;
      wx.setStorageSync(k, c);
      this.setData({ todayOpenCount: c });
    } catch (e) {}

    this.setData({ events: list, myRegs, galleryImages, galleryVideo, auctions });

    // 加载固定视频
    this.loadFixedVideo();

    // 加载拍卖列表（如果forumEnabled为false，loadAuctions内部会跳过数据库加载）
    this.loadAuctions();

    // 加载云端图片

    this.updateCountdowns();
    this.startTimer();
  },
  onUnload() { this.stopTimer(); },
  onHide() { this.stopTimer(); },
  onShow() {
    this.startTimer();
    // 加载拍卖列表（如果forumEnabled为false，loadAuctions内部会跳过数据库加载）
    this.loadAuctions();
    try {
      const need = wx.getStorageSync('account_need_refresh');
      if (need === '1') {
        wx.removeStorageSync('account_need_refresh');
        if (this.data.currentTab === 'server') { this.loadAccountTransactions(); }
      }
    } catch (e) {}
  },
  goForum() { wx.navigateTo({ url: '/pages/forum/list/index' }); },
  goCreatePost() { wx.navigateTo({ url: '/pages/forum/create/index' }); },
  onTapForumEntry() {
    if (this.data && this.data.config && this.data.config.forumEnabled) {
      this.goForum();
    } else {
      wx.showToast({ title: '功能预留', icon: 'none' });
    }
  },
  // 读取远程配置
  loadConfig() {
    if (!wx.cloud) return;
    const db = wx.cloud.database();
    db.collection('config').doc('app').get()
      .then(res => { this.setData({ config: res.data || { forumEnabled: false } }); })
      .catch(() => { this.setData({ config: { forumEnabled: false } }); });
  },

  placeBid(e) {
    const id = e.currentTarget.dataset.id;
    const auctions = (this.data.auctions || []).map(it => it.id === id ? { ...it, price: it.price + 10, bids: (it.bids || 0) + 1 } : it);
    this.setData({ auctions });
    wx.vibrateShort && wx.vibrateShort({ type: 'medium' });
    wx.showToast({ title: '+10 成功', icon: 'success' });
  },
  onShareAppMessage() {
    return { title: '1级沉默 - 新区开放公告与活动报名', path: '/pages/index/index' };
  },
  // 图片加载成功日志
  onImageLoad(e) {
    const src = (e.currentTarget.dataset && e.currentTarget.dataset.src) || '';
    console.log('Image loaded:', src, e.detail);
  },
  // 图片加载失败提示，回退占位图
  onImageError(e) {
    const src = (e.currentTarget.dataset && e.currentTarget.dataset.src) || '';
    wx.showToast({ title: '图片加载失败', icon: 'none' });
    console.warn('Image load error:', src, e.detail);
  },

  // 管理员设置账号交易为已售出状态
  markAccountAsSold(e) {
    if (!this.data.isAdmin) { wx.showToast({ title: '请先登录管理员', icon: 'none' }); return; }
    const id = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '';
    if (!id || !wx.cloud) return;
    wx.showModal({ title: '设置已售出', content: '确定将该账号设置为已售出吗？', confirmText: '确定', success: (r) => {
      if (!r.confirm) return;
      const db = wx.cloud.database();
      wx.showLoading({ title: '更新中...' });
      db.collection('account_transactions').doc(id).update({
        data: { status: 'sold' }
      })
        .then(() => {
          const accountTx = (this.data.accountTx || []).map(it => 
            it.id === id ? { ...it, status: 'sold' } : it
          );
          this.setData({ accountTx });
          wx.showToast({ title: '已设置为已售出', icon: 'success' });
        })
        .catch(() => wx.showToast({ title: '更新失败', icon: 'none' }))
        .finally(() => wx.hideLoading());
    }});
  },

  // 管理员设置拍卖为已拍卖状态
  markAsSold(e) {
    if (!this.data.isAdmin) { wx.showToast({ title: '请先登录管理员', icon: 'none' }); return; }
    const id = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '';
    if (!id || !wx.cloud) return;
    wx.showModal({ title: '设置已拍卖', content: '确定将该物品设置为已拍卖吗？', confirmText: '确定', success: (r) => {
      if (!r.confirm) return;
      const db = wx.cloud.database();
      wx.showLoading({ title: '更新中...' });
      db.collection('auctions').doc(id).update({
        data: { status: 'sold' }
      })
        .then(() => {
          const auctions = (this.data.auctions || []).map(it => 
            it.id === id ? { ...it, status: 'sold' } : it
          );
          this.setData({ auctions });
          wx.showToast({ title: '已设置为已拍卖', icon: 'success' });
        })
        .catch(() => wx.showToast({ title: '更新失败', icon: 'none' }))
        .finally(() => wx.hideLoading());
    }});
  },

  // 管理员删除单条拍卖
  deleteAuction(e) {
    if (!this.data.isAdmin) { wx.showToast({ title: '请先登录管理员', icon: 'none' }); return; }
    const id = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '';
    if (!id || !wx.cloud) return;
    wx.showModal({ title: '删除拍卖', content: '确定删除该拍卖吗？', confirmText: '删除', success: (r) => {
      if (!r.confirm) return;
      const db = wx.cloud.database();
      wx.showLoading({ title: '删除中...' });
      db.collection('auctions').doc(id).remove()
        .then(() => {
          const left = (this.data.auctions || []).filter(it => it.id !== id);
          this.setData({ auctions: left });
          wx.showToast({ title: '已删除', icon: 'success' });
        })
        .catch(() => wx.showToast({ title: '删除失败', icon: 'none' }))
        .finally(() => wx.hideLoading());
    }});
  },

  // 删除一批拍卖（按ID），并从本地列表移除，带去重防抖
  deleteAuctionsByIds(ids) {
    if (!wx.cloud || !ids || !ids.length) return;
    const db = wx.cloud.database();
    if (!this._deleting) this._deleting = new Set();
    const unique = ids.filter(id => id && !this._deleting.has(id));
    if (!unique.length) return;
    unique.forEach(id => this._deleting.add(id));
    Promise.all(unique.map(id => db.collection('auctions').doc(id).remove()
      .catch(err => { console.warn('remove auction failed', id, err); })))
      .finally(() => {
        const left = (this.data.auctions || []).filter(it => !unique.includes(it.id));
        this.setData({ auctions: left });
        unique.forEach(id => this._deleting.delete(id));
      });
  },

  // 管理员删除单条账号交易
  deleteAccountTx(e) {
    if (!this.data.isAdmin) { wx.showToast({ title: '请先登录管理员', icon: 'none' }); return; }
    const id = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '';
    if (!id || !wx.cloud) return;
    wx.showModal({ title: '删除账号交易', content: '确定删除该条账号交易吗？', confirmText: '删除', success: (r) => {
      if (!r.confirm) return;
      const db = wx.cloud.database();
      wx.showLoading({ title: '删除中...' });
      db.collection('account_transactions').doc(id).remove()
        .then(() => {
          const left = (this.data.accountTx || []).filter(it => it.id !== id);
          this.setData({ accountTx: left });
          wx.showToast({ title: '已删除', icon: 'success' });
        })
        .catch(() => wx.showToast({ title: '删除失败', icon: 'none' }))
        .finally(() => wx.hideLoading());
    }});
  },

  // 清理当前列表中已过期的拍卖
  purgeExpiredAuctions() {
    const now = Date.now();
    const expired = (this.data.auctions || []).filter(it => it.endTime && it.endTime <= now).map(it => it.id);
    if (expired.length) this.deleteAuctionsByIds(expired);
  },

  // 清理过期的账号交易（超过48小时）
  purgeExpiredAccountTx() {
    if (!wx.cloud) return;
    const now = Date.now();
    const expiredIds = (this.data.accountTx || [])
      .filter(it => it.endTime && it.endTime <= now)
      .map(it => it.id);
    if (!expiredIds.length) return;
    const db = wx.cloud.database();
    if (!this._deletingTx) this._deletingTx = new Set();
    const unique = expiredIds.filter(id => id && !this._deletingTx.has(id));
    if (!unique.length) return;
    unique.forEach(id => this._deletingTx.add(id));
    Promise.all(unique.map(id => db.collection('account_transactions').doc(id).remove()
      .catch(err => { console.warn('remove account_tx failed', id, err); })))
      .finally(() => {
        const left = (this.data.accountTx || []).filter(it => !unique.includes(it.id));
        this.setData({ accountTx: left });
        unique.forEach(id => this._deletingTx.delete(id));
      });
  }
});
