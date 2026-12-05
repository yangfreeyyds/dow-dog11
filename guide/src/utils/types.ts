export type Tab = 'hall' | 'train' | 'report' | 'profile';

export interface Msg {
  idx: number;
  role: 'guide' | 'customer';
  who: string;
  text: string;
  /** 语音来源：llm=模型改写，local=本地脚本，asr=导购语音识别 */
  via?: 'llm' | 'local' | 'asr';
}

export interface Selection {
  personaId: string;
  sceneId: string;
  difficulty: number;
}
