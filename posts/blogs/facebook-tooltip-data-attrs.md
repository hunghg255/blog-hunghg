---
title: 'Học từ Facebook #306: Cấu hình tooltip ghép từ data-* và kho dữ liệu: delay="0" thành 1000 ms, offsetY là chuỗi nên 100 + "8" ra "1008", và cập nhật bằng || nên đã bật thì không tắt được'
description: 'TooltipData trong Facebook đọc cấu hình tooltip từ thuộc tính data-tooltip-* trong HTML và từ một kho dữ liệu gắn theo phần tử do JavaScript ghi vào. Bài này đọc cách nó ghép hai nguồn, rồi bốn chỗ hụt: số 0 bị coi là không có, offsetY giữ nguyên kiểu chuỗi, toán tử || không cho tắt cờ, và hai nhánh sau killswitch ưu tiên nội dung ngược nhau. Bản viết lại đọc có kiểu, báo giá trị sai, một thứ tự ưu tiên duy nhất và danh sách xung đột.'
date: '2026-12-24T20:40'
series: facebook
seriesOrder: 306
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-tooltip-data-attrs.png
tags: ['facebook', 'tooltip', 'dom', 'configuration', 'typescript']
---

Một nút trên Facebook có tooltip "Thích" hiện sau nửa giây. Người viết HTML ghi `data-tooltip-content="Thích"` và `data-tooltip-delay="500"`. Sau đó một đoạn JavaScript đổi nội dung thành "Bạn và 3 người khác đã thích" bằng `TooltipData.set(el, …)`. Tooltip giờ có hai nguồn cấu hình cho cùng một phần tử, và câu hỏi "nguồn nào thắng" có hai câu trả lời tuỳ một killswitch.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `TooltipData` là module đọc và ghi cấu hình đó. Nó không vẽ tooltip, chỉ trả một object `{ content, delay, position, alignH, offsetY, … }` cho lớp hiển thị. Đọc thuộc tính HTML thành cấu hình có kiểu là việc ai làm thư viện UI cũng gặp, và module này gom gần đủ các cạm bẫy của nó trong khoảng 70 dòng.

> [!TIP]
> **Tóm tắt**
> - Cấu hình = thuộc tính `data-tooltip-*` (giá trị mặc định khi thiếu) gộp với kho dữ liệu theo phần tử (`DataStore`) mà JavaScript ghi vào.
> - `delay = attr ? parseInt(attr, 10) || 1000 : 0`: không có thuộc tính là 0 ms, nhưng ghi rõ `"0"` lại ra 1000 ms vì 0 là giá trị falsy. `"abc"` cũng ra 1000.
> - `offsetY` lấy nguyên chuỗi từ thuộc tính, mặc định là số 0. Lớp hiển thị cộng nó vào toạ độ: `100 + "8"` là `"1008"`.
> - Cập nhật kho bằng `patch.x || current.x`: đã bật `persistOnClick` thì `false` không tắt được. Hai nhánh sau killswitch: một nhánh để kho thắng nội dung, nhánh kia để thuộc tính thắng.
> - Bản viết lại: đọc số nguyên chặt, kiểm giá trị thuộc danh sách, báo giá trị sai, một thứ tự ưu tiên cho mọi trường (mặc định < thuộc tính < kho), danh sách xung đột, và cập nhật bằng "có trong patch thì ghi đè".

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/tooltip-data-attrs" title="Demo Cấu hình tooltip từ data-* và kho" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/tooltip-data-attrs" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/tooltipConfig.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/tooltipConfig.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo mở với bốn thuộc tính đã điền: `delay` là "0", `offsety` là "8", `position` là "abvoe" (gõ nhầm "above"), `content` là "Từ HTML". Bảng so ghi "Độ trễ: gốc 1000 ms · mới 0 ms", "Toạ độ trên (neo ở 100): gốc "1008" · mới 108", và "Vị trí: gốc abvoe · mới above", kèm dòng "Bản mới báo" về giá trị vị trí sai. Di chuột vào hai ô "Theo bản gốc" và "Theo bản mới" để cảm nhận một giây chờ so với hiện ngay. Bấm "JS: đặt nội dung "Từ JS"": bản mới dùng "Từ JS" và ghi dòng "Hai nguồn khác nhau", bản gốc vẫn hiện "Từ HTML" cho tới khi bạn bấm nút "Bản gốc: đường thuộc tính thắng" để chuyển sang nhánh killswitch, lúc đó nó đổi thành "Từ JS". Bấm "JS: bật giữ khi bấm" rồi "JS: tắt giữ khi bấm": dòng "Giữ khi bấm" ghi "gốc true · mới false". Thử xoá trống ô `delay` để thấy cả hai cùng về 0.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// TooltipData (rút gọn, tên đặt lại)
function read(el) {
  const raw = el.getAttribute('data-tooltip-delay');
  const delay = raw ? parseInt(raw, 10) || 1000 : 0;
  const fromAttrs = {
    delay,
    position: el.getAttribute('data-tooltip-position') || 'above',
    alignH: el.getAttribute('data-tooltip-alignh') || 'left',
    offsetY: el.getAttribute('data-tooltip-offsety') || 0,            // chuỗi, hoặc số 0
    overflowDisplay: el.getAttribute('data-tooltip-display') === 'overflow',
    persistOnClick: el.getAttribute('data-…-persistonclick'),         // chuỗi hoặc null
  };
  if (killswitch('SEPARATE_STORE_AND_ATTRIBUTE_CONTENT'))
    return { content: el.getAttribute('data-tooltip-content'), ...fromAttrs, ...store.get(el, 'tooltip') };
  const { content: storeContent, ...rest } = store.get(el, 'tooltip') ?? {};
  const attrContent = el.getAttribute('data-tooltip-content');
  if (storeContent && attrContent) logger.warn('có cả thuộc tính lẫn kho');
  return { ...fromAttrs, content: attrContent ?? storeContent ?? null, ...rest };
}

