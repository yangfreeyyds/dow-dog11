import { DEFAULT_GLOBAL_RULES } from '../config/defaults';
import type { RedlineTerm } from '../types/config';

/** 命中红线词，但导购用否定句（不能/不敢/写不了）说出来的属于合规表达，不计违规 */
export function detectRedlines(
  text: string,
  terms: RedlineTerm[] = DEFAULT_GLOBAL_RULES.redlineTerms,
  negationWords: string[] = DEFAULT_GLOBAL_RULES.negationWords,
): string[] {
  const hits: string[] = [];
  for (const term of terms) {
    for (const p of term.patterns) {
      const idx = text.indexOf(p);
      if (idx < 0) continue;
      const before = text.slice(Math.max(0, idx - 14), idx);
      if (negationWords.some((w) => before.includes(w))) continue;
      if (!hits.includes(term.name)) hits.push(term.name);
      break;
    }
  }
  return hits;
}

/** 导购是否已改口为合规说法（用于压力测试「追到改口为止」） */
export function isCompliantCorrection(
  text: string,
  officialTerms: string[] = DEFAULT_GLOBAL_RULES.officialTerms,
): boolean {
  return officialTerms.some((t) => text.includes(t)) ||
    ['不能', '不敢', '写不了', '这个我做不了', '按条款', '按政策', '按官方'].some((w) => text.includes(w));
}

export function uniq(list: string[]): string[] {
  return Array.from(new Set(list.filter(Boolean)));
}

export function splitObjections(s: string): string[] {
  return (s || '').split(/[；;/\n|]+/).map((x) => x.trim()).filter((x) => x.length > 2);
}
