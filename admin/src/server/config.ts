/**
 * 陪练配置服务（服务端）
 *
 * 读：云端优先 → 本地兜底 → 默认值；任何一环拿到脏数据都会被 normalize 补齐，
 * 所以引擎拿到的永远是合法配置，不会因为后台配错而崩。
 */
import { readConfig, writeConfig, CFG_GLOBAL, CFG_SCENES } from './repo';
import { normalizeGlobalRules, normalizeSceneList, DEFAULT_SCENES } from '@/config/defaults';
import type { GlobalRules, SceneConfig } from '@/types/config';

export type ConfigSource = 'cloud' | 'file' | 'default';

export async function getGlobalRules(): Promise<{ rules: GlobalRules; source: ConfigSource }> {
  try {
    const { value, source } = await readConfig<unknown>(CFG_GLOBAL);
    if (value != null) return { rules: normalizeGlobalRules(value), source };
  } catch { /* 落到默认值 */ }
  return { rules: normalizeGlobalRules(null), source: 'default' };
}

export async function saveGlobalRules(input: unknown): Promise<{ rules: GlobalRules; source: ConfigSource }> {
  const rules = normalizeGlobalRules({ ...(input as object), updatedAt: new Date().toISOString() });
  const { source } = await writeConfig(CFG_GLOBAL, rules);
  return { rules, source };
}

export async function getSceneConfigs(): Promise<{ scenes: SceneConfig[]; source: ConfigSource }> {
  try {
    const { value, source } = await readConfig<unknown>(CFG_SCENES);
    if (value != null) return { scenes: normalizeSceneList(value), source };
  } catch { /* 落到默认值 */ }
  return { scenes: DEFAULT_SCENES, source: 'default' };
}

export async function saveSceneConfigs(input: unknown): Promise<{ scenes: SceneConfig[]; source: ConfigSource }> {
  const scenes = normalizeSceneList(input);
  const { source } = await writeConfig(CFG_SCENES, scenes);
  return { scenes, source };
}

/** 引擎运行时用：一次拿到全局规则 + 全部场景配置 */
export async function loadRuntimeConfig(): Promise<{ rules: GlobalRules; scenes: SceneConfig[] }> {
  const [g, s] = await Promise.all([getGlobalRules(), getSceneConfigs()]);
  return { rules: g.rules, scenes: s.scenes };
}

export function findSceneConfig(scenes: SceneConfig[], id: string): SceneConfig | undefined {
  return scenes.find((s) => s.id === id);
}