function write(el, patch) {
  const cur = read(el);
  store.set(el, 'tooltip', {
    content: patch.content || cur.content,
    position: patch.position || cur.position,
    alignH: patch.alignH || cur.alignH,
    suppress: patch.suppress !== undefined ? patch.suppress : cur.suppress,
    overflowDisplay: patch.overflowDisplay || cur.overflowDisplay,
    persistOnClick: patch.persistOnClick || cur.persistOnClick,
  });
}
```

## Bên trong: hai nguồn, bốn chỗ hụt

**Tại sao có hai nguồn.** Thuộc tính HTML tiện cho máy chủ render sẵn: tooltip hoạt động ngay khi trang tải, không cần JavaScript của từng tính năng. Kho dữ liệu tiện cho nội dung động, và chứa được thứ thuộc tính không chứa được (một phần tử React, một URI để tải nội dung khi hover). Một bộ xử lý `mouseover` chung cho cả trang tìm phần tử có `data-hover="tooltip"`, gọi `read`, rồi hiện tooltip.

**1. Số 0 không phải "không có".** `parseInt("0", 10)` là 0, và `0 || 1000` là 1000. Người viết ghi `data-tooltip-delay="0"` để tooltip hiện ngay thì được độ trễ một giây, đúng ngược ý. Cùng biểu thức đó, `"abc"` (gõ sai) cũng ra 1000, không ai báo. Còn `"250ms"` thì `parseInt` đọc được 250 và bỏ qua phần đuôi, lần này lại đúng ý một cách tình cờ.

**2. Chuỗi trong chỗ cần số.** `offsetY` lấy giá trị thuộc tính, luôn là chuỗi, mặc định là số 0. Kiểu thật của trường là `string | number`. Lớp hiển thị cộng nó vào toạ độ trên: `100 + "8"` trong JavaScript là phép nối, ra `"1008"`, và gán `"1008px"` cho `style.top` đẩy tooltip xuống tận một nghìn điểm ảnh. Tôi không có code của lớp hiển thị để biết nó có ép kiểu trước không; nhưng dù có, chỗ sai nằm ở đây: dữ liệu đọc vào phải có kiểu ngay từ lúc đọc.

**3. `||` không cho tắt.** `patch.persistOnClick || cur.persistOnClick`: patch là `false` thì lấy giá trị cũ. Đã bật "giữ tooltip khi bấm" thì không bao giờ tắt được qua `write`, chỉ có cách xoá cả kho. Tương tự với `overflowDisplay`, và với `content` (đặt chuỗi rỗng để ẩn tooltip thì lại giữ nội dung cũ). `suppress` là trường duy nhất được viết đúng (`!== undefined`), cho thấy người viết biết cách đúng nhưng không áp dụng đều. Thêm một chi tiết: thuộc tính "giữ khi bấm" được đọc nguyên chuỗi, nên `="false"` là chuỗi khác rỗng, tôi đoán sẽ được hiểu là bật. Tên thuộc tính đó cũng có tiền tố khác hẳn các thuộc tính còn lại.

**4. Hai thứ tự ưu tiên.** Nhánh killswitch gộp `{ content: attr, ...fromAttrs, ...store }`: kho thắng mọi trường, kể cả nội dung. Nhánh thường lấy `attrContent ?? storeContent`: thuộc tính thắng nội dung, kho thắng các trường khác. Cùng một phần tử, cùng dữ liệu, nội dung hiện ra khác nhau tuỳ cờ máy chủ. Nhánh thường có ghi cảnh báo khi cả hai nguồn có nội dung, nghĩa là người viết coi đó là lỗi cấu hình, nhưng vẫn chọn một bên một cách ngầm định.

## Viết lại

::: spoiler `src/lib/tooltipConfig.ts`: đọc cấu hình tooltip có kiểu, một thứ tự ưu tiên, báo xung đột
```ts /**
 * Cấu hình tooltip ghép từ nhiều nguồn: thuộc tính `data-tooltip-*` viết trong HTML, kho dữ liệu
 * gắn theo phần tử (đặt bằng JS), và giá trị mặc định. Đọc có kiểu, ưu tiên rõ ràng, và báo khi
 * hai nguồn nói khác nhau.
 *
 * Viết lại từ TooltipData của Facebook. Bản gốc:
 * - `delay = attr ? parseInt(attr, 10) || 1000 : 0`: không có thuộc tính thì 0 ms, ghi rõ "0" thì
 *   thành 1000 ms (0 là falsy), "abc" cũng 1000;
 * - `offsetY` lấy nguyên chuỗi từ thuộc tính, mặc định là số 0, nên `top + offsetY` có lúc là phép
 *   nối chuỗi;
 * - cập nhật bằng `next.x || prev.x`, nên đã bật `persistOnClick` hay `overflowDisplay` thì không tắt được;
 * - hai đường code sau một killswitch có thứ tự ưu tiên ngược nhau cho nội dung: một đường để
 *   kho thắng thuộc tính, đường kia để thuộc tính thắng kho.
 * `legacyRead` và `legacyUpdate` giữ đúng các hành vi đó.
 */

