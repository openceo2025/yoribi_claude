// /lab/text … TextBlock の見本（WP-02）。
//
//   日本語の折り返しと禁則（左：禁則なしの比較、右：TextBlock。句読点 → 語 → 文字の順で折る）、英語、傾けた帯、大きさ 3 種。
//   帯の紙は Shape と素材。TextBlock は文字だけを受け持ち、寸法（measure）を返して帯を合わせる。
//   共通：t、freeze=1、seed、debug、bench（labkit.ts）
//
// 文字は同梱のフォント（@fontsource/zen-maru-gothic）。読み込みが済むまで描かない。
// 語りの文は packages/scenario のまま（書き換えない）。

import '@fontsource/zen-maru-gothic/500.css';
import { useEffect, useRef } from 'react';
import { BEATS } from '@yoribi/scenario';
import {
  cutPaper,
  flat,
  fontSpec,
  Group,
  hardShadow,
  loadFontFor,
  Node,
  Plane,
  roundRect,
  Shape,
  Stage,
  TextBlock,
  textReady,
  type TextStyle,
} from '@yoribi/stage';
import { labQuery, labStageOptions, runLab } from '../labkit.ts';

const FAMILY = 'Zen Maru Gothic';
const SP = String.fromCharCode(0x3000);
const INK = '#3d3a35';
const style = (size: number, extra: Partial<TextStyle> = {}): TextStyle => ({
  family: FAMILY,
  weight: 500,
  size,
  lineHeight: 1.6,
  color: INK,
  ...extra,
});

/** 比較用：禁則なしで 1 文字ずつ詰める（悪い例）。 */
class NaiveText extends Node {
  readonly text: string;
  readonly st: TextStyle;
  readonly width: number;
  readonly ready: () => boolean;
  constructor(text: string, st: TextStyle, width: number, ready: () => boolean) {
    super('naive');
    this.text = text;
    this.st = st;
    this.width = width;
    this.ready = ready;
  }
  override drawSelf(ctx: CanvasRenderingContext2D) {
    if (!this.ready()) return;
    ctx.font = fontSpec(this.st);
    ctx.fillStyle = '#8a5a4a';
    ctx.textBaseline = 'middle';
    const lh = this.st.size * (this.st.lineHeight ?? 1.6);
    let line = '';
    let y = lh / 2;
    for (const ch of Array.from(this.text)) {
      if (ctx.measureText(line + ch).width > this.width) {
        ctx.fillText(line, 0, y);
        y += lh;
        line = '';
      }
      line += ch;
    }
    ctx.fillText(line, 0, y);
  }
}

function caption(text: string): TextBlock {
  return new TextBlock(text, style(24, { color: '#7a746a', letterSpacing: 2 }), {
    name: 'caption',
  });
}

function paperBand(text: TextBlock, seed: number, pad = 34, fill = '#f3efe6'): Group {
  const g = new Group('band');
  const m = text.measure();
  g.add(
    new Shape(
      cutPaper(
        roundRect(m.boxWidth + pad * 2, m.height + pad * 2, 4, m.boxWidth / 2, m.height / 2),
        {
          seed,
          jitter: 2.5,
        },
      ),
      hardShadow({ fill, shadow: 'rgba(60,52,44,0.25)', dx: 5, dy: 6 }),
      'paper',
    ),
  ).z = -1;
  g.add(text);
  return g;
}

