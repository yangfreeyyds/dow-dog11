try {
    require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

App({
    globalData: {
        appName: '雅迪导购陪练',
        selection: null,
        lastReport: null,
        pendingCount: 0,
    },
});