export const POSITIONS = ['above', 'below', 'left', 'right'] as const;
export const ALIGNS = ['left', 'center', 'right'] as const;
export type Position = (typeof POSITIONS)[number];
export type AlignH = (typeof ALIGNS)[number];

export interface TooltipConfig {
  content: string | null;
  delay: number;
  position: Position;
  alignH: AlignH;
  offsetY: number;
  suppress: boolean;
  overflowDisplay: boolean;
  persistOnClick: boolean;
}

export const DEFAULTS: TooltipConfig = {
  content: null,
  delay: 0,
  position: 'above',
  alignH: 'left',
  offsetY: 0,
  suppress: false,
  overflowDisplay: false,
  persistOnClick: false,
};

export type AttrReader = (name: string) => string | null;

export interface Problem {
  field: keyof TooltipConfig;
  message: string;
}

function parseIntStrict(raw: string): number | null {
  const s = raw.trim();
  return /^-?\d+$/.test(s) ? Number(s) : null;
}

/** Đọc thuộc tính có kiểu. Giá trị sai bị bỏ (rơi về nguồn sau) và được ghi vào `problems`. */
export function readAttributes(get: AttrReader, problems: Problem[] = []): Partial<TooltipConfig> {
  const out: Partial<TooltipConfig> = {};
  const content = get('data-tooltip-content');
  if (content != null && content !== '') out.content = content;

  const delay = get('data-tooltip-delay');
  if (delay != null) {
    const n = parseIntStrict(delay);
    if (n != null && n >= 0) out.delay = n;
    else problems.push({ field: 'delay', message: `data-tooltip-delay="${delay}" không phải số mili giây` });
  }
  const offset = get('data-tooltip-offsety');
  if (offset != null) {
    const n = parseIntStrict(offset);
    if (n != null) out.offsetY = n;
    else problems.push({ field: 'offsetY', message: `data-tooltip-offsety="${offset}" không phải số` });
  }
  const pos = get('data-tooltip-position');
  if (pos != null) {
    if ((POSITIONS as readonly string[]).includes(pos)) out.position = pos as Position;
    else problems.push({ field: 'position', message: `data-tooltip-position="${pos}" không thuộc ${POSITIONS.join(', ')}` });
  }
  const align = get('data-tooltip-alignh');
  if (align != null) {
    if ((ALIGNS as readonly string[]).includes(align)) out.alignH = align as AlignH;
    else problems.push({ field: 'alignH', message: `data-tooltip-alignh="${align}" không thuộc ${ALIGNS.join(', ')}` });
  }
  const display = get('data-tooltip-display');
  if (display != null) out.overflowDisplay = display === 'overflow';
  const persist = get('data-tooltip-persistonclick');
  if (persist != null) out.persistOnClick = persist !== 'false';
  return out;
}

