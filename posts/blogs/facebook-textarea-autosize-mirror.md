---
title: 'Học từ Facebook #142: Ô bình luận tự giãn bằng một textarea gương và ba dấu chấm'
description: 'TextAreaControl của Facebook làm ô nhập tự cao lên theo nội dung: TextMetrics tạo một textarea ẩn, chép sáu thuộc tính chữ sang, đặt cùng chiều rộng, gán giá trị cộng thêm ba dấu chấm rồi đọc scrollHeight. Chiều cao được kẹp giữa chiều cao ban đầu và maxHeight, có tính cả padding và viền khi box-sizing là border-box. Bài này đi qua cách đo, vì sao sáu thuộc tính là chưa đủ, một lỗi gõ nhầm tên biến làm tuỳ chọn placeholder không bao giờ bật, và viết lại có so sánh với field-sizing của CSS.'
date: '2026-12-14T00:20'
series: facebook
seriesOrder: 142
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-textarea-autosize-mirror.png
tags: ['facebook', 'textarea', 'forms', 'layout', 'css']
---

Ô "Viết bình luận..." của Facebook bắt đầu cao một dòng. Gõ tới cuối dòng, ô cao thêm một dòng; dán một đoạn dài, ô cao lên tới một mức rồi hiện thanh cuộn. Không ai muốn gõ trong một ô hai dòng có thanh cuộn khi màn hình còn trống.

`<textarea>` không tự làm việc đó. Thuộc tính `rows` cố định số dòng, còn `height: auto` không có nghĩa "cao theo nội dung" như với `div`. Facebook giải bằng hai module trong `176.js`: `TextMetrics` đo chữ, `TextAreaControl` dùng kết quả đo để đặt chiều cao.

> [!TIP]
> **Tóm tắt**
> - **Gương**: `TextMetrics` tạo một `<textarea>` ẩn gắn vào `body`, chép **sáu** thuộc tính chữ từ ô thật (`fontFamily`, `fontSize`, `fontStyle`, `fontWeight`, `lineHeight`, `wordWrap`).
> - **Đo**: đặt chiều rộng gương bằng `clientWidth` trừ padding trái phải của ô thật, gán `value + "..."`, đọc `scrollHeight`.
> - **Đặt chiều cao**: `max(chiều cao ban đầu, chiều cao đo được)`, cộng padding và viền nếu `box-sizing: border-box`, kẹp ở `maxHeight`. Chỉ ghi style khi giá trị đổi.
> - **Ba dấu chấm**: dòng cuối rỗng sau khi nhấn Enter vẫn được tính, và ô giãn sớm hơn một chút trước khi chữ chạm mép.
> - **Lỗi**: `setAutogrowWithPlaceholder` gán vào `this.autogrowWithPlacedholder` (thừa chữ d), nên gọi hàm này không có tác dụng.
> - **Viết lại**: `attachAutosize` chép đủ các thuộc tính ảnh hưởng tới chỗ xuống dòng và đọc lại style mỗi lần đo; `computeHeight` là công thức thuần để test. Trình duyệt mới có `field-sizing: content`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/textarea-autosize" title="Demo textarea-autosize" loading="lazy" style="height: 820px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/textarea-autosize" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/textareaAutosize.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/textareaAutosize.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### TextMetrics

`new TextMetrics(element, inline)` tạo phần tử gương:

- Mặc định là một `<textarea class="textMetrics">`. Với `inline = true` thì là một `<div class="textMetrics textMetricsInline">`, dùng để đo chiều rộng của chữ trên một dòng (cho ô nhập tự giãn theo chiều ngang).
- `transferTextStyles(element, mirror)` đọc sáu thuộc tính từ ô thật và gán sang gương, **một lần**, trong constructor.
- Gương được gắn vào `document.body`. Style của lớp `textMetrics` (để giấu nó đi) không có trong phần CSS của bộ mã tôi đọc được.

`measure(text)`:

