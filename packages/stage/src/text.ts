// 文字：紙の帯や札に載せる文字を Canvas に描く。
//
//   const t = new TextBlock('波の音で目が覚めた。', {
//     family: 'Zen Maru Gothic', size: 44, lineHeight: 1.7, align: 'left', color: '#3c3833',
//   }, { width: 760 });
//   band.add(t);
//   await t.whenReady();           // 描く文字のぶんのフォントが読み込まれるまで描かない
//   const box = t.measure();       // { width, height, lines } … 帯の大きさを文字に合わせる
//
// - 横書き。width を指定すると折り返す。日本語は Intl.Segmenter で書記素に分け、基本的な禁則
//   （行頭に句読点・閉じ括弧・小さい仮名を置かない、行末に開き括弧を置かない）を守る。英語は単語で折り返す。
// - フォントはアプリが同梱したもの（@fontsource の CSS を import したもの）を family の名前で指定する。
//   日本語のフォントは文字の範囲ごとにファイルが分かれているので、描く文字列を指定して読み込みを待つ
//   （document.fonts.load）。済むまでは描かない。代わりのフォントで描いたままにしない。
// - 大きさ（size、letterSpacing、width）は設計空間の単位。拡大されても画面の画素で描くのでにじまない。
// - 帯の紙（背景）は Shape と素材で作る。TextBlock は文字だけを受け持つ。

import type { Rect } from './math.ts';
import type { DrawState } from './material.ts';
import { Node } from './node.ts';

export interface TextStyle {
  /** フォントの family（CSS の名前。例 'Zen Maru Gothic'） */
  family: string;
  /** 文字の大きさ（設計空間の単位） */
  size: number;
  weight?: number | string;
  /** 行の高さ（size の倍率）。既定 1.6 */
  lineHeight?: number;
  /** 字間（設計空間の単位）。既定 0 */
  letterSpacing?: number;
  /** 揃え。既定 'left' */
  align?: 'left' | 'center' | 'right';
  /** 文字の色。既定 '#333' */
  color?: string;
  /** 代わりのフォント（読み込みに失敗した場合も、これでは描かない。CSS の指定のためだけ） */
  fallback?: string;
  /** 字の線を太らせる幅（設計空間の単位）。同じ色の線で字の輪郭をなぞる。細い書体を小さい画面で読みやすくする。既定 0 */
  stroke?: number;
}

export interface TextBlockOptions {
  /** 折り返す幅（設計空間の単位）。省略で折り返さない（改行文字だけで改行） */
  width?: number | null;
  /** 原点の位置（箱の大きさに対する割合）。既定 0, 0（左上） */
  anchorX?: number;
  anchorY?: number;
  /** 行数の上限。超えた分は末尾を … にする。既定なし */
  maxLines?: number;
  name?: string;
}

export interface TextLine {
  text: string;
  width: number;
}

export interface TextMetrics {
  lines: TextLine[];
  /** いちばん長い行の幅 */
  width: number;
  /** 箱の幅（width を指定していればそれ、なければ行の最大幅） */
  boxWidth: number;
  height: number;
  lineHeight: number;
}

// ---------------------------------------------------------------------------
// 折り返し（純関数）

/** 行頭に置かない文字 */
export const NO_START = new Set([
  ...'、。，．,.）)]｝}」』】〕〉》〙〗’”'.split(''),
  ...'ゝゞヽヾ々ー〜～…‥・：；:;！？!?‼⁇⁈⁉%％'.split(''),
  ...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰㇱㇲㇳㇴㇵㇶㇷㇸㇹㇺㇻㇼㇽㇾㇿ'.split(''),
]);

/** 行末に置かない文字 */
export const NO_END = new Set('（(［[｛{「『【〔〈《〘〖‘“'.split(''));

/** 和文の文字（仮名・漢字・全角の記号）の範囲。コードポイントで持つ（ソースに全角空白を書かないため） */
const CJK_RANGES: readonly [number, number][] = [
  [0x3000, 0x30ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xf900, 0xfaff],
  [0xff00, 0xffef],
  [0x31f0, 0x31ff],
  [0x3200, 0x32ff],
];
const CJK = {
  test(s: string): boolean {
    const c = s.codePointAt(0) ?? 0;
    return CJK_RANGES.some(([a, b]) => c >= a && c <= b);
  },
};