export interface Resolved {
  config: TooltipConfig;
  /** Nguồn thắng cho từng trường. */
  source: Record<keyof TooltipConfig, 'default' | 'attribute' | 'store'>;
  conflicts: string[];
  problems: Problem[];
}

/**
 * Ghép theo một thứ tự duy nhất cho mọi trường: mặc định < thuộc tính < kho (JS đặt sau HTML).
 * Trường nào có ở cả hai nguồn mà giá trị khác nhau thì ghi vào `conflicts`.
 */
export function resolveTooltip(get: AttrReader, store: Partial<TooltipConfig> | undefined): Resolved {
  const problems: Problem[] = [];
  const attrs = readAttributes(get, problems);
  const config = { ...DEFAULTS };
  const source = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, 'default'])) as Resolved['source'];
  const conflicts: string[] = [];
  for (const key of Object.keys(DEFAULTS) as Array<keyof TooltipConfig>) {
    const a = attrs[key];
    const s = store?.[key];
    if (a !== undefined) {
      (config as Record<string, unknown>)[key] = a;
      source[key] = 'attribute';
    }
    if (s !== undefined) {
      if (a !== undefined && a !== s) conflicts.push(`${key}: thuộc tính ${JSON.stringify(a)}, kho ${JSON.stringify(s)}; dùng kho`);
      (config as Record<string, unknown>)[key] = s;
      source[key] = 'store';
    }
  }
  return { config, source, conflicts, problems };
}

/** Cập nhật kho: trường nào có trong `patch` (kể cả false, 0, "") thì ghi đè. */
export function updateStore(prev: Partial<TooltipConfig> | undefined, patch: Partial<TooltipConfig>): Partial<TooltipConfig> {
  const next: Partial<TooltipConfig> = { ...prev };
  for (const key of Object.keys(patch) as Array<keyof TooltipConfig>) {
    if (patch[key] !== undefined) (next as Record<string, unknown>)[key] = patch[key];
  }
  // Nội dung rỗng nghĩa là "không hiện", như bản gốc, nhưng nói rõ ra.
  if (patch.content === '') next.suppress = true;
  return next;
}

