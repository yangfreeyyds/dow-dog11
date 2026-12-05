/**
 * 后端评分报告（admin 的 Report）→ 导购端报告页用的 MobileReport。
 * 只做结构映射，不改分数、不改判定。
 */
import type { MobileReport, ReportProblem } from './engine';

interface BackendDimension { key: string; score: number; evidence?: string }
interface BackendReport {
  totalScore: number;
  dimensions?: BackendDimension[];
  strengths?: string[];
  problems?: string[];
  improvedScripts?: string[];
  redLines?: string[];
  recommendTraining?: string;
  passed: boolean;
  meta?: {
    personaId?: string; personaName?: string; sceneId?: string; sceneName?: string;
    turns?: number; minutes?: number; date?: string;
  };
  weaknessFocus?: { name?: string; points?: string[] };
  nextSteps?: string[];
}

export function toMobileReport(raw: unknown, fallback: {
  personaId: string; personaName: string; sceneId: string; sceneName: string;
  difficulty: number; turns: number;
}): MobileReport {
  const r = (raw || {}) as BackendReport;
  const dimensions: Record<string, number> = {};
  for (const d of r.dimensions || []) dimensions[d.key] = Number(d.score) || 0;

  const problems: ReportProblem[] = (r.problems || []).map((p) => {
    const [head, ...rest] = String(p).split('：');
    const body = rest.join('：');
    const [issue, fix] = body.split(/[；;]/);
    return { dim: head || '', quote: '', issue: issue || body || String(p), fix: fix || '' };
  });

  return {
    totalScore: Number(r.totalScore) || 0,
    dimensions,
    passed: !!r.passed,
    redLines: r.redLines || [],
    strengths: r.strengths || [],
    problems,
    improvedScripts: r.improvedScripts || [],
    weaknessFocus: {
      dimension: r.weaknessFocus?.name || '',
      points: r.weaknessFocus?.points || [],
    },
    recommendTraining: r.recommendTraining ? [r.recommendTraining] : [],
    nextSteps: r.nextSteps || [],
    meta: {
      personaId: r.meta?.personaId || fallback.personaId,
      personaName: r.meta?.personaName || fallback.personaName,
      sceneId: r.meta?.sceneId || fallback.sceneId,
      sceneName: r.meta?.sceneName || fallback.sceneName,
      difficulty: fallback.difficulty,
      turns: r.meta?.turns ?? fallback.turns,
    },
  };
}