function graphemes(s: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Seg) {
    return Array.from(new Seg('ja', { granularity: 'grapheme' }).segment(s), (x) => x.segment);
  }
  return Array.from(s);
}

const isSpace = (g: string) => /^\s+$/u.test(g);

/** g[i-1] と g[i] の間で改行してよいか。 */
export function canBreakBetween(prev: string, cur: string): boolean {
  if (NO_START.has(cur)) return false;
  if (NO_END.has(prev)) return false;
  if (isSpace(cur)) return false; // 空白の前では切らない（空白の後で切る）
  if (isSpace(prev)) return true;
  if (CJK.test(prev) || CJK.test(cur)) return true;
  if (prev === '-' || prev === '/' || prev === '—') return true;
  return false; // 欧文の単語の中
}

/** 改行してよい所で区切った「切れない塊」の列（空白は前の塊の末尾につく）。 */
export function clusters(paragraph: string): string[] {
  const g = graphemes(paragraph);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < g.length; i++) {
    const ch = g[i] as string;
    if (i > 0 && canBreakBetween(g[i - 1] as string, ch)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  if (cur !== '') out.push(cur);
  return out;
}

/**
 * 文字列を行に分ける。measure(s) は s の幅（字間を除く）、letterSpacing は 1 書記素あたりの字間。
 * maxWidth が null なら改行文字だけで分ける。
 *
 * 折り方の優先順位（段落＝改行文字で区切った 1 つずつに）：
 * 1. 改行文字では必ず改行する。
 * 2. 句読点（。、！？ など）の直後だけで折って全行が幅に収まるなら、そう折る（意味の切れ目）。
 * 3. 収まらなければ、語の区切り（Intl.Segmenter の word）で折る。語の途中では折らない。
 * 4. それでも幅を越える長い語だけ、文字単位＋禁則で折る（breakLinesByChar と同じ規則）。
 */
export function breakLines(
  text: string,
  maxWidth: number | null,
  measure: (s: string) => number,
  letterSpacing = 0,
): TextLine[] {
  const width = widthFn(measure, letterSpacing);
  const lines: TextLine[] = [];
  for (const para of text.split('\n')) {
    if (maxWidth === null) {
      lines.push({ text: para, width: width(para) });
      continue;
    }
    const phrases = phraseUnits(para);
    const units = phrases.every((u) => width(u) <= maxWidth + 1e-6) ? phrases : wordUnits(para);
    for (const t of packUnits(units, maxWidth, width)) lines.push({ text: t, width: width(t) });
  }
  return lines;
}

/** 文字単位＋禁則だけで折る（語の区切りを見ない）。比較と、長い語の割り方に使う。 */
export function breakLinesByChar(
  text: string,
  maxWidth: number | null,
  measure: (s: string) => number,
  letterSpacing = 0,
): TextLine[] {
  const width = widthFn(measure, letterSpacing);
  const lines: TextLine[] = [];
  for (const para of text.split('\n')) {
    if (maxWidth === null) {
      lines.push({ text: para, width: width(para) });
      continue;
    }
    const { done, rest } = packClusters(clusters(para), '', maxWidth, width);
    for (const t of [...done, rest.trimEnd()]) lines.push({ text: t, width: width(t) });
  }
  return lines;
}

function widthFn(measure: (s: string) => number, letterSpacing: number) {
  return (s: string) => {
    const t = s.trimEnd();
    if (t === '') return 0;
    return measure(t) + letterSpacing * Math.max(0, graphemes(t).length - 1);
  };
}

/** 意味の切れ目の後ろに置く文字（この直後で折る） */
const PHRASE_END = new Set('。、！？，．!?‼⁇⁈⁉'.split(''));

/** 句読点の直後で区切った句の列。句読点に続く閉じ括弧・行頭に置かない文字・空白は前の句につく。 */
export function phraseUnits(paragraph: string): string[] {
  const g = graphemes(paragraph);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < g.length; i++) {
    const ch = g[i] as string;
    cur += ch;
    if (!PHRASE_END.has(ch)) continue;
    while (i + 1 < g.length && (NO_START.has(g[i + 1] as string) || isSpace(g[i + 1] as string))) {
      i++;
      cur += g[i] as string;
    }
    out.push(cur);
    cur = '';
  }
  if (cur !== '') out.push(cur);
  return out;
}

