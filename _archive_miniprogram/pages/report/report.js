const { DIMENSIONS } = require('../../utils/engine');

Page({
    data: {
        report: null, totalScore: 0, passed: false, passedText: '', meta: '',
        dimList: [], redLines: [], strengths: [], problems: [], improvedScripts: [],
        weakDim: '', weakPoints: [], recommendTraining: [], nextSteps: [], syncText: '',
    },

    onLoad() {
        const r = getApp().globalData.lastReport;
        if (!r) return;
        const sync = getApp().globalData.lastSync || {};
        const dimList = DIMENSIONS.map((name) => {
            const score = r.dimensions[name] || 0;
            return { name, score, pct: score * 5, low: score < 13 };
        });
        this.setData({
            report: true,
            totalScore: r.totalScore,
            passed: r.passed,
            passedText: r.passed ? '通关 ✓（总分≥80 且无红线）' : '未通关（需专项重练）',
            meta: `${r.meta.personaName} · ${r.meta.sceneName} · 难度${r.meta.difficulty} · ${r.meta.turns}轮`,
            dimList,
            redLines: r.redLines,
            strengths: r.strengths,
            problems: r.problems,
            improvedScripts: r.improvedScripts,
            weakDim: r.weaknessFocus.dimension,
            weakPoints: r.weaknessFocus.points,
            recommendTraining: r.recommendTraining,
            nextSteps: r.nextSteps,
            syncText: sync.synced === false
                ? '⚠ 云端未同步，已暂存本地，可在「我的」重试同步'
                : '✓ 成绩已写入共享云端，电脑管理后台可查看',
        });
    },

    again() {
        const app = getApp();
        app.globalData.restartToken = (app.globalData.restartToken || 0) + 1;
        wx.switchTab({ url: '/pages/train/train' });
    },

    goHall() { wx.switchTab({ url: '/pages/index/index' }); },
});
