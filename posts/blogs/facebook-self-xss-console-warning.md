---
title: 'Học từ Facebook #303: Chữ "Dừng lại!" trong console chống Self-XSS: %c chỉ khi thấy window.chrome, chữ vẽ bằng ký tự cắt dòng bằng regex, và đoạn dài hơn hình vẽ thì ném TypeError'
description: 'Chromedome là module in cảnh báo Self-XSS khi người dùng mở công cụ dành cho nhà phát triển trên Facebook. Bài này đọc cách nó chọn giữa console.log có CSS và chữ vẽ bằng ký tự, rồi ba chỗ hụt: đoán hỗ trợ %c bằng window.chrome, regex cắt dòng không biết tiếng Nhật, và vòng ghép đọc dòng hình không tồn tại. Bản viết lại kiểm tên miền chặt hơn, cắt dòng bằng Intl.Segmenter và đo độ rộng chữ CJK.'
date: '2026-12-24T20:10'
series: facebook
seriesOrder: 303
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-self-xss-console-warning.png
tags: ['facebook', 'security', 'devtools', 'console', 'i18n']
---

Mở DevTools trên Facebook, tab Console hiện một dòng chữ đỏ rất to "Dừng lại!", rồi một đoạn giải thích: đây là công cụ cho nhà phát triển, ai bảo bạn dán gì vào đây để "hack" tài khoản người khác là đang lừa bạn. Kiểu lừa đó có tên là Self-XSS: nạn nhân tự tay chạy mã của kẻ xấu trong phiên đăng nhập của chính mình, nên không lớp bảo vệ nào ở phía máy chủ chặn được.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), module `Chromedome` lo dòng chữ đó, dài khoảng 60 dòng. Chuỗi cảnh báo đi qua hệ thống dịch fbt, nên bundle tôi đọc có sẵn bản tiếng Việt. Ý tưởng đáng học, còn phần in chữ thường cho trình duyệt "không hỗ trợ CSS" thì có ba chỗ hụt khá điển hình của việc vẽ chữ bằng ký tự.