/**
 * 語の区切り（Intl.Segmenter の word）で区切った「途中で折らない」語の列。
 * 空白と、行頭に置かない文字で始まる語は前の語に、行末に置かない文字で終わる語は次の語につく。
 */
export function wordUnits(paragraph: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (!Seg) return clusters(paragraph);
  const segs = Array.from(
    new Seg('ja', { granularity: 'word' }).segment(paragraph),
    (x) => x.segment,
  );
  const out: string[] = [];
  let carry = '';
  for (const seg of segs) {
    const first = graphemes(seg)[0] ?? '';
    const prev = out[out.length - 1];
    if (carry === '' && prev !== undefined && (isSpace(seg) || NO_START.has(first))) {
      out[out.length - 1] = prev + seg;
    } else {
      out.push(carry + seg);
      carry = '';
    }
    const last = out[out.length - 1] ?? '';
    const lg = graphemes(last);
    if (NO_END.has(lg[lg.length - 1] ?? '')) carry = out.pop() ?? '';
  }
  if (carry !== '') out.push(carry);
  return joinBunsetsu(out);
}

type Script = 'hira' | 'kata' | 'kanji' | 'other';
function scriptOf(ch: string): Script {
  const c = ch.codePointAt(0) ?? 0;
  if (c >= 0x3041 && c <= 0x309f) return 'hira';
  if (c >= 0x30a0 && c <= 0x30ff) return 'kata';
  if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || c === 0x3005) return 'kanji';
  return 'other';
}

/**
 * 日本語の語の区切りは細かい（「誰／も」「覚／め／た」）。文節に近づけるため、
 * ひらがなだけの語（助詞・送り仮名）と、同じ文字種が続く語（漢字＋漢字、カタカナ＋カタカナ）を前の語につなぐ。
 * 前の語が句読点か空白で終わるときはつながない。
 */
function joinBunsetsu(units: string[]): string[] {
  const out: string[] = [];
  for (const u of units) {
    const prev = out[out.length - 1];
    if (prev !== undefined) {
      const pg = graphemes(prev);
      const last = pg[pg.length - 1] ?? '';
      const ug = graphemes(u);
      const first = ug[0] ?? '';
      const open = last !== '' && !PHRASE_END.has(last) && !isSpace(last);
      const allHira = ug.every((g) => scriptOf(g) === 'hira' || NO_START.has(g));
      const s = scriptOf(first);
      const sameRun = (s === 'kanji' || s === 'kata') && s === scriptOf(last);
      if (open && (allHira || sameRun)) {
        out[out.length - 1] = prev + u;
        continue;
      }
    }
    out.push(u);
  }
  return out;
}

/** 塊を貪欲に行へ詰める。1 つで幅を越える塊は、文字単位＋禁則で割る。 */
function packUnits(units: string[], maxWidth: number, width: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const u of units) {
    const cand = line + u;
    if (line === '' || width(cand) <= maxWidth + 1e-6) {
      line = cand;
    } else {
      lines.push(line.trimEnd());
      line = u.trimStart();
    }
    if (width(line) > maxWidth + 1e-6) {
      // 長い語：文字単位＋禁則で割る（直前までの行は前の行として確定する）
      const { done, rest } = packClusters(clusters(line), '', maxWidth, width);
      lines.push(...done);
      line = rest;
    }
  }
  lines.push(line.trimEnd());
  return lines;
}