```js
text = (text ?? element.value) + '...';
if (!inline) mirror.style.width = Math.max(contentWidth(element), 0) + 'px';
mirror.value = text;              // hoặc setContent với div
return { width: mirror.scrollWidth, height: mirror.scrollHeight };
```

`contentWidth` lấy `clientWidth` trừ `paddingLeft` và `paddingRight`. Có một nhánh riêng cho Firefox dưới 29 khi `-moz-box-sizing` là `border-box`: trả thẳng `clientWidth`.

### TextAreaControl

Lớp này bọc một textarea có class `uiTextareaAutogrow`. Mỗi lần nội dung cập nhật, `updateHeight()` chạy:

1. Lần đầu: tạo `TextMetrics`, xác định `isBorderBox` (thử cả `-moz-` và `-webkit-box-sizing`), tính `borderBoxOffset` = padding trên + dưới + viền trên + dưới, và `initialHeight = offsetHeight - borderBoxOffset`. Hai giá trị này được **nhớ lại** cho các lần sau.
2. Ô trống và có cờ `autogrowWithPlaceholder` thì đo placeholder, không thì đo giá trị.
3. `h = max(initialHeight, measured.height)`; border-box thì `h += borderBoxOffset`.
4. Có `maxHeight` và `h` vượt thì kẹp lại, phát sự kiện `maxHeightExceeded` qua `Arbiter`.
5. `h` khác lần trước thì đặt `style.height`, phát `reflow` toàn cục và `resize` cho chính control.

`setAutogrow(false)` làm lần cập nhật sau huỷ `TextMetrics` và gỡ gương.

## Bên trong: vì sao cần gương

Cách đơn giản nhất là đo trên chính ô thật: đặt `height: auto` (thực chất là chiều cao theo `rows`), đọc `scrollHeight`, rồi đặt lại chiều cao. Cách này chạy được, nhưng mỗi lần gõ là một lần **co rồi giãn**: trong khoảnh khắc giữa hai lần đặt, ô thấp đi, trang phía dưới nhảy lên, vị trí cuộn của trang có thể bị kéo theo nếu ô nằm sát cuối. Trình duyệt thường gộp hai lần ghi style nên không vẽ khung hình trung gian, nhưng vị trí cuộn và layout vẫn bị tính lại hai lần.

Gương tránh được chuyện đó. Ô thật chỉ bị ghi chiều cao một lần, khi giá trị thật sự đổi. Mọi phép đo xảy ra trên một phần tử nằm ngoài màn hình mà không ai nhìn thấy.

Cái giá là gương phải **xuống dòng giống hệt** ô thật. Nó phải có cùng chiều rộng vùng chữ, cùng phông, cùng cỡ, cùng khoảng cách dòng, và cùng quy tắc ngắt dòng. Lệch một thứ là chỗ xuống dòng lệch, chiều cao lệch.

## Bên trong: ba dấu chấm và sáu thuộc tính

**Ba dấu chấm** giải hai việc. Thứ nhất, khi giá trị kết thúc bằng dấu xuống dòng (người dùng vừa nhấn Enter), dòng cuối rỗng. Với gương là `div` (chế độ inline của `TextMetrics`), một dấu xuống dòng ở cuối không tạo ra dòng mới có chiều cao, nên ô không cao thêm và con trỏ nằm ở một dòng bị cắt. Thêm chữ vào cuối làm dòng đó có nội dung, nên phép đo không còn phụ thuộc vào việc phần tử đo có tính dòng rỗng cuối cùng hay không. Thứ hai, ba dấu chấm làm dòng cuối dài thêm một chút, nên ô giãn ra trước khi chữ chạm mép, thay vì giãn trễ một nhịp sau khi người dùng đã gõ sang dòng mới.

**Sáu thuộc tính** đủ cho thiết kế của Facebook lúc đó, nhưng không đủ nói chung. Những thứ khác cũng đổi chỗ xuống dòng:

| Thuộc tính | Tác động |
|---|---|
| `letter-spacing`, `word-spacing` | chữ rộng hơn, xuống dòng sớm hơn |
| `text-transform: uppercase` | chữ hoa rộng hơn chữ thường |
| `text-indent` | dòng đầu ngắn hơn |
| `tab-size` | ký tự tab rộng khác nhau |
| `white-space`, `word-break`, `overflow-wrap` | quy tắc ngắt khác |
| `font-variant`, `font-stretch` | độ rộng chữ khác |
| `direction` | chỗ ngắt với chữ hai chiều |

Demo bên trên bật `letter-spacing` và chữ hoa cho cả hai ô: ô dùng sáu thuộc tính xuống dòng muộn hơn ô thật, nên dòng cuối bị che.

Một chi tiết nữa: style được chép **một lần** trong constructor của `TextMetrics`. Trang đổi cỡ chữ sau đó (người dùng phóng to, giao diện đổi theo kích thước màn hình) thì gương vẫn dùng cỡ cũ.

## Bên trong: chữ d thừa

```js
setAutogrowWithPlaceholder(value) {
  this.autogrowWithPlacedholder = value;
}
```

Thuộc tính đọc ở `updateHeight` là `autogrowWithPlaceholder`; thuộc tính được ghi là `autogrowWithPlacedholder`. JavaScript không báo lỗi khi gán vào một thuộc tính mới, nên hàm này chạy êm và không làm gì. Cờ chỉ được bật qua đường còn lại: class `uiTextareaAutogrowWithPlaceholder` đọc trong constructor. Code nào dựa vào setter để bật tính năng sau khi tạo control sẽ không bao giờ thấy ô cao theo placeholder. TypeScript với lớp có khai báo trường sẽ bắt lỗi này ngay lúc biên dịch.

## Viết lại

::: spoiler `src/lib/textareaAutosize.ts`: gương chép đủ thuộc tính, công thức chiều cao tách riêng

