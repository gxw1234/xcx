Page({
  data: {
    allowed: false,
    pinned: [], // 置顶帖子（最多2条）
    list: [],   // 普通帖子
    loading: false,
    finished: false,
    pageSize: 10,
    lastTime: null,
    pinnedIds: []
  },
  async onLoad() {
    if (!wx.cloud) { 
      wx.setNavigationBarTitle({ title: '内容页面' });
      wx.showToast({ title: '功能预留', icon: 'none' }); 
      setTimeout(()=>wx.navigateBack({}), 300); 
      return; 
    }
    try {
      const db = wx.cloud.database();
      const res = await db.collection('config').doc('app').get();
      const cfg = res.data || {};
      if (!cfg.forumEnabled) {
        wx.setNavigationBarTitle({ title: '内容页面' });
        wx.showToast({ title: '功能预留', icon: 'none' });
        setTimeout(()=>wx.navigateBack({}), 300);
        return;
      } else {
        wx.setNavigationBarTitle({ title: '论坛' });
      }
    } catch (e) {
      wx.setNavigationBarTitle({ title: '内容页面' });
      wx.showToast({ title: '功能预留', icon: 'none' });
      setTimeout(()=>wx.navigateBack({}), 300);
      return;
    }
    this.setData({ allowed: true });
    this.refresh();
  },
  onShow() {
    // 每次返回列表都自动刷新，确保浏览/点赞等计数即时更新
    this.refresh();
    try { wx.removeStorageSync('forum_need_refresh'); } catch (e) {}
  },
  format(ts) {
    const d = new Date(ts);
    const p = (n) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  },
  async refresh() {
    this.setData({ pinned: [], list: [], finished: false, lastTime: null, pinnedIds: [] });
    await this.loadPinned();
    this.loadMore();
  },
  async loadPinned() {
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    const db = wx.cloud.database();
    try {
      const res = await db.collection('posts')
        .where({ pinned: true })
        .orderBy('pinnedAt', 'desc')
        .limit(2)
        .get();
      const rows = (res.data || []).map(it => ({
        ...it,
        likes: typeof it.likes === 'number' ? it.likes : 0,
        views: typeof it.views === 'number' ? it.views : 0,
        createdAtText: it.createdAt ? this.format(it.createdAt.getTime ? it.createdAt.getTime() : it.createdAt) : ''
      }));
      // 加载评论数量
      await this.loadCommentCounts(rows);
      this.setData({ pinned: rows, pinnedIds: rows.map(x => x._id) });
    } catch (err) {
      console.warn('posts pinned error', err);
    }
  },
  async loadMore() {
    if (this.data.loading || this.data.finished) return;
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    this.setData({ loading: true });
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      let cond = {};
      if (this.data.pinnedIds && this.data.pinnedIds.length) cond._id = _.nin(this.data.pinnedIds);
      let q = db.collection('posts').where(cond).orderBy('createdAt', 'desc');
      if (this.data.lastTime) q = q.where({ createdAt: _.lt(this.data.lastTime) });
      const res = await q.limit(this.data.pageSize).get();
      const rows = (res.data || []).map(it => ({
        ...it,
        likes: typeof it.likes === 'number' ? it.likes : 0,
        views: typeof it.views === 'number' ? it.views : 0,
        createdAtText: it.createdAt ? this.format(it.createdAt.getTime ? it.createdAt.getTime() : it.createdAt) : ''
      }));
      // 加载评论数量
      await this.loadCommentCounts(rows);
      const list = this.data.list.concat(rows);
      const finished = rows.length < this.data.pageSize;
      const lastTime = rows.length ? rows[rows.length - 1].createdAt : this.data.lastTime;
      this.setData({ list, finished, lastTime });
    } catch (err) {
      console.warn('posts list error', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },
  onReachBottom() { this.loadMore(); },
  goCreate() { wx.navigateTo({ url: '/pages/forum/create/index' }); },

  // 加载评论数量
  async loadCommentCounts(posts) {
    if (!wx.cloud || !posts || posts.length === 0) return;
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const postIds = posts.map(p => p._id);
      
      // 批量查询评论数量
      const res = await db.collection('comments')
        .where({ postId: _.in(postIds) })
        .get();
      
      // 统计每个帖子的评论数
      const commentCounts = {};
      (res.data || []).forEach(comment => {
        commentCounts[comment.postId] = (commentCounts[comment.postId] || 0) + 1;
      });
      
      // 更新帖子数据
      posts.forEach(post => {
        post.commentCount = commentCounts[post._id] || 0;
      });
    } catch (err) {
      console.warn('load comment counts error', err);
      // 如果加载失败，设置默认值
      posts.forEach(post => {
        post.commentCount = 0;
      });
    }
  }
});