/** 文字単位＋禁則の塊を行に詰める。確定した行と、詰めかけの最後の行を返す。 */
function packClusters(
  cs: string[],
  initial: string,
  maxWidth: number,
  width: (s: string) => number,
): { done: string[]; rest: string } {
  const done: string[] = [];
  let line = initial;
  for (const c of cs) {
    const cand = line + c;
    if (line === '' || width(cand) <= maxWidth + 1e-6) {
      line = cand;
      // 1 つの塊だけで幅を越えるなら、書記素ごとに割る（長い単語・URL）
      if (line === c && width(c) > maxWidth) {
        const parts = splitLong(c, maxWidth, width);
        for (const p of parts.slice(0, -1)) done.push(p);
        line = parts[parts.length - 1] ?? '';
      }
      continue;
    }
    done.push(line.trimEnd());
    line = c.trimStart();
  }
  return { done, rest: line };
}

function splitLong(s: string, maxWidth: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const g of graphemes(s)) {
    if (cur !== '' && width(cur + g) > maxWidth) {
      out.push(cur);
      cur = '';
    }
    cur += g;
  }
  out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------
// フォント

/** CSS の font の指定（大きさは設計空間の単位を px として書く。ctx の変換で拡大される）。 */
export function fontSpec(style: TextStyle): string {
  const w = style.weight ?? 400;
  const fb = style.fallback ?? 'sans-serif';
  return `${w} ${style.size}px "${style.family}", ${fb}`;
}

/**
 * 描く文字列に要るぶんのフォントを読み込む。読み込めたら true。
 * フォントが見つからない（同梱されていない）ときは false（代わりのフォントでは描かないこと）。
 */
export async function loadFontFor(style: TextStyle, text: string): Promise<boolean> {
  if (typeof document === 'undefined' || !document.fonts) return true;
  const spec = `${style.weight ?? 400} ${style.size}px "${style.family}"`;
  const sample = text.replace(/\s+/gu, '') || 'あ';
  try {
    const faces = await document.fonts.load(spec, sample);
    return faces.length > 0 && document.fonts.check(spec, sample);
  } catch {
    return false;
  }
}

