export type Tab = 'hall' | 'train' | 'report' | 'profile';

export interface Msg {
  idx: number;
  role: 'guide' | 'customer';
  who: string;
  text: string;
}

export interface Selection {
  personaId: string;
  sceneId: string;
  difficulty: number;
}
