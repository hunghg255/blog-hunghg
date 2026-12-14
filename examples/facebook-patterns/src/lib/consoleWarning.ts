/**
 * Cảnh báo Self-XSS trong console: khi người dùng mở công cụ dành cho nhà phát triển, in một
 * dòng "Dừng lại!" thật to, giải thích rằng ai bảo dán gì vào đây là đang lừa họ.
 *
 * Viết lại từ module Chromedome của Facebook. Bản gốc:
 * - chỉ chạy ở cửa sổ trên cùng và khi `document.domain` khớp tên miền của mình;
 * - in bằng `%c` (có CSS) nếu thấy `window.chrome` hoặc `window.safari`, còn lại in chữ "Stop!"
 *   vẽ bằng ký tự (ASCII art) ghép cạnh đoạn giải thích đã cắt dòng;
 * - mỗi dòng in trong một `setTimeout` riêng.
 * Hai chỗ hụt của nhánh ASCII: đoạn giải thích dài hơn hình vẽ thì đọc `.length` của dòng hình
 * không tồn tại và ném TypeError; chữ không có dấu cách (tiếng Nhật, tiếng Trung, tiếng Thái)
 * không cắt được, dính thành một dòng rất dài. `legacyPlainLines` giữ đúng cách đó.
 */

export interface WarningText {
  title: string;
  body: string;
  more: string;
}

/** Một lần gọi console.log: danh sách đối số. */
export type ConsoleCall = unknown[];

const BASE = 'font-family: system-ui, sans-serif; font-size: 16px;';
export const TITLE_CSS = `${BASE} font-size: 44px; font-weight: 700; color: #e41e3f; -webkit-text-stroke: 1px #000;`;
export const BODY_CSS = BASE;

export const STOP_ART = [
  ' ____  _                 _ ',
  '/ ___|| |_ ___  _ __    | |',
  "\\___ \\| __/ _ \\| '_ \\   | |",
  ' ___) | || (_) | |_) |  |_|',
  '|____/ \\__\\___/| .__/   (_)',
  '               |_|         ',
];

/** Có nên in cảnh báo ở trang này không: cửa sổ trên cùng, tên miền đúng là của mình. */
export function shouldWarn(env: { isTop: boolean; hostname: string }, domains: string[]): boolean {
  if (!env.isTop) return false;
  const host = env.hostname.toLowerCase().replace(/\.$/, '');
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Bản có CSS: mỗi phần một lần gọi, `%c` gắn kiểu cho phần chữ ngay sau nó. */
export function styledCalls(t: WarningText): ConsoleCall[] {
  return [
    [`%c${t.title}`, TITLE_CSS],
    [`%c${t.body}`, BODY_CSS],
    [`%c${t.more}`, BODY_CSS],
  ];
}

/** Độ rộng hiển thị của một chuỗi: chữ CJK, kana và chữ Hàn chiếm hai ô trong font đơn cách. */
export function displayWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    w += (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xff60) ? 2 : 1;
  }
  return w;
}

/**
 * Cắt chữ thành dòng không quá `width` ô. Ưu tiên cắt ở ranh giới từ theo `Intl.Segmenter`
 * (biết cả chữ không dùng dấu cách); từ dài hơn một dòng thì cắt theo ký tự.
 */
export function wrapText(text: string, width: number, locale?: string): string[] {
  const words: string[] = [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(locale, { granularity: 'word' });
    for (const s of seg.segment(text)) words.push(s.segment);
  } else {
    words.push(...text.split(/(\s+)/));
  }
  const lines: string[] = [];
  let line = '';
  const push = () => {
    if (line.trim()) lines.push(line.trimEnd());
    line = '';
  };
  for (const word of words) {
    if (/^\s+$/.test(word)) {
      if (line) line += ' ';
      continue;
    }
    if (displayWidth(line + word) <= width) {
      line += word;
      continue;
    }
    push();
    if (displayWidth(word) <= width) {
      line = word;
      continue;
    }
    for (const ch of word) {
      if (displayWidth(line + ch) > width) push();
      line += ch;
    }
  }
  push();
  return lines;
}

/** Bản chữ thường: hình vẽ bên trái, chữ bên phải, căn giữa theo chiều dọc, cột nào dài hơn cũng được. */
export function plainLines(t: WarningText, opts: { art?: string[]; width?: number; gap?: number; locale?: string } = {}): string[] {
  const art = opts.art ?? STOP_ART;
  const text = wrapText(t.body, opts.width ?? 40, opts.locale);
  const artWidth = Math.max(...art.map(displayWidth));
  const rows = Math.max(art.length, text.length);
  const artTop = Math.floor((rows - art.length) / 2);
  const textTop = Math.floor((rows - text.length) / 2);
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    const left = art[r - artTop] ?? '';
    const right = text[r - textTop] ?? '';
    out.push((left + ' '.repeat(artWidth - displayWidth(left) + (opts.gap ?? 4)) + right).trimEnd());
  }
  return [...out, '', t.more];
}

export interface InstallOptions {
  /** Bắt buộc in chữ thường (ví dụ khi biết console không hiểu %c). */
  plain?: boolean;
  locale?: string;
  schedule?: (fn: () => void) => void;
}

/**
 * In cảnh báo. Mọi trình duyệt đang được hỗ trợ đều hiểu `%c`, nên mặc định in bản có CSS.
 * Lên lịch qua `setTimeout` để dòng in ra nằm sau các log lúc tải trang và không trỏ về dòng code
 * của module (DevTools hiện nguồn của lần gọi; gọi từ callback thì nguồn ít gây tò mò hơn).
 */
export function installConsoleWarning(out: Pick<Console, 'log'>, t: WarningText, opts: InstallOptions = {}): ConsoleCall[] {
  const calls = opts.plain ? [[`\n${plainLines(t, { locale: opts.locale }).join('\n')}\n`]] : styledCalls(t);
  const schedule = opts.schedule ?? ((fn) => setTimeout(fn, 0));
  schedule(() => {
    for (const c of calls) out.log(...c);
  });
  return calls;
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

/** Bản gốc chỉ tin `%c` khi thấy `window.chrome` hoặc `window.safari`; Firefox rơi vào nhánh ASCII. */
export function legacySupportsStyles(win: { chrome?: unknown; safari?: unknown }): boolean {
  return !!(win.chrome || win.safari);
}

export function legacyShouldWarn(isTop: boolean, documentDomain: string | null): boolean {
  return isTop && documentDomain != null && /(^|\.)facebook\.(com|sg)$/.test(documentDomain);
}

/** Ghép hình và chữ như bản gốc. Ném TypeError khi chữ có nhiều dòng hơn hình. */
export function legacyPlainLines(body: string, art: string[] = STOP_ART, more = ''): string[] {
  const a = [...art];
  const d = body.match(/.{35}.+?\s+|.+$/g);
  if (d != null) {
    const top = Math.floor(Math.max(0, (a.length - d.length) / 2));
    for (let e = 0; e < a.length || e < d.length; e++) {
      const f = a[e];
      a[e] = f + new Array(45 - f.length).join(' ') + (d[e - top] || '');
    }
  }
  return [...a, '', more];
}