```ts
/**
 * Textarea tự giãn theo nội dung, đo bằng một textarea "gương" ẩn.
 *
 * Viết lại từ ý tưởng của TextMetrics và TextAreaControl trong code Facebook.
 * Bản gốc tạo một textarea ẩn trong body, chép vài thuộc tính chữ sang, đặt
 * cùng chiều rộng nội dung, gán giá trị + "..." rồi đọc scrollHeight. Chiều
 * cao mới = max(chiều cao ban đầu, scrollHeight), cộng padding và viền nếu
 * box-sizing là border-box, chặn ở maxHeight.
 */

/** Các thuộc tính bản gốc chép sang gương (transferTextStyles). */
export const LEGACY_COPIED = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'lineHeight', 'wordWrap'] as const;

/**
 * Các thuộc tính thật sự ảnh hưởng tới chỗ xuống dòng. Thiếu một cái là gương
 * xuống dòng khác ô thật: letter-spacing làm chữ rộng ra, text-transform đổi
 * chữ thường thành hoa, tab-size đổi độ rộng tab, word-break đổi chỗ ngắt.
 */
export const COPIED = [
  ...LEGACY_COPIED,
  'fontVariant',
  'fontStretch',
  'letterSpacing',
  'wordSpacing',
  'textTransform',
  'textIndent',
  'tabSize',
  'whiteSpace',
  'wordBreak',
  'overflowWrap',
  'hyphens',
  'direction',
] as const;

export interface HeightInput {
  /** scrollHeight của gương (đã gồm padding nếu gương có padding). */
  contentHeight: number;
  /** Chiều cao nội dung lúc đầu (offsetHeight trừ padding và viền). */
  initialHeight: number;
  /** padding trên + dưới + viền trên + dưới. */
  boxOffset: number;
  borderBox: boolean;
  maxHeight?: number;
}

/**
 * Công thức của TextAreaControl.updateHeight, tách ra để test.
 * Trả về chiều cao đặt vào style và cờ đã chạm trần.
 */
export function computeHeight(i: HeightInput): { height: number; capped: boolean } {
  let h = Math.max(i.initialHeight, i.contentHeight);
  if (i.borderBox) h += i.boxOffset;
  if (i.maxHeight != null && h > i.maxHeight) return { height: i.maxHeight, capped: true };
  return { height: h, capped: false };
}

/**
 * Giá trị đưa vào gương. Bản gốc thêm "..." vào cuối:
 * - dòng cuối rỗng (văn bản kết thúc bằng xuống dòng) vẫn có chữ nên được tính
 *   là một dòng, con trỏ đứng ở dòng mới không bị cắt;
 * - ba dấu chấm làm dòng cuối dài thêm một chút, nên ô giãn trước khi chữ chạm
 *   mép, thay vì giãn trễ một nhịp.
 */
export function mirrorValue(value: string, suffix = '...'): string {
  return value + suffix;
}

export interface AutosizeOptions {
  minRows?: number;
  maxRows?: number;
  /** Ô trống thì đo theo placeholder (bản gốc có cờ này nhưng setter gõ sai tên). */
  growWithPlaceholder?: boolean;
  /** Chỉ chép 6 thuộc tính như bản gốc, để demo thấy gương lệch. */
  legacyStyles?: boolean;
  onResize?: (height: number, capped: boolean) => void;
}

/**
 * Gắn tự giãn vào một textarea. Trả về update() để gọi khi đổi giá trị bằng code,
 * và destroy().
 */
export function attachAutosize(ta: HTMLTextAreaElement, opts: AutosizeOptions = {}) {
  const doc = ta.ownerDocument;
  const mirror = doc.createElement('textarea');
  mirror.setAttribute('aria-hidden', 'true');
  mirror.tabIndex = -1;
  mirror.readOnly = true;
  // Gương nằm ngoài màn hình, không có padding/viền: chỉ đo phần chữ.
  mirror.style.cssText =
    'position:absolute;top:-9999px;left:-9999px;visibility:hidden;overflow:hidden;height:0;min-height:0;padding:0;border:0;box-sizing:content-box;resize:none;';
  doc.body.appendChild(mirror);

  const props = opts.legacyStyles ? LEGACY_COPIED : COPIED;
  let lastHeight = -1;

  function update() {
    const cs = getComputedStyle(ta);
    for (const p of props) (mirror.style as unknown as Record<string, string>)[p] = cs[p as keyof CSSStyleDeclaration] as string;
    const px = (v: string) => parseFloat(v) || 0;
    const padX = px(cs.paddingLeft) + px(cs.paddingRight);
    const boxOffset = px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    const lineHeight = px(cs.lineHeight) || px(cs.fontSize) * 1.2;
    mirror.style.width = Math.max(ta.clientWidth - padX, 0) + 'px';
    const text = !ta.value && opts.growWithPlaceholder ? ta.placeholder : ta.value;
    mirror.value = mirrorValue(text);
    const contentHeight = mirror.scrollHeight;
    const minContent = (opts.minRows ?? 1) * lineHeight;
    const maxContent = opts.maxRows != null ? opts.maxRows * lineHeight : undefined;
    const borderBox = cs.boxSizing === 'border-box';
    const r = computeHeight({
      contentHeight,
      initialHeight: minContent,
      boxOffset,
      borderBox,
      maxHeight: maxContent != null ? maxContent + (borderBox ? boxOffset : 0) : undefined,
    });
    ta.style.overflowY = r.capped ? 'auto' : 'hidden';
    if (r.height !== lastHeight) {
      lastHeight = r.height;
      ta.style.height = r.height + 'px';
      opts.onResize?.(r.height, r.capped);
    }
  }

  const onInput = () => update();
  ta.addEventListener('input', onInput);
  update();

  return {
    update,
    destroy() {
      ta.removeEventListener('input', onInput);
      mirror.remove();
    },
  };
}

/** CSS mới: Chrome 123+ tự làm việc này bằng một dòng. */
export const supportsFieldSizing = (): boolean => typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content') === true;
```