/** Kho gắn theo phần tử, không giữ phần tử sống khi nó bị gỡ khỏi trang. */
export class TooltipStore<K extends object = Element> {
  private map = new WeakMap<K, Partial<TooltipConfig>>();
  get(el: K) {
    return this.map.get(el);
  }
  set(el: K, patch: Partial<TooltipConfig>) {
    this.map.set(el, updateStore(this.map.get(el), patch));
  }
  remove(el: K) {
    this.map.delete(el);
  }
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

export interface LegacyConfig {
  content: unknown;
  delay: number;
  position: string;
  alignH: string;
  offsetY: string | number;
  suppress: boolean;
  overflowDisplay: boolean;
  persistOnClick: string | boolean | null;
}

export function legacyDelay(raw: string | null): number {
  return raw ? parseInt(raw, 10) || 1e3 : 0;
}

/**
 * `separate = true` là đường code mới hơn (thuộc tính thắng kho cho nội dung), `false` là đường
 * sau killswitch (kho thắng mọi thứ, kể cả nội dung).
 */
export function legacyRead(get: AttrReader, store: Partial<LegacyConfig> | undefined, separate = true): LegacyConfig {
  const fromAttrs = {
    delay: legacyDelay(get('data-tooltip-delay')),
    position: get('data-tooltip-position') || 'above',
    alignH: get('data-tooltip-alignh') || 'left',
    offsetY: get('data-tooltip-offsety') || 0,
    suppress: false,
    overflowDisplay: get('data-tooltip-display') === 'overflow',
    persistOnClick: get('data-tooltip-persistonclick'),
  };
  if (!separate) return { content: get('data-tooltip-content'), ...fromAttrs, ...store } as LegacyConfig;
  const { content: storeContent, ...rest } = store ?? {};
  return { ...fromAttrs, content: get('data-tooltip-content') ?? storeContent ?? null, ...rest } as LegacyConfig;
}

export function legacyUpdate(current: LegacyConfig, patch: Partial<LegacyConfig>): Partial<LegacyConfig> {
  return {
    content: patch.content || current.content,
    position: patch.position || current.position,
    alignH: patch.alignH || current.alignH,
    suppress: patch.suppress !== undefined ? patch.suppress : current.suppress,
    overflowDisplay: patch.overflowDisplay || current.overflowDisplay,
    persistOnClick: patch.persistOnClick || current.persistOnClick,
  };
}

/** Cách lớp hiển thị dùng `offsetY`: cộng vào toạ độ trên. Với chuỗi, đây là phép nối. */
export function placeTop(anchorTop: number, offsetY: string | number): number | string {
  return (anchorTop as number) + (offsetY as number);
}
```
:::

## Đi qua code

**`readAttributes(get, problems)`** nhận một hàm đọc thuộc tính (thường là `el.getAttribute.bind(el)`) để test không cần DOM. Số nguyên đọc bằng regex `^-?\d+$` rồi `Number`, nên `"250ms"` và `"abc"` đều bị từ chối, ghi vào `problems`, và trường rơi về nguồn sau. Thuộc tính không có (null) thì không đặt trường, khác với thuộc tính có giá trị sai.

**Giá trị thuộc danh sách.** `position` phải là một trong `above`, `below`, `left`, `right`; `alignH` là `left`, `center`, `right`. Kiểu TypeScript lấy từ chính mảng hằng (`typeof POSITIONS[number]`), nên danh sách và kiểu không thể lệch nhau.

**Cờ boolean.** `data-tooltip-persistonclick` có mặt thì bật, trừ khi giá trị là `"false"`. Đây là quy ước mà người viết HTML hay đoán, khớp hơn "chuỗi khác rỗng là bật".

**`resolveTooltip(get, store)`** đi qua mọi trường theo cùng một thứ tự: mặc định, rồi thuộc tính, rồi kho. Kho thắng vì nó được ghi sau (JavaScript chạy sau khi HTML đã có). Trường nào có ở cả hai nguồn với giá trị khác nhau thì thêm một dòng vào `conflicts`, đúng tinh thần cảnh báo của bản gốc nhưng cho mọi trường. `source` ghi nguồn thắng của từng trường để gỡ lỗi.

**`updateStore(prev, patch)`** ghi đè mọi trường có trong patch khác `undefined`, kể cả `false`, `0` và chuỗi rỗng. Nội dung rỗng nghĩa là "không hiện", nên đặt luôn `suppress: true` cho rõ ý.

**`TooltipStore`** dùng `WeakMap` theo phần tử: phần tử bị gỡ khỏi trang và không còn ai tham chiếu thì cấu hình đi theo, không rò bộ nhớ.

**`legacyRead`, `legacyUpdate`, `legacyDelay`, `placeTop`** giữ hành vi bản gốc; `separate` chọn nhánh thường hay nhánh killswitch.

## Tại sao không làm cách khác?

**`Number(attr)` thay cho regex.** `Number("")` là 0, `Number(" 12 ")` là 12, `Number("1e3")` là 1000, `Number("0x10")` là 16. Với cấu hình viết tay, chấp nhận càng ít dạng càng ít bất ngờ.

**Ném lỗi khi giá trị sai.** Một tooltip cấu hình sai không đáng làm hỏng cả trang. Bỏ giá trị sai, dùng nguồn sau, và báo (trong môi trường phát triển in cảnh báo, trên production ghi log mẫu) là cân bằng hơn.

**Chỉ một nguồn.** Lý tưởng là vậy, nhưng trang render từ máy chủ cần thuộc tính, còn nội dung động cần kho. Có hai nguồn thì quy tắc ghép phải một, và xung đột phải được nhìn thấy.

**Dùng thư viện schema (Zod, Valibot).** Hợp khi cấu hình lớn. Với tám trường, vài dòng kiểm tay đủ rõ và không thêm phụ thuộc; ý tưởng thì giống hệt: đọc ở biên, có kiểu từ đó trở đi.

## Edge case và cạm bẫy

- **`??` và `||` với giá trị mặc định.** `attr || 'above'` coi chuỗi rỗng là không có; `attr ?? 'above'` thì không. Thuộc tính `data-tooltip-position=""` là gì: thiếu hay sai? Bản viết lại coi là sai và báo.
- **Đổi thuộc tính sau khi tooltip đang hiện.** Cấu hình được đọc lại mỗi lần hover; nếu cần cập nhật ngay khi đang hiện, dùng `MutationObserver` với `attributeFilter` là các tên `data-tooltip-*`.
- **`dataset` đổi tên.** `el.dataset.tooltipOffsety` ứng với `data-tooltip-offsety`; chữ hoa trong tên thuộc tính bị đổi thành chữ thường, nên `data-tooltip-offsetY` cũng là `offsety`. Đọc bằng `getAttribute` với tên chữ thường tránh nhầm.
- **Nội dung từ thuộc tính là văn bản thô.** Đừng gán vào `innerHTML`. Bản gốc có nhánh đổi phần tử React thành chữ bằng `getElementText` trước khi ghi vào thuộc tính, đúng hướng.
- **Kho trên phần tử bị clone.** `cloneNode` sao chép thuộc tính nhưng không sao chép mục trong `WeakMap`. Bản sao có tooltip theo HTML, không theo JavaScript.

## Dùng trong dự án

```ts
import { resolveTooltip, TooltipStore } from './lib/tooltipConfig';

export const tooltips = new TooltipStore();

document.addEventListener('mouseover', (e) => {
  const el = (e.target as Element).closest('[data-hover="tooltip"]');
  if (!el) return;
  const { config, problems, conflicts } = resolveTooltip((n) => el.getAttribute(n), tooltips.get(el));
  if (import.meta.env.DEV) for (const m of [...problems.map((p) => p.message), ...conflicts]) console.warn('[tooltip]', m, el);
  if (config.suppress || !config.content) return;
  const timer = setTimeout(() => showTooltip(el, config), config.delay);
  el.addEventListener('mouseleave', () => clearTimeout(timer), { once: true });
});

declare function showTooltip(el: Element, config: ReturnType<typeof resolveTooltip>['config']): void;

// Ở chỗ khác: nội dung động ghi vào kho, thắng thuộc tính.
// tooltips.set(likeButton, { content: 'Bạn và 3 người khác đã thích' });
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { legacyDelay, legacyRead, legacyUpdate, placeTop, resolveTooltip, TooltipStore, updateStore } from './tooltipConfig';

const reader = (attrs: Record<string, string>) => (n: string) => attrs[n] ?? null;
const html = reader({ 'data-tooltip-delay': '0', 'data-tooltip-offsety': '8', 'data-tooltip-position': 'abvoe', 'data-tooltip-content': 'Từ HTML' });

describe('tooltipConfig', () => {
  it('delay: 0 là 0, giá trị sai được báo', () => {
    expect(legacyDelay('0')).toBe(1000);
    expect(resolveTooltip(html, undefined).config.delay).toBe(0);
    const r = resolveTooltip(reader({ 'data-tooltip-delay': 'abc' }), undefined);
    expect(r.config.delay).toBe(0);
    expect(r.problems[0].field).toBe('delay');
  });

  it('offsetY là số, không thành phép nối chuỗi', () => {
    expect(placeTop(100, legacyRead(html, undefined).offsetY)).toBe('1008');
    expect(placeTop(100, resolveTooltip(html, undefined).config.offsetY)).toBe(108);
  });

  it('vị trí gõ sai rơi về mặc định và được báo', () => {
    const r = resolveTooltip(html, undefined);
    expect(r.config.position).toBe('above');
    expect(r.problems.map((p) => p.field)).toEqual(['position']);
    expect(legacyRead(html, undefined).position).toBe('abvoe');
  });

  it('một thứ tự ưu tiên, xung đột được ghi lại', () => {
    const r = resolveTooltip(html, { content: 'Từ JS' });
    expect(r.config.content).toBe('Từ JS');
    expect(r.source.content).toBe('store');
    expect(r.conflicts).toHaveLength(1);
    expect(legacyRead(html, { content: 'Từ JS' }, true).content).toBe('Từ HTML');
    expect(legacyRead(html, { content: 'Từ JS' }, false).content).toBe('Từ JS');
  });

  it('tắt được cờ đã bật', () => {
    let old = legacyUpdate(legacyRead(html, {}), { persistOnClick: true });
    old = legacyUpdate(legacyRead(html, old), { persistOnClick: false });
    expect(old.persistOnClick).toBe(true);
    expect(updateStore(updateStore({}, { persistOnClick: true }), { persistOnClick: false })).toEqual({ persistOnClick: false });
  });

  it('kho theo phần tử ghi đè cả giá trị 0 và nội dung rỗng', () => {
    const store = new TooltipStore<object>();
    const el = {};
    store.set(el, { delay: 300 });
    store.set(el, { delay: 0 });
    expect(store.get(el)).toEqual({ delay: 0 });
    expect(updateStore({}, { content: '' })).toEqual({ content: '', suppress: true });
  });
});
```
:::

## So với thư viện và chuẩn web

- **Bootstrap** đọc tuỳ chọn tooltip từ `data-bs-*` rồi gộp với object truyền vào hàm khởi tạo; tuỳ chọn truyền vào thắng thuộc tính, cùng thứ tự với bản viết lại (theo tôi biết, cần kiểm tra theo phiên bản).
- **Tippy.js** có `data-tippy-*` và hàm khởi tạo; theo tôi biết, số và boolean trong thuộc tính được đọc bằng `JSON.parse` khi có thể.
- **Thuộc tính `popover` và `popovertarget`** của HTML hiện popover không cần JavaScript, và CSS Anchor Positioning lo phần đặt chỗ; độ trễ khi hover thì đang được đề xuất thêm (`interestfor`), theo tôi biết vẫn đang thử nghiệm.
- **`HTMLElement.dataset`** cho đọc nhanh mọi `data-*`, nhưng mọi giá trị vẫn là chuỗi; đọc có kiểu vẫn là việc của bạn.
- Trong series: [định vị popover, tooltip nhóm và hovercard](/blogs/facebook-popover-tooltip), [popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip), [placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder).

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
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- **#306 Cấu hình tooltip từ data-* và kho** (bài này)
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




