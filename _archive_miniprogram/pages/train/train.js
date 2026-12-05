const { createSession, customerTurn, scoreSession } = require('../../utils/engine');
const store = require('../../utils/store');

Page({
    data: {
        ready: false, personaName: '', sceneName: '', difficulty: 3, turn: 0,
        askedCount: 0, messages: [], input: '', scrollTo: '', profileReady: false,
    },

    onShow() {
        const app = getApp();
        const sel = app.globalData.selection;
        if (!sel) return;
        const token = app.globalData.restartToken || 0;
        if (this._restartToken !== token) {
            this._restartToken = token;
            this._key = '';
            this.startSession(sel);
            return;
        }
        const key = sel.personaId + '|' + sel.sceneId + '|' + sel.difficulty;
        if (this._key === key && this.data.messages.length > 0) return;
        this._key = key;
        this.startSession(sel);
    },

    startSession(sel) {
        const s = createSession(sel.personaId, sel.sceneId, sel.difficulty);
        this._session = s;
        const first = customerTurn(s, '');
        const p = store.profile();
        this.setData({
            ready: true,
            personaName: s.persona.name, sceneName: s.scene.name, difficulty: s.difficulty,
            turn: 1, askedCount: 0,
            messages: [{ idx: 0, role: 'customer', who: s.persona.name + '（顾客）', text: first.text }],
            input: '', scrollTo: 'm0',
            profileReady: !!(p.guideName && p.storeName),
        });
    },

    onInput(e) { this.setData({ input: e.detail.value }); },

    send() {
        const text = (this.data.input || '').trim();
        if (!text) return;
        const msgs = this.data.messages.slice();
        msgs.push({ idx: msgs.length, role: 'guide', who: '我（导购）', text });
        if (text === '结束训练') {
            this._session.guideTexts.push('结束训练');
            this.setData({ messages: msgs, input: '' });
            this.finish();
            return;
        }
        const r = customerTurn(this._session, text);
        let customerText = r.text;
        // 电脑管理后台导入的导购QA 下发到云端后，异议轮次直接问该表的「客户问题」。
        const kb = getApp().globalData.knowledge || {};
        const qaRows = kb.qa || [];
        if (r.kind === 'objection' && qaRows.length) {
            const q = qaRows[(this._session.objectionCursor - 1 + qaRows.length) % qaRows.length];
            const extra = (q && (q.question || q['客户问题'] || '')) || '';
            if (extra) customerText = String(extra);
        }
        msgs.push({ idx: msgs.length, role: 'customer', who: this._session.persona.name + '（顾客）', text: customerText });
        const askedCount = Object.keys(this._session.asked).filter((k) => this._session.asked[k]).length;
        this.setData({ messages: msgs, input: '', turn: this._session.turn, askedCount, scrollTo: 'm' + (msgs.length - 1) });
    },

    restart() {
        const sel = getApp().globalData.selection;
        this._key = '';
        this.startSession(sel);
    },

    finish() {
        const report = scoreSession(this._session);
        getApp().globalData.lastReport = report;
        wx.showLoading({ title: '生成报告…' });
        store.saveRecord(report).then((res) => {
            wx.hideLoading();
            getApp().globalData.lastSync = res;
            wx.navigateTo({ url: '/pages/report/report' });
        });
    },

    goHall() { wx.switchTab({ url: '/pages/index/index' }); },
});