:::

## Đi qua code

- **`COPIED`** là danh sách thuộc tính chép sang gương: sáu cái của bản gốc (`LEGACY_COPIED`) cộng các thuộc tính trong bảng ở trên. Tuỳ chọn `legacyStyles` dùng lại danh sách cũ, để demo thấy chỗ lệch.
- **Gương** là một textarea `aria-hidden`, `readonly`, không nhận focus, nằm ngoài màn hình, **không có padding và viền** (`box-sizing: content-box`). Nhờ vậy `scrollHeight` của gương chính là chiều cao phần chữ, không lẫn padding.
- **`update()`** đọc lại `getComputedStyle` của ô thật mỗi lần, chép thuộc tính, đặt chiều rộng gương bằng `clientWidth` trừ padding ngang, gán `mirrorValue(text)` và đọc `scrollHeight`.
- **`computeHeight`** là công thức của `updateHeight` dưới dạng hàm thuần: `max(initialHeight, contentHeight)`, cộng `boxOffset` nếu border-box, kẹp ở `maxHeight`, trả về cả cờ `capped`.
- **Khác bản gốc**: chiều cao tối thiểu tính từ `minRows × line-height` thay vì `offsetHeight` lúc đầu, và `maxRows` thay cho `maxHeight` tính bằng pixel. Chạm trần thì đặt `overflow-y: auto` để hiện thanh cuộn, dưới trần thì `hidden` để không lấp ló thanh cuộn trong lúc đang giãn.
- **Placeholder** dùng đúng tên thuộc tính (`growWithPlaceholder`), truyền qua tuỳ chọn.

## Tại sao không làm cách khác?

**`field-sizing: content`.** Một dòng CSS: textarea tự cao theo nội dung, kết hợp với `min-height` và `max-height` (đơn vị `lh` tiện cho việc tính theo dòng). Có trên Chrome và Edge từ bản 123. Chưa phải trình duyệt nào cũng hỗ trợ, nên xem bảng hỗ trợ hiện tại trước khi bỏ đường lùi bằng JavaScript. Ô cuối trong demo dùng cách này.

**Đo trên chính ô thật.** Ít mã nhất (`el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'`). Như đã nói, ô co rồi giãn mỗi lần gõ, có thể kéo vị trí cuộn. Với ô nhỏ nằm giữa trang thì thường chấp nhận được.

**`contenteditable` thay cho textarea.** Một `div` có thể sửa tự cao theo nội dung, không cần đo. Nhưng mất hết những gì textarea cho sẵn: giá trị thuần văn bản, `form` gửi được, hoàn tác của trình duyệt, không dán HTML lạ. Facebook dùng `contenteditable` (Draft.js, sau này là Lexical) cho ô soạn thảo có mention và định dạng, còn textarea cho các ô đơn giản.

**Lớp vỏ CSS Grid.** Đặt textarea và một phần tử ẩn chứa cùng nội dung vào cùng một ô grid; ô grid cao theo phần tử ẩn, textarea giãn theo ô. Không cần đo bằng JavaScript, chỉ cần chép giá trị sang phần tử ẩn qua một thuộc tính `data-` và `::after`. Vẫn phải giữ hai phần tử cùng style, y như gương.

## Edge case và cạm bẫy

