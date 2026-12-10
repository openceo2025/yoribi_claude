// tools/gate/plugin.ts が作る仮想のモジュール。
declare module 'virtual:gate-media' {
  /** 素材 1 つ。w・h は PNG の画素の大きさ（動画は 0） */
  export interface GateMedia {
    url: string;
    w: number;
    h: number;
  }
  /** 案（a・b・c）ごとの、ファイル名 → 素材（まだ無ければ null） */
  export const media: Record<'a' | 'b' | 'c', Record<string, GateMedia | null>>;
  /** 旧画面（docs/diagnosis/00-overview.png） */
  export const overview: GateMedia | null;
  /** 確認用の仮の素材から作ったか */
  export const mock: boolean;
}
