const store = require('../../utils/store');

Page({
    data: {
        form: { storeId: '', storeName: '', guideId: '', guideName: '' },
        records: [], pendingCount: 0, sourceText: '—', syncMsg: '—',
    },

    onLoad() { this.load(); },
    onShow() { this.load(); },

    load() {
        const p = store.profile();
        this.setData({ form: {
            storeId: p.storeId || '', storeName: p.storeName || '',
            guideId: p.guideId || '', guideName: p.guideName || '',
        } });
        store.listRecords().then((res) => {
            const rows = res.rows.map((r) => Object.assign({}, r, {
                guideName: r.guideName || '待补充',
                storeName: r.storeName || '待补充',
                syncedText: r.synced === false ? '未同步' : '已同步',
            }));
            this.setData({
                records: rows.slice(0, 50),
                pendingCount: store.pendingRecords().length,
                sourceText: res.source === 'cloud' ? '共享云端' : '本机缓存',
                syncMsg: res.message || '数据来自共享云端，电脑管理后台可查看',
            });
        });
    },

    onField(e) {
        const field = e.currentTarget.dataset.field;
        const form = Object.assign({}, this.data.form);
        form[field] = e.detail.value;
        this.setData({ form });
    },

    save() {
        store.saveProfile(this.data.form);
        wx.showToast({ title: '已保存', icon: 'success' });
    },

    refresh() { this.load(); wx.showToast({ title: '已刷新', icon: 'none' }); },

    retrySync() {
        store.retryPending().then((r) => {
            this.load();
            wx.showToast({ title: r.left ? `还剩 ${r.left} 条` : '全部已同步', icon: 'none' });
        });
    },

    copyCSV() {
        const lines = ['记录ID,学员,门店,人设,场景,难度,轮次,总分,通关,红线,时间'];
        this.data.records.forEach((r) => {
            lines.push([
                r.recordId, r.guideName, r.storeName, r.personaId, r.sceneId,
                r.difficulty, r.turns, r.totalScore, r.passed ? '是' : '否',
                (r.redLines || []).join('|'), r.createdAt,
            ].join(','));
        });
        wx.setClipboardData({ data: lines.join('\n') });
    },
});