> [!TIP]
> **Tóm tắt**
> - Chỉ in ở cửa sổ trên cùng và khi `document.domain` khớp tên miền của mình, để trang nhúng hay bản sao không có dòng cảnh báo giả danh.
> - Có `window.chrome` hoặc `window.safari` thì in bằng `console.log('%c…', css)`, mỗi phần trong một `setTimeout`. Không có thì in chữ "Stop" vẽ bằng ký tự, ghép cạnh đoạn giải thích đã cắt dòng.
> - Firefox có hỗ trợ `%c` nhưng không có `window.chrome`, nên rơi vào nhánh chữ thường.
> - Regex cắt dòng `/.{35}.+?\s+|.+$/g` cần dấu cách: tiếng Nhật thành một dòng dài 117 ký tự. Đoạn giải thích nhiều dòng hơn hình vẽ thì vòng ghép đọc `.length` của dòng hình không có và ném TypeError.
> - Bản viết lại: kiểm tên miền theo hậu tố có dấu chấm, mặc định in bản có CSS, cắt dòng bằng `Intl.Segmenter`, đo chữ CJK là hai ô, cột nào dài hơn cũng căn được.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/self-xss-console-warning" title="Demo Cảnh báo Self-XSS trong console" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/self-xss-console-warning" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/consoleWarning.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/consoleWarning.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo mô phỏng ba trình duyệt. Chọn "Firefox" để thấy bản gốc đi nhánh chữ thường dù Firefox hiểu `%c`. Với "Tiếng Việt", ô "Dòng dài nhất (ô)" ghi 86 cho bản gốc và 71 cho bản mới. Chọn "日本語 (không có dấu cách)": bản gốc dồn cả đoạn vào một dòng 117 ký tự (190 ô, vì mỗi chữ Nhật chiếm hai ô) và ô "Kết quả" ghi "tràn ngang", bản mới cắt thành bốn dòng không quá 40 ô. Chọn "English (bản dài)": bản gốc ném lỗi "Cannot read properties of undefined (reading 'length')", bản mới in 16 dòng với hình vẽ căn giữa cột trái. Nút "Đang xem ASCII bản gốc" đổi qua lại giữa hai bản, còn "In ra console thật" in cả hai kiểu vào console của chính trình duyệt bạn đang dùng, mở DevTools để xem.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// Chromedome (rút gọn, tên đặt lại)
function start() {
  if (top !== window || document.domain == null || !/(^|\.)facebook\.(com|sg)$/.test(document.domain)) return;
  const title = fbt('Dừng lại!');
  const body  = fbt('Đây là một tính năng của trình duyệt dành cho các nhà phát triển. …');
  const more  = fbt('Xem {url} để biết thêm thông tin.', [param('url', 'https://…/selfxss')]);

  if (window.chrome || window.safari) {
    const base = 'font-family:helvetica; font-size:20px; ';
    [[title, base + 'font-size:50px; font-weight:bold; color:red; -webkit-text-stroke:1px black;'],
     [body, base], [more, base], ['', '']]
      .map(([text, css]) => setTimeout(console.log.bind(console, '\n%c' + text.toString(), css)));
  } else {
    const art = [/* 12 dòng chữ "Stop" vẽ bằng ký tự */];
    const lines = body.toString().match(/.{35}.+?\s+|.+$/g);
    if (lines != null) {
      const top = Math.floor(Math.max(0, (art.length - lines.length) / 2));
      for (let i = 0; i < art.length || i < lines.length; i++) {
        const left = art[i];
        art[i] = left + new Array(45 - left.length).join(' ') + (lines[i - top] || '');
      }
    }
    console.log('\n\n\n' + art.join('\n') + '\n\n' + more.toString() + '\n');
  }
}
```

## Bên trong: tại sao cần dòng chữ này, và ba chỗ hụt

**Self-XSS là lừa người, không phải lừa máy.** Kịch bản quen thuộc: "dán đoạn này vào console để xem ai đã vào trang của bạn" hoặc "để nhận xu miễn phí". Đoạn mã chạy với cookie và quyền của nạn nhân: gửi tin nhắn hàng loạt, kết bạn, đổi cài đặt. CSP, HttpOnly cookie hay kiểm tra CSRF đều không giúp, vì chính người dùng là người chạy mã trong trang thật. Thứ duy nhất chặn được là người dùng dừng lại trước khi dán, nên dòng chữ phải to, đỏ, nằm đúng chỗ họ sắp dán, và nói bằng ngôn ngữ của họ.

**Kiểm cửa sổ và tên miền.** `top !== window` bỏ qua khung nhúng: một trang khác nhúng Facebook trong iframe không làm console của trang đó có cảnh báo. Regex `(^|\.)facebook\.(com|sg)$` bỏ qua bản sao chạy dưới tên miền khác. Phần này đúng. `document.domain` thì đã bị đánh dấu không nên dùng (setter bị gỡ dần ở các trình duyệt), getter vẫn trả hostname, nhưng `location.hostname` rõ nghĩa hơn.

**`setTimeout` cho từng dòng.** DevTools ghi nguồn của mỗi lần gọi `console.log` (tên tệp và số dòng ở bên phải). Gọi qua `setTimeout(console.log.bind(…))` thì nguồn là nơi trình duyệt chạy callback, không trỏ vào module, và dòng chữ nằm sau các log lúc tải trang (đây là suy luận của tôi về lý do, code không có chú thích).

**1. Đoán `%c` bằng `window.chrome`.** `%c` được Chrome, Safari, Firefox và Edge hỗ trợ từ nhiều năm nay. Kiểm `window.chrome || window.safari` loại Firefox ra, nên người dùng Firefox nhận bản chữ thường, xấu hơn và, như dưới đây, dễ vỡ hơn. Kiểm tính năng bằng một đối tượng toàn cục chỉ có ở vài trình duyệt là cách đoán, không phải kiểm tra.

**2. Regex cắt dòng cần dấu cách.** `.{35}.+?\s+` nghĩa là "35 ký tự, thêm ít nhất một ký tự, tới dấu cách gần nhất". Tiếng Nhật, tiếng Trung và tiếng Thái không dùng dấu cách giữa các từ, nên vế đầu không bao giờ khớp và vế `.+$` nuốt cả đoạn thành một dòng. Hơn nữa regex đếm ký tự, không đếm độ rộng: một chữ Nhật chiếm hai ô trong font đơn cách, nên cột chữ tiếng Việt và tiếng Nhật lệch nhau dù cùng số ký tự.

**3. Đoạn dài hơn hình thì ném lỗi.** Vòng lặp chạy tới `max(số dòng hình, số dòng chữ)`. Khi chữ nhiều dòng hơn, `art[i]` là `undefined` và `left.length` ném TypeError. Nhánh căn giữa cũng chỉ tính cho trường hợp hình dài hơn chữ (`Math.max(0, …)`): chữ dài hơn thì hình luôn đứng trên cùng. Bản tiếng Việt khoảng 6 dòng, hình 12 dòng, nên lỗi không lộ; một bản dịch dài hơn, hoặc một lần sửa câu chữ, là đủ.

## Viết lại

::: spoiler `src/lib/consoleWarning.ts`: in cảnh báo Self-XSS, cắt dòng theo từ và độ rộng hiển thị
```ts /**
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
```
:::

## Đi qua code

**`shouldWarn({ isTop, hostname }, domains)`** so hostname với danh sách tên miền: bằng hẳn, hoặc kết thúc bằng `.` cộng tên miền. `m.example.com` khớp `example.com`, `evilexample.com` thì không. Dấu chấm cuối (`example.com.`, tên miền tuyệt đối hợp lệ) được bỏ trước khi so. Nhận danh sách thay vì regex viết cứng để dùng được cho nhiều tên miền.

**`styledCalls(t)`** trả danh sách đối số cho từng lần `console.log`, mỗi phần một `%c`. Tách ra thành dữ liệu để test được mà không cần console thật.

**`displayWidth(s)`** đếm hai ô cho các khoảng Unicode của Hangul, CJK, kana và ký tự toàn độ rộng, một ô cho phần còn lại. Đây là bản gọn của thuộc tính East Asian Width; đủ cho chữ cảnh báo, không đủ cho emoji ghép (xem phần edge case).

**`wrapText(text, width, locale)`** tách từ bằng `Intl.Segmenter` với `granularity: 'word'`. Segmenter biết ranh giới từ của tiếng Nhật, tiếng Thái dựa trên từ điển, nên `これは開発者向けの…` được tách thành các từ thật. Gom từ vào dòng tới khi vượt `width` ô; từ dài hơn cả một dòng (một URL) thì cắt theo ký tự. Môi trường không có Segmenter thì quay về tách theo dấu cách.

**`plainLines(t, opts)`** ghép hình bên trái, chữ bên phải. Số hàng là `max` của hai cột, và mỗi cột tự căn giữa trong số hàng đó, nên hình dài hơn hay chữ dài hơn đều ra đẹp. Khoảng đệm tính theo độ rộng hiển thị chứ không theo `length`.

**`installConsoleWarning(out, t, opts)`** in bản có CSS trừ khi được bảo `plain`. Nhận `out` (thường là `console`) và `schedule` (mặc định `setTimeout(…, 0)`) qua tham số để test chạy đồng bộ.

**`legacySupportsStyles`, `legacyShouldWarn`, `legacyPlainLines`** giữ hành vi bản gốc. Hình vẽ trong repo là hình tôi tự vẽ (6 dòng), không phải hình 12 dòng của bản gốc, nên lỗi ở bản gốc lộ ra với đoạn dài hơn 6 dòng thay vì 12.

## Tại sao không làm cách khác?

**Phát hiện DevTools đang mở rồi làm gì đó.** Có nhiều mẹo đoán DevTools mở (so `outerWidth - innerWidth`, getter của đối tượng được log). Chúng không ổn định, và chặn người dùng dùng DevTools trên trang của chính họ là vô lý. Một dòng chữ không làm phiền nhà phát triển thật, mà vẫn đúng chỗ với người sắp bị lừa.

**Ghi đè `console.log` hay chặn dán.** Chrome tự có cơ chế: lần đầu dán vào console, nó yêu cầu gõ "allow pasting" (theo tôi biết, từ khoảng năm 2023). Đó là lớp bảo vệ của trình duyệt, tốt hơn mọi thứ trang có thể tự làm. Dòng cảnh báo của trang là lớp thứ hai, có thêm ngữ cảnh "trang này sẽ không bao giờ bảo bạn làm vậy".

**Chỉ in bản chữ thường cho mọi trình duyệt.** Chữ đỏ 44px nhìn khác hẳn log thường, đó chính là điều cần. Bản chữ thường chỉ nên là dự phòng cho console không hiểu `%c` (một số môi trường nhúng, công cụ đọc log từ xa).

## Edge case và cạm bẫy

- **Emoji và chữ ghép.** `displayWidth` đếm theo code point; emoji ghép bằng ZWJ hay cờ quốc gia sẽ bị tính sai. Chữ cảnh báo không nên có emoji, và nếu có, dùng `Intl.Segmenter` với `granularity: 'grapheme'` để đếm.
- **Font của console không đơn cách.** Một số theme DevTools hay console nhúng dùng font tỉ lệ; khi đó mọi kiểu căn cột bằng dấu cách đều lệch. Đây là thêm một lý do để mặc định dùng bản có CSS.
- **Đoạn dịch có xuống dòng sẵn.** `wrapText` coi `\n` là khoảng trắng. Nếu bản dịch cố ý xuống dòng, tách theo `\n` trước rồi cắt từng đoạn.
- **CSP chặn inline style.** `%c` trong console không bị CSP ảnh hưởng, vì đó là chỉ dẫn hiển thị của DevTools chứ không phải style của trang.
- **Bản sao trang lừa đảo.** Kiểm tên miền ngăn cảnh báo thật xuất hiện trên bản sao, nhưng ngược lại, bản sao có thể tự in cảnh báo giả với nội dung khác. Không có cách chống từ phía trang thật; đó là việc của trình duyệt và bộ lọc lừa đảo.

## Dùng trong dự án

```ts
import { installConsoleWarning, shouldWarn } from './lib/consoleWarning';

const MESSAGES = {
  vi: { title: 'Dừng lại!', body: 'Đây là công cụ dành cho nhà phát triển. Nếu ai đó bảo bạn dán mã vào đây, đó là lừa đảo và họ sẽ chiếm được tài khoản của bạn.', more: 'Xem thêm: https://example.com/an-toan' },
  ja: { title: 'ストップ！', body: 'これは開発者向けのブラウザー機能です。誰かにここへ何かを貼り付けるよう言われた場合、それは詐欺です。', more: '詳しくは https://example.com/safety' },
};

export function warnInConsole(lang: keyof typeof MESSAGES) {
  if (!shouldWarn({ isTop: window.top === window, hostname: location.hostname }, ['example.com'])) return;
  if (import.meta.env.DEV) return; // không làm phiền chính mình khi phát triển
  installConsoleWarning(console, MESSAGES[lang], { locale: lang });
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { displayWidth, installConsoleWarning, legacyPlainLines, legacySupportsStyles, plainLines, shouldWarn, wrapText } from './consoleWarning';

const VI = 'Đây là công cụ của trình duyệt dành cho nhà phát triển. Nếu có người bảo bạn sao chép rồi dán một đoạn mã vào đây để mở tính năng ẩn hay xem trộm tài khoản người khác, đó là lừa đảo: đoạn mã đó sẽ cho họ quyền vào tài khoản của bạn.';
const JA = 'これは開発者向けのブラウザー機能です。誰かにここへ何かを貼り付けるよう言われた場合、それは詐欺で、あなたのアカウントが乗っ取られる恐れがあります。';

describe('consoleWarning', () => {
  it('chỉ cảnh báo ở cửa sổ trên cùng và đúng tên miền', () => {
    expect(shouldWarn({ isTop: true, hostname: 'm.example.com' }, ['example.com'])).toBe(true);
    expect(shouldWarn({ isTop: true, hostname: 'evilexample.com' }, ['example.com'])).toBe(false);
    expect(shouldWarn({ isTop: false, hostname: 'example.com' }, ['example.com'])).toBe(false);
  });

  it('tiếng Nhật được cắt theo từ, không dòng nào quá 40 ô', () => {
    const lines = wrapText(JA, 40, 'ja');
    expect(lines).toHaveLength(4);
    expect(Math.max(...lines.map(displayWidth))).toBeLessThan(41);
  });

  it('bản gốc dồn tiếng Nhật thành một dòng', () => {
    expect(JA.match(/.{35}.+?\s+|.+$/g)).toHaveLength(1);
    expect(Math.max(...legacyPlainLines(JA).map(displayWidth))).toBeGreaterThan(150);
  });

  it('chữ dài hơn hình: bản gốc ném lỗi, bản mới căn được', () => {
    const long = 'word '.repeat(120);
    expect(() => legacyPlainLines(long)).toThrow(TypeError);
    expect(plainLines({ title: '', body: long, more: '' }).length).toBeGreaterThan(10);
  });

  it('Firefox bị coi là không hiểu %c', () => {
    expect(legacySupportsStyles({})).toBe(false);
    expect(legacySupportsStyles({ chrome: {} })).toBe(true);
  });

  it('in bản có CSS qua hàm lên lịch', () => {
    const out: unknown[][] = [];
    installConsoleWarning({ log: (...a: unknown[]) => out.push(a) }, { title: 'Dừng lại!', body: VI, more: 'm' }, { schedule: (f) => f() });
    expect(out).toHaveLength(3);
    expect(String(out[0][0])).toBe('%cDừng lại!');
  });
});
```
:::

## So với thư viện và chuẩn web

- **Chrome "allow pasting"**: lần đầu dán vào console của một hồ sơ trình duyệt, Chrome yêu cầu gõ một câu xác nhận. Đây là lớp chống Self-XSS ở tầng trình duyệt.
- **`%c` trong console** có trong đặc tả Console của WHATWG (phần định dạng), nên không cần đoán theo tên trình duyệt.
- **`Intl.Segmenter`** có ở mọi trình duyệt lớn và Node từ bản 16, là cách đúng để tách từ cho ngôn ngữ không dùng dấu cách.
- **`string-width`** (npm) là thư viện đo độ rộng hiển thị đầy đủ hơn `displayWidth`, có xử lý emoji và mã điều khiển, dùng nhiều trong công cụ dòng lệnh.
- Trong series: [chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub), [che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction), [cắt chữ nhiều nút cho vừa N dòng](/blogs/facebook-binary-search-ellipsis).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- **#303 Cảnh báo Self-XSS trong console** (bài này)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




