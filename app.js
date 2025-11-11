App({
  globalData: { isAdmin: false },
  onLaunch() {
    if (!wx.cloud) {
      wx.showToast({ title: '基础库过低，无法使用云能力', icon: 'none' });
      return;
    }
    wx.cloud.init({
      env: 'cloud1-5g4f1yzs8d3e5db6',
      traceUser: true
    });
  }
});
