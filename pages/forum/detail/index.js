Page({
  data: { 
    allowed: false, 
    post: {}, 
    loading: false, 
    error: '', 
    liked: false, 
    isAdmin: false, 
    editing: false, 
    editTitle: '', 
    editContent: '',
    // 评论相关
    comments: [],
    commentText: '',
    loadingComments: false,
    submittingComment: false,
    canSubmitComment: false
  },
  async onLoad(options) {
    console.log('detail:onLoad options', options);
    if (!wx.cloud) { wx.showToast({ title: '功能预留', icon: 'none' }); setTimeout(()=>wx.navigateBack({}), 300); return; }
    try {
      const db = wx.cloud.database();
      const res = await db.collection('config').doc('app').get();
      const cfg = res.data || {};
      if (!cfg.forumEnabled) {
        wx.showToast({ title: '功能预留', icon: 'none' });
        setTimeout(()=>wx.navigateBack({}), 300);
        return;
      }
    } catch (e) {
      wx.showToast({ title: '功能预留', icon: 'none' });
      setTimeout(()=>wx.navigateBack({}), 300);
      return;
    }
    this.setData({ allowed: true });
    const id = (options && options.id) || '';
    if (!id) { this.setData({ error: '参数缺失' }); wx.showToast({ title: '参数缺失', icon: 'none' }); return; }
    // 读取本地点赞状态
    try {
      const likedSet = new Set(wx.getStorageSync('liked_posts') || []);
      this.setData({ liked: likedSet.has(id) });
    } catch (e) {}
    // 初始按全局状态设置管理员（默认未登录）
    try { const app = getApp(); this.setData({ isAdmin: !!(app && app.globalData && app.globalData.isAdmin) }); } catch (e) {}
    this.load(id);
    this.loadComments(id);
  },
  // 进入编辑
  startEdit() {
    if (!this.data.isAdmin || !this.data.post) return;
    this.setData({ editing: true, editTitle: this.data.post.title || '', editContent: this.data.post.content || '' });
  },
  onEditTitleInput(e) { this.setData({ editTitle: (e.detail && e.detail.value) || '' }); },
  onEditContentInput(e) { this.setData({ editContent: (e.detail && e.detail.value) || '' }); },
  cancelEdit() { this.setData({ editing: false }); },
  async saveEdit() {
    if (!this.data.isAdmin) { wx.showToast({ title: '无权限', icon: 'none' }); return; }
    const id = this.data.post && this.data.post._id; if (!id) return;
    const title = (this.data.editTitle || '').trim();
    const content = (this.data.editContent || '').trim();
    if (!title) { wx.showToast({ title: '标题不能为空', icon: 'none' }); return; }
    if (!content) { wx.showToast({ title: '正文不能为空', icon: 'none' }); return; }
    if (!wx.cloud) { wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    try {
      wx.showLoading({ title: '保存中...' });
      const db = wx.cloud.database();
      await db.collection('posts').doc(id).update({ data: { title, content } });
      this.setData({ post: { ...this.data.post, title, content }, editing: false });
      try { wx.setStorageSync('forum_need_refresh', '1'); } catch (e) {}
      wx.showToast({ title: '已保存', icon: 'success' });
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' });
    } finally { wx.hideLoading(); }
  },
  format(ts) {
    const d = new Date(ts);
    const p = (n) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  },
  async load(id) {
    if (!wx.cloud) { this.setData({ error: '未开启云开发' }); wx.showToast({ title: '未开启云开发', icon: 'none' }); return; }
    this.setData({ loading: true, error: '' });
    wx.showLoading({ title: '加载中...' });
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const res = await db.collection('posts').doc(id).get();
      const doc = res.data || {};
      if (!doc || !doc._id) { this.setData({ error: '帖子不存在' }); wx.showToast({ title: '帖子不存在', icon: 'none' }); return; }
      const createdAt = doc.createdAt && doc.createdAt.getTime ? doc.createdAt.getTime() : doc.createdAt;
      // 补默认值
      const likes = typeof doc.likes === 'number' ? doc.likes : 0;
      const views = typeof doc.views === 'number' ? doc.views : 0;
      // 先渲染文字内容，确保可见
      this.setData({ post: { ...doc, likes, views, createdAtText: createdAt ? this.format(createdAt) : '' } });
      // 增加浏览次数（原子 +1）
      try {
        await db.collection('posts').doc(id).update({ data: { views: _.inc(1) } });
        this.setData({ post: { ...this.data.post, views: this.data.post.views + 1 } });
      } catch (e) { console.warn('inc views failed', e); }
      // 再异步转换图片链接，失败不阻断文字显示
      const images = Array.isArray(doc.images) ? doc.images : [];
      if (images.length) {
        try {
          const r = await wx.cloud.getTempFileURL({ fileList: images });
          const urls = (r.fileList || []).map(it => it.tempFileURL || it.fileID);
          this.setData({ post: { ...this.data.post, images: urls } });
        } catch (e) {
          console.warn('detail:getTempFileURL error', e);
          wx.showToast({ title: '图片加载失败', icon: 'none' });
        }
      }
    } catch (err) {
      this.setData({ error: '加载失败' });
      wx.showToast({ title: '加载失败', icon: 'none' });
      console.warn('post detail load error', err);
    } finally { this.setData({ loading: false }); wx.hideLoading(); }
  },
  previewImage(e) {
    const url = e.currentTarget.dataset.url;
    const urls = (this.data.post && this.data.post.images) || [url];
    wx.previewImage({ current: url, urls });
  },
  // 点赞/取消赞（本地去重 + 云端计数）
  async toggleLike() {
    if (!wx.cloud) return;
    if (this._liking) return; this._liking = true;
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const id = this.data.post && this.data.post._id;
      if (!id) return;
      const liked = !!this.data.liked;
      await db.collection('posts').doc(id).update({ data: { likes: _.inc(liked ? -1 : 1) } });
      const likes = Math.max(0, (this.data.post.likes || 0) + (liked ? -1 : 1));
      this.setData({ liked: !liked, post: { ...this.data.post, likes } });
      // 本地持久化已点赞集合
      try {
        const arr = wx.getStorageSync('liked_posts') || [];
        const set = new Set(arr);
        if (liked) set.delete(id); else set.add(id);
        wx.setStorageSync('liked_posts', Array.from(set));
      } catch (e) {}
    } catch (e) {
      wx.showToast({ title: '操作失败', icon: 'none' });
    } finally { this._liking = false; }
  },
  async deletePost() {
    const id = this.data.post && this.data.post._id;
    if (!id) return;
    if (!this.data.isAdmin) { wx.showToast({ title: '无权限', icon: 'none' }); return; }
    wx.showModal({ title: '删除帖子', content: '确定删除该帖子吗？', confirmText: '删除', success: async (r) => {
      if (!r.confirm) return;
      try {
        const db = wx.cloud.database();
        await db.collection('posts').doc(id).remove();
        try { wx.setStorageSync('forum_need_refresh', '1'); } catch (e) {}
        wx.showToast({ title: '已删除', icon: 'success' });
        setTimeout(() => wx.navigateBack({}), 300);
      } catch (e) { wx.showToast({ title: '删除失败', icon: 'none' }); }
    }});
  },

  // 评论相关方法
  onCommentInput(e) {
    const commentText = e.detail.value || '';
    const canSubmitComment = commentText.trim().length > 0;
    this.setData({ 
      commentText,
      canSubmitComment
    });
  },

  async loadComments(postId) {
    if (!wx.cloud || !postId) return;
    this.setData({ loadingComments: true });
    try {
      const db = wx.cloud.database();
      const res = await db.collection('comments')
        .where({ postId })
        .orderBy('createdAt', 'asc')
        .get();
      const comments = (res.data || []).map(comment => ({
        ...comment,
        createdAtText: comment.createdAt ? this.format(comment.createdAt.getTime ? comment.createdAt.getTime() : comment.createdAt) : ''
      }));
      this.setData({ comments });
    } catch (err) {
      console.warn('load comments error', err);
    } finally {
      this.setData({ loadingComments: false });
    }
  },

  async submitComment() {
    console.log('submitComment called');
    const content = (this.data.commentText || '').trim();
    console.log('comment content:', content);
    
    if (!content) {
      wx.showToast({ title: '请输入评论内容', icon: 'none' });
      return;
    }
    if (!wx.cloud) {
      wx.showToast({ title: '未开启云开发', icon: 'none' });
      return;
    }
    const postId = this.data.post && this.data.post._id;
    console.log('postId:', postId);
    if (!postId) {
      wx.showToast({ title: '帖子ID缺失', icon: 'none' });
      return;
    }

    this.setData({ submittingComment: true });
    try {
      console.log('starting comment submission...');
      const db = wx.cloud.database();
      const result = await db.collection('comments').add({
        data: {
          postId,
          content,
          authorName: '匿名用户',
          createdAt: db.serverDate()
        }
      });
      console.log('comment added successfully:', result);
      
      this.setData({ 
        commentText: '',
        canSubmitComment: false
      });
      wx.showToast({ title: '评论成功', icon: 'success' });
      // 重新加载评论
      this.loadComments(postId);
    } catch (err) {
      console.error('submit comment error:', err);
      const msg = (err && err.errMsg) || '';
      console.log('error message:', msg);
      
      if (msg.includes('collection not exists') || msg.includes('not found collection')) {
        wx.showToast({ title: '请先在云数据库创建 comments 集合', icon: 'none' });
      } else if (msg.includes('permission')) {
        wx.showToast({ title: '没有权限，请检查数据库安全规则', icon: 'none' });
      } else {
        wx.showToast({ title: `评论失败: ${msg}`, icon: 'none' });
      }
    } finally {
      this.setData({ submittingComment: false });
    }
  },

  async deleteComment(e) {
    if (!this.data.isAdmin) {
      wx.showToast({ title: '无权限', icon: 'none' });
      return;
    }
    const commentId = e.currentTarget.dataset.id;
    if (!commentId) return;

    wx.showModal({
      title: '删除评论',
      content: '确定删除该评论吗？',
      confirmText: '删除',
      success: async (r) => {
        if (!r.confirm) return;
        try {
          const db = wx.cloud.database();
          await db.collection('comments').doc(commentId).remove();
          wx.showToast({ title: '已删除', icon: 'success' });
          // 重新加载评论
          const postId = this.data.post && this.data.post._id;
          if (postId) this.loadComments(postId);
        } catch (e) {
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      }
    });
  }
});
