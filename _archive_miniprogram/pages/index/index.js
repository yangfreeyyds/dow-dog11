const { PERSONAS, SCENES } = require('../../utils/seed');
const store = require('../../utils/store');

Page({
    data: {
        personas: [], scenes: [], kbText: '知识库：正在检测…',
        selectedPersona: '', selectedScene: '', selectedName: '', selectedSceneName: '',
        difficulty: 3,
    },

    onLoad() {
        // 电脑管理后台导入的知识库以表为单位整体下发；未连通时继续用随包终版数据。
        store.loadKnowledge().then((res) => {
            getApp().globalData.knowledge = res.map;
            this.setData({ kbText: res.ok ? `知识库：已同步 ${Object.keys(res.map).length} 张云端表` : '知识库：使用随包终版数据' });
        });
        const personas = PERSONAS.map((p) => ({
            id: p.id, name: p.name, difficulty: p.difficulty,
            short: p.identity.length > 18 ? p.identity.slice(0, 18) + '…' : p.identity,
        }));
        const scenes = SCENES.map((s) => ({ id: s.id, name: s.name }));
        this.setData({
            personas, scenes,
            selectedPersona: personas[0].id, selectedScene: scenes[0].id,
            selectedName: personas[0].name, selectedSceneName: scenes[0].name,
            difficulty: personas[0].difficulty,
        });
    },

    pickPersona(e) {
        const id = e.currentTarget.dataset.id;
        const p = this.data.personas.find((x) => x.id === id);
        this.setData({ selectedPersona: id, selectedName: p.name, difficulty: p.difficulty });
    },

    pickScene(e) {
        const id = e.currentTarget.dataset.id;
        const s = this.data.scenes.find((x) => x.id === id);
        this.setData({ selectedScene: id, selectedSceneName: s.name });
    },

    diffUp() { this.setData({ difficulty: Math.min(5, this.data.difficulty + 1) }); },
    diffDown() { this.setData({ difficulty: Math.max(1, this.data.difficulty - 1) }); },

    start() {
        const p = store.profile();
        if (!p.guideName || !p.storeName) {
            wx.showToast({ title: '未填学员/门店，成绩记为待补充', icon: 'none', duration: 1800 });
        }
        getApp().globalData.selection = {
            personaId: this.data.selectedPersona,
            sceneId: this.data.selectedScene,
            difficulty: this.data.difficulty,
        };
        wx.switchTab({ url: '/pages/train/train' });
    },
});