/** 描く文字列に要るフォントが、すでに読み込まれているか（同期）。 */
export function fontLoadedSync(style: TextStyle, text: string): boolean {
  if (typeof document === 'undefined' || !document.fonts) return true;
  const spec = `${style.weight ?? 400} ${style.size}px "${style.family}"`;
  const sample = text.replace(/\s+/gu, '') || 'あ';
  let found = false;
  document.fonts.forEach((f) => {
    if (f.status === 'loaded' && f.family.replace(/["']/g, '') === style.family) found = true;
  });
  if (!found) return false;
  try {
    return document.fonts.check(spec, sample);
  } catch {
    return false;
  }
}

let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
function measurer() {
  if (measureCtx) return measureCtx;
  if (typeof OffscreenCanvas !== 'undefined') {
    measureCtx = new OffscreenCanvas(4, 4).getContext('2d');
  } else if (typeof document !== 'undefined') {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  return measureCtx;
}

// ---------------------------------------------------------------------------
// TextBlock

export class TextBlock extends Node {
  private _text: string;
  private _style: TextStyle;
  private _width: number | null;
  anchorX: number;
  anchorY: number;
  maxLines: number | null;
  /** フォントが読み込めて、描ける状態か */
  ready = false;
  /** フォントを読み込めなかった（同梱されていない） */
  failed = false;
  /** 読み込みが済んだら呼ばれる（画面を描き直すのに使う） */
  onReady: ((t: TextBlock) => void) | null = null;
  private metrics: TextMetrics | null = null;
  private loading: Promise<void> = Promise.resolve();
  private loadId = 0;

  constructor(text: string, style: TextStyle, o: TextBlockOptions = {}) {
    super(o.name ?? 'text');
    this._text = text;
    this._style = style;
    this._width = o.width ?? null;
    this.anchorX = o.anchorX ?? 0;
    this.anchorY = o.anchorY ?? 0;
    this.maxLines = o.maxLines ?? null;
    this.reload();
  }

  get text(): string {
    return this._text;
  }
  set text(v: string) {
    if (v === this._text) return;
    this._text = v;
    this.reload();
  }

  get style(): TextStyle {
    return this._style;
  }
  set style(v: TextStyle) {
    this._style = v;
    this.reload();
  }

  get width(): number | null {
    return this._width;
  }
  set width(v: number | null) {
    this._width = v;
    this.metrics = null;
    this.invalidate();
  }

  /** 描く文字のぶんのフォントの読み込みを待つ。 */
  whenReady(): Promise<void> {
    return this.loading;
  }

  /** 文字の寸法（ローカル座標）。フォントが読み込めてから正しい値になる。 */
  measure(): TextMetrics {
    if (this.metrics) return this.metrics;
    const s = this._style;
    const ctx = measurer();
    const font = fontSpec(s);
    const measure = (str: string) => {
      if (!ctx) return str.length * s.size; // テスト環境など
      ctx.font = font;
      return ctx.measureText(str).width;
    };
    let lines = breakLines(this._text, this._width, measure, s.letterSpacing ?? 0);
    if (this.maxLines !== null && lines.length > this.maxLines) {
      lines = lines.slice(0, this.maxLines);
      const last = lines[lines.length - 1] as TextLine;
      last.text = `${last.text.slice(0, Math.max(0, last.text.length - 1))}…`;
      last.width = measure(last.text);
    }
    const lh = s.size * (s.lineHeight ?? 1.6);
    const width = Math.max(0, ...lines.map((l) => l.width));
    this.metrics = {
      lines,
      width,
      boxWidth: this._width ?? width,
      height: lines.length * lh,
      lineHeight: lh,
    };
    return this.metrics;
  }

  override localBounds(): Rect {
    const m = this.measure();
    return {
      x: -this.anchorX * m.boxWidth,
      y: -this.anchorY * m.height,
      width: m.boxWidth,
      height: m.height,
    };
  }

  override hitTest(x: number, y: number): boolean {
    const b = this.localBounds();
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  }

  override drawSelf(ctx: CanvasRenderingContext2D, state: DrawState): void {
    void state;
    if (!this.ready) return;
    const s = this._style;
    const m = this.measure();
    const b = this.localBounds();
    ctx.font = fontSpec(s);
    ctx.fillStyle = s.color ?? '#333';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const ls = s.letterSpacing ?? 0;
    const stroke = s.stroke ?? 0;
    if (stroke > 0) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = stroke;
      ctx.lineJoin = 'round';
    }
    const put = (t: string, x: number, y: number) => {
      if (stroke > 0) ctx.strokeText(t, x, y);
      ctx.fillText(t, x, y);
    };
    m.lines.forEach((line, i) => {
      const align = s.align ?? 'left';
      const x0 =
        align === 'center'
          ? b.x + (m.boxWidth - line.width) / 2
          : align === 'right'
            ? b.x + m.boxWidth - line.width
            : b.x;
      const y = b.y + m.lineHeight * (i + 0.5);
      if (ls === 0) {
        put(line.text, x0, y);
        return;
      }
      let x = x0;
      for (const g of graphemes(line.text)) {
        put(g, x, y);
        x += ctx.measureText(g).width + ls;
      }
    });
  }

  private reload(): void {
    this.metrics = null;
    const id = ++this.loadId;
    this.failed = false;
    // すでに読み込み済みなら、その場で描ける（連番の書き出しで 1 コマ目から文字が出るように）
    this.ready = fontLoadedSync(this._style, this._text);
    this.invalidate();
    if (this.ready) {
      this.loading = Promise.resolve();
      return;
    }
    this.loading = loadFontFor(this._style, this._text).then((ok) => {
      if (id !== this.loadId) return;
      this.metrics = null; // 本物のフォントで測り直す
      this.ready = ok;
      this.failed = !ok;
      this.invalidate();
      if (!ok && typeof console !== 'undefined') {
        console.warn(`TextBlock: フォント "${this._style.family}" を読み込めない（描かない）`);
      }
      if (ok) this.onReady?.(this);
    });
  }
}

/** いくつかの TextBlock の読み込みをまとめて待つ。 */
export function textReady(nodes: Iterable<Node>): Promise<void> {
  const list: Promise<void>[] = [];
  const visit = (n: Node) => {
    if (n instanceof TextBlock) list.push(n.whenReady());
    for (const c of n.children) visit(c);
  };
  for (const n of nodes) visit(n);
  return Promise.all(list).then(() => undefined);
}
