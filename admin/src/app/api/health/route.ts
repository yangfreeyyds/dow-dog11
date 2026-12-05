import { probeCloud, APP_ID, nowISO } from '@/server/repo';
import { voiceConfigured, ASR_MODEL, CHAT_MODEL, DEFAULT_VOICE, localTtsHealth } from '@/server/voice';
import { ok, fail, preflight } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function GET() {
  try {
    const linked = await probeCloud(true);
    const localTts = await localTtsHealth();
    return ok({
      appId: APP_ID,
      source: linked ? 'cloud' : 'file',
      cloudLinked: linked,
      time: nowISO(),
      service: 'yadea-trainer-api',
      version: '3.1.0',
      voice: {
        asr: { configured: voiceConfigured(), model: ASR_MODEL },
        tts: {
          configured: true,
          engine: localTts.ok ? 'kokoro-local' : 'edge-tts',
          defaultVoice: DEFAULT_VOICE,
          local: localTts.ok,
          localUrl: localTts.url,
        },
        chat: { configured: voiceConfigured(), model: CHAT_MODEL },
      },
      message: linked
        ? '共享云数据库已连通（导购端与电脑后台共用同一数据源）'
        : '云端暂不可达，已降级到本地持久层并会自动回补',
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