export default function TextLab() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const stage = new Stage({
      canvas,
      ...labStageOptions(q),
      paper: '#d9d5cc',
      background: '#e4dfd4',
    });
    const back = stage.scene.add(new Plane('back', { depth: 0 }));
    back
      .add(
        new Shape(
          cutPaper(roundRect(1300, 2900), { seed: 1, jitter: 0 }),
          flat({ fill: '#e4dfd4' }),
          'paper',
        ),
      )
      .set({ x: 540, y: 960 });
    const p = stage.scene.add(new Plane('text', { depth: 0.5 }));
    const blocks: TextBlock[] = [];
    let right: TextBlock | null = null;
    // 帯は文字の寸法に合わせるので、フォントを読み込んでから組み立てる
    const build = () => {
      const add = <T extends Node>(n: T, x: number, y: number, rot = 0): T => {
        p.add(n).set({ x, y, rotation: rot });
        return n;
      };

      // 0. 見出し
      const head = new TextBlock(`TextBlock — ${FAMILY}（同梱）`, style(30, { letterSpacing: 1 }));
      blocks.push(head);
      add(head, 60, -120);

      // 1. 日本語の折り返しと禁則：同じ幅で、禁則なし（左）と TextBlock（右）
      const jp = `${BEATS[0]?.narration ?? ''}${BEATS[1]?.narration ?? ''}「${BEATS[2]?.title ?? ''}」を探す。`;
      const W = 420;
      const capA = caption('禁則なし（比較）');
      const capB = caption('TextBlock（句読点・語で折る）');
      blocks.push(capA, capB);
      add(capA, 60, 0);
      add(capB, 570, 0);
      const r = new TextBlock(jp, style(40), { width: W });
      right = r;
      blocks.push(r);
      add(new NaiveText(jp, style(40), W, () => r.ready), 60, 50);
      add(r, 570, 50);
      // 幅の目安線
      add(
        new Shape(
          cutPaper(roundRect(2, 480), { seed: 2, jitter: 0 }),
          flat({ fill: '#c9b9aa' }),
          'guideA',
        ),
        60 + W,
        290,
      );
      add(
        new Shape(
          cutPaper(roundRect(2, 480), { seed: 3, jitter: 0 }),
          flat({ fill: '#c9b9aa' }),
          'guideB',
        ),
        570 + W,
        290,
      );

      // 2. 英語（単語で折り返す）と、中央揃え
      const capC = caption('English / word wrap, centered');
      blocks.push(capC);
      add(capC, 60, 560);
      const en = new TextBlock(
        'The tide was out when we woke. Nobody knew the name of this place, not yet — but the fire would.',
        style(38, { align: 'center', lineHeight: 1.5 }),
        { width: 900 },
      );
      blocks.push(en);
      add(paperBand(en, 11), 90, 630);

      // 3. 傾けた帯（帯の大きさを文字に合わせる）
      const capD = caption('傾けた帯（寸法を測って紙を合わせる）');
      blocks.push(capD);
      add(capD, 60, 920);
      const tilt = new TextBlock(BEATS[3]?.narration ?? '', style(42, { lineHeight: 1.7 }), {
        width: 640,
      });
      blocks.push(tilt);
      add(paperBand(tilt, 21, 40), 170, 1050, -0.07);

      // 4. 大きさ 3 種
      const capE = caption('大きさ 28 / 44 / 72（設計空間の単位）');
      blocks.push(capE);
      add(capE, 60, 1330);
      let y = 1390;
      for (const size of [28, 44, 72]) {
        const t = new TextBlock(
          `${size}${SP}${BEATS[4]?.title ?? ''}。ひとつの火に寄る。`,
          style(size),
          { width: 960 },
        );
        blocks.push(t);
        add(t, 60, y);
        y += size * 1.6 * (size === 72 ? 2 : 1) + 24;
      }

      // 5. 字間と行間
      const capF = caption('字間 +8、行間 2.0');
      blocks.push(capF);
      add(capF, 60, 1880);
      const wide = new TextBlock(
        BEATS[5]?.narration ?? '',
        style(34, { letterSpacing: 8, lineHeight: 2 }),
        { width: 900 },
      );
      blocks.push(wide);
      add(wide, 60, 1930);
    };

    (window as unknown as { __text: unknown }).__text = {
      fonts: () => {
        const out: string[] = [];
        document.fonts.forEach((f) => {
          if (f.status === 'loaded') out.push(`${f.family} ${f.weight}`);
        });
        return {
          loadedFaces: out.length,
          sample: out.slice(0, 5),
          ready: blocks.every((b) => b.ready),
          failed: blocks.filter((b) => b.failed).length,
        };
      },
      lines: () => right?.measure().lines.map((l) => l.text) ?? [],
    };

    const all = BEATS.slice(0, 6)
      .flatMap((b) => [b.narration, b.title])
      .join('');
    const sample = `${all}TextBlock — ${FAMILY}（同梱）禁則なし比較あり句読点語で折る English word wrap centered 傾けた帯寸法を測って紙を合わせる大きさ設計空間の単位字間行間ひとつの火に寄る。「」0123456789/+.,`;
    const before = Promise.all(
      [24, 28, 30, 34, 38, 40, 42, 44, 72].map((size) => loadFontFor(style(size), sample)),
    ).then(() => {
      build();
      return textReady([p]);
    });
    // 撮影の道具へ：読み込まれたフォントの面（同梱のものか、代わりのフォントでないか）を渡す
    void before.then(() => {
      const w = window as unknown as {
        __captureReport?: unknown;
        __text: { fonts(): unknown; lines(): string[] };
      };
      w.__captureReport ??= { fonts: w.__text.fonts(), kinsokuLines: w.__text.lines() };
    });
    return runLab(stage, q, { before });
  }, []);

  return <canvas ref={ref} className="full-canvas" />;
}