- **Ô bị ẩn lúc đo lần đầu.** Bản gốc nhớ `initialHeight = offsetHeight - borderBoxOffset` ở lần đầu. Nếu lần đầu xảy ra khi ô đang `display: none` (trong tab chưa mở), `offsetHeight` là 0, chiều cao tối thiểu thành số âm và mất tác dụng. Tính từ `rows` hoặc `minRows` không phụ thuộc vào việc ô đang hiện hay ẩn.
- **Giá trị đổi bằng code.** Sự kiện `input` chỉ bắn khi người dùng gõ. Xoá ô sau khi gửi bình luận, hay điền sẵn khi trả lời, phải gọi `update()` thủ công. Demo gọi nó trong `useEffect` theo `value`.
- **Chiều rộng đổi.** Ô nằm trong khung co giãn thì chiều rộng đổi mà không có `input`. Kết hợp với `ResizeObserver` (xem bài #141) để đo lại.
- **Phông tải muộn.** Đo trước khi webfont tải xong thì đo theo phông dự phòng. `document.fonts.ready.then(update)` sửa được.
- **Thanh cuộn chiếm chỗ.** Khi chạm trần và thanh cuộn hiện, vùng chữ hẹp lại vài pixel, chỗ xuống dòng đổi. `clientWidth` đã trừ thanh cuộn nên gương đo theo chiều rộng mới ở lần sau; ở ngay lần chuyển trạng thái có thể lệch một dòng.
- **Gương rò rỉ.** Gương gắn vào `body`, không gỡ thì mỗi lần component mount lại để lại một textarea mồ côi. Luôn gọi `destroy()`.

## Dùng trong dự án

```tsx
import { useEffect, useRef } from 'react';
import { attachAutosize, supportsFieldSizing } from './textareaAutosize';

export function CommentBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const handle = useRef<ReturnType<typeof attachAutosize> | null>(null);

  useEffect(() => {
    if (!ref.current || supportsFieldSizing()) return; // CSS lo phần còn lại
    const h = attachAutosize(ref.current, { minRows: 1, maxRows: 8 });
    handle.current = h;
    document.fonts?.ready.then(() => h.update());
    return () => h.destroy();
  }, []);

  useEffect(() => {
    handle.current?.update();
  }, [value]);

  return <textarea ref={ref} className='comment' value={value} onChange={(e) => onChange(e.target.value)} placeholder='Viết bình luận...' />;
}
```

```css
.comment {
  field-sizing: content;
  min-height: 1lh;
  max-height: 8lh;
  resize: none;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { computeHeight, mirrorValue } from './textareaAutosize';

describe('computeHeight', () => {
  it('không thấp hơn chiều cao ban đầu', () => {
    expect(computeHeight({ contentHeight: 30, initialHeight: 40, boxOffset: 18, borderBox: false })).toEqual({ height: 40, capped: false });
  });
  it('border-box thì cộng padding và viền', () => {
    expect(computeHeight({ contentHeight: 60, initialHeight: 40, boxOffset: 18, borderBox: true }).height).toBe(78);
  });
  it('kẹp ở maxHeight và báo đã chạm trần', () => {
    expect(computeHeight({ contentHeight: 60, initialHeight: 40, boxOffset: 18, borderBox: true, maxHeight: 70 })).toEqual({ height: 70, capped: true });
  });
});

describe('mirrorValue', () => {
  it('dòng cuối rỗng vẫn có chữ', () => {
    expect(mirrorValue('a\n')).toBe('a\n...');
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS Basic User Interface Level 4**: `field-sizing: content | fixed`, áp dụng cho textarea, input và select.
- **`react-textarea-autosize`** (npm) dùng cùng ý tưởng gương: một textarea ẩn, chép một danh sách thuộc tính dài hơn sáu, tính chiều cao theo `minRows`/`maxRows`. **`autosize`** của Jack Moore thì đo trên chính ô thật.
- **Đơn vị `lh`** (CSS Values 4): một `lh` bằng `line-height` của phần tử, tiện để viết `max-height: 8lh`.
- Trong series: [#21](/blogs/facebook-smart-compose-ghost-text) (gợi ý chữ mờ trong ô nhập), [#98](/blogs/facebook-markdown-shortcuts-editor) (phím tắt Markdown), [#141](/blogs/facebook-element-resize-iframe) (theo dõi kích thước phần tử).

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
- **#142 Textarea tự giãn bằng ô gương** (bài này)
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




