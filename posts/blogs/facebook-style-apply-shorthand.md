---
title: 'Học từ Facebook #220: Ghi nhiều style một lần qua cssText, và cái giá của việc nhận ra thuộc tính con bằng tiền tố'
description: 'Module Style của facebook.com (67 module dùng nó) ghi nhiều thuộc tính CSS bằng cách đọc el.style.cssText thành một bảng, xoá các thuộc tính sẽ bị đè, rồi ghi lại cả chuỗi một lần. Bài này đọc StyleCore: regex hiểu ngoặc và chuỗi, phép xoá theo tiền tố làm mất border-radius khi đặt border, số 0 bị bỏ khi ghi, rồi viết lại thành hàm thuần trên chuỗi.'
date: '2026-12-15T12:20'
series: facebook
seriesOrder: 220
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-style-apply-shorthand.png
tags: ['facebook', 'css', 'dom', 'cssom', 'javascript']
---

Đặt năm thuộc tính style cho một phần tử thì cách tự nhiên là năm phép gán `el.style.x = ...`. Facebook có một hàm `Style.apply(el, { ... })` làm việc đó theo cách khác: đọc toàn bộ `el.style.cssText`, sửa trên một object thường, rồi ghi lại chuỗi một lần. Cách này cho một điểm kiểm soát duy nhất (kiểm tra giá trị, đổi `opacity` cho trình duyệt cũ), nhưng cũng buộc nó phải tự hiểu cú pháp CSS và tự quyết định thuộc tính nào đè thuộc tính nào.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), code nằm ở `StyleCore`, được bọc lại thành module `Style` (thêm khả năng nhận id phần tử dạng chuỗi). 67 module phụ thuộc vào `Style`: hộp thoại, typeahead, các lớp căn vị trí như `Alignment`, hiệu ứng `Animation`...

> [!TIP]
> **Tóm tắt**
> - `apply` đọc `cssText` bằng một regex hiểu ngoặc đơn và chuỗi trong giá trị, nên `url("a;b.png")` hay `url(data:...;base64,...)` không bị cắt ở dấu `;`.
> - Mỗi thuộc tính mới (đổi camelCase sang gạch nối) xoá thuộc tính cũ cùng tên và mọi thuộc tính có tên **bắt đầu bằng** `tên-`, rồi ghi đè; cuối cùng ghi lại `cssText` một lần.
> - Giá trị rỗng `""` là cách xoá một thuộc tính. Nhưng phép ghi lại bỏ mọi giá trị "falsy", nên số `0` (`opacity: 0`) cũng bị bỏ.
> - Xoá theo tiền tố làm `border` xoá luôn `border-radius`, `border-collapse`; `font` xoá `font-feature-settings`.
> - Lúc phát triển, số không có đơn vị cho thuộc tính cần đơn vị (`width: 10`) và chiều rộng, cao âm là lỗi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/style-apply" title="Demo style apply" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/style-apply" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/styleApply.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/styleApply.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Ô trái là `cssText` hiện có của một phần tử và danh sách style cần ghi; ô phải là kết quả theo hai cách. Mặc định ghi `border`, `marginTop: 8` và `opacity: 0`: cột "như bản gốc" mất `border-radius` và `border-collapse` (dòng đỏ "Bị xoá thêm"), và không còn `opacity` nào cả, vì số 0 bị bỏ khi ghi. Cột bản viết lại giữ hai thuộc tính kia và ghi `opacity:0`. Dòng cảnh báo vàng là kiểm tra lúc phát triển: `marginTop: 8` thiếu đơn vị.

## Facebook làm thế nào?

```js
// StyleCore (rút gọn)
const DECL = /\s*([^\s:]+)\s*:\s*([^;('"]*(?:(?:\([^)]*\)|"[^"]*"|'[^']*')[^;(?:'"]*)*)(?:;|$)/g;

function parse(css) { const o = {}; css.replace(DECL, (_, k, v) => { o[k] = v; return v; }); return o; }
function serialize(o) { let s = ''; for (const k in o) if (o[k]) s += k + ':' + o[k] + ';'; return s; }

function check(fn, prop, v) {
  switch (hyphenate(prop)) {
    case 'font-weight': case 'line-height': case 'opacity': case 'z-index':
    case 'animation-iteration-count': case '-webkit-animation-iteration-count':
      break;                                            // số trần là hợp lệ
    case 'width': case 'height':
      if (parseInt(v, 10) < 0) invariant(false /* chiều rộng, cao âm */);
    default:
      if (!(isNaN(v) || !v || v === '0')) invariant(false /* thiếu đơn vị, có phải ý là v + 'px'? */);
  }
}

apply(el, styles) {
  for (const k in styles) check('Style.apply', k, styles[k]);
  if ('opacity' in styles && getOpacityStyleName() === 'filter') {
    styles.filter = 'alpha(opacity=' + styles.opacity * 100 + ')';  // IE cũ
    delete styles.opacity;
  }
  const cur = parse(el.style.cssText);
  for (const k in styles) {
    const v = styles[k];
    delete styles[k];                                    // sửa luôn object của người gọi
    const p = hyphenate(k);
    for (const old in cur) if (old === p || old.indexOf(p + '-') === 0) delete cur[old];
    styles[p] = v;
  }
  Object.assign(cur, styles);
  el.style.cssText = serialize(cur);
}
```

Người gọi dùng `""` để xoá và chuỗi `"0"` để đặt về không, ví dụ trong `Alignment`:

```js
// Alignment (rút gọn)
Style.apply(arrow, {
  left:   x === LEFT   ? '0' : '',
  right:  x === RIGHT  ? '0' : '',
  top:    y === TOP    ? '0' : '',
  bottom: y === BOTTOM ? '0' : '',
});
```

## Bên trong: đọc cssText, đè, ghi lại

**Regex đọc khai báo.** Tên là chuỗi không có khoảng trắng hay dấu hai chấm. Giá trị là một dãy ký tự không phải `;`, `(` hay dấu nháy, xen kẽ với các nhóm `( ... )`, `"..."`, `'...'`. Nhờ vậy dấu `;` bên trong `url(data:image/png;base64,...)` hay trong một chuỗi không kết thúc khai báo. Phần sau nhóm, `[^;(?:'"]*`, có một chỗ lạ: `?:` nằm trong lớp ký tự, nên nó là hai ký tự `?` và `:` chứ không phải nhóm không bắt. Hệ quả nhỏ: sau một nhóm ngoặc hay chuỗi, giá trị không được chứa `?` hay `:`. Thử `content:"a" b:c` thì regex bỏ mất `content` và đọc ra một khai báo `b: c`.

**Đè và xoá.** Đặt `margin-top` khi đã có `margin-top` thì thay giá trị. Đặt `margin` khi đã có `margin-top` thì phải xoá `margin-top`, vì nếu ghi `margin:8px;margin-top:4px` theo thứ tự cũ thì `margin-top` vẫn thắng (khai báo sau đè khai báo trước). Bản gốc giải quyết bằng một luật chung: xoá mọi thuộc tính bắt đầu bằng `margin-`. Luật này đúng cho `margin`, `padding`, `background`, nhưng sai cho những họ có thuộc tính cùng tiền tố mà không thuộc viết tắt: `border-radius` và `border-collapse` không phải phần của `border`, `font-feature-settings` không phải phần của `font`, `flex-direction` và `flex-wrap` không phải phần của `flex`.

**Ghi lại một lần.** Ghi `cssText` thay cả style nội tuyến bằng chuỗi mới, nên chỉ một lần phân tích lại của trình duyệt. Ngày nay lợi ích về hiệu năng so với năm phép gán liên tiếp không đáng kể (trình duyệt gom thay đổi style tới lần tính layout kế tiếp), nhưng cách này vẫn cho một chỗ duy nhất để kiểm tra và đổi tên.

**Giá trị rỗng để xoá.** `serialize` bỏ thuộc tính có giá trị "falsy". Ý định là cho `""` xoá thuộc tính, như `Alignment` dùng ở trên. Nhưng `if (o[k])` cũng bỏ số `0` và `NaN`. Người gọi trong dump dùng chuỗi `"0"` nên tránh được, tôi đoán là vì đã từng vấp.

**Kiểm tra lúc phát triển.** Gán `el.style.width = 10` không có tác dụng (trình duyệt bỏ giá trị không hợp lệ) và không báo lỗi. `check` bắt trường hợp đó, trừ các thuộc tính thật sự không có đơn vị. `getOpacityStyleName` dò một lần xem trình duyệt có `opacity` không; nếu không thì đổi sang `filter: alpha(opacity=...)` của IE cũ.

## Viết lại

::: spoiler `src/lib/styleApply.ts`: đọc và ghi cssText, đè theo tiền tố như bản gốc và đè theo bảng viết tắt

```ts /**
 * Viết lại ý tưởng của `StyleCore` (module `Style` của facebook.com, 67 module dùng nó):
 * - `apply(el, styles)`: đọc `el.style.cssText` thành một bảng thuộc tính → giá trị, xoá các thuộc tính
 *   con mà thuộc tính viết tắt mới sẽ ghi đè (đặt `margin` thì xoá `margin-left`...), gộp, rồi ghi lại
 *   `cssText` MỘT lần; giá trị rỗng thì thuộc tính bị bỏ khi ghi lại;
 * - kiểm tra lúc phát triển: số không có đơn vị cho thuộc tính cần đơn vị (`width: 10`) và chiều rộng,
 *   cao âm là lỗi;
 * - regex đọc `cssText` hiểu ngoặc đơn và chuỗi trong giá trị (`url(data:...;base64,...)`).
 * Bản gốc nhận ra thuộc tính con bằng TIỀN TỐ (`h.indexOf(prop + '-') === 0`): đặt `border` cũng xoá
 * `border-radius`, `border-collapse`; đặt `font` xoá cả `font-feature-settings`.
 * Bản gốc ghi lại bằng `a[c] && ...` nên giá trị số 0 (`opacity: 0`, `width: 0`) bị bỏ, kèm theo
 * thuộc tính cũ đã bị xoá: phần tử quay về giá trị của stylesheet.
 * Khác bản gốc: hàm thuần trên chuỗi `cssText`; thêm bảng thuộc tính con thật cho các viết tắt hay gặp;
 * kiểm tra trả về cảnh báo thay vì ném lỗi.
 */

/** Regex của bản gốc (giữ nguyên, kể cả `?:` lọt vào trong lớp ký tự). */
export const CSS_DECL_RE =
  /\s*([^\s:]+)\s*:\s*([^;('"]*(?:(?:\([^)]*\)|"[^"]*"|'[^']*')[^;(?:'"]*)*)(?:;|$)/g;

export type StyleMap = Record<string, string>;

export function parseCssText(css: string): StyleMap {
  const out: StyleMap = {};
  css.replace(CSS_DECL_RE, (_m, prop: string, value: string) => {
    out[prop] = value;
    return value;
  });
  return out;
}

/** Như bản gốc: bỏ thuộc tính có giá trị "falsy" (chuỗi rỗng, và cả số 0 nếu để nguyên kiểu số). */
export function serializeCss(map: Record<string, string | number>): string {
  let s = '';
  for (const k in map) if (map[k]) s += `${k}:${map[k]};`;
  return s;
}

export function hyphenate(prop: string): string {
  return prop.replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^ms-/, '-ms-');
}

export interface ApplyResult {
  cssText: string;
  removed: string[];
}

/** Cách của bản gốc: xoá theo tiền tố `prop-`, giữ nguyên kiểu giá trị (nên số 0 bị bỏ khi ghi). */
export function applyLikeOriginal(cssText: string, styles: Record<string, string | number>): ApplyResult {
  return applyWith(cssText, styles, (existing, prop) => existing === prop || existing.startsWith(prop + '-'), false);
}

const SIDES = ['top', 'right', 'bottom', 'left'];
/** Thuộc tính viết tắt → các thuộc tính con nó đặt lại (rút gọn, đủ cho các trường hợp hay gặp). */
export const SHORTHANDS: Record<string, string[]> = {
  margin: SIDES.map((s) => `margin-${s}`),
  padding: SIDES.map((s) => `padding-${s}`),
  inset: SIDES,
  border: [
    ...SIDES.flatMap((s) => [`border-${s}`, `border-${s}-width`, `border-${s}-style`, `border-${s}-color`]),
    'border-width', 'border-style', 'border-color', 'border-image',
  ],
  'border-width': SIDES.map((s) => `border-${s}-width`),
  'border-color': SIDES.map((s) => `border-${s}-color`),
  'border-style': SIDES.map((s) => `border-${s}-style`),
  'border-radius': ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => `border-${c}-radius`),
  background: ['color', 'image', 'position', 'size', 'repeat', 'attachment', 'origin', 'clip'].map((p) => `background-${p}`),
  font: ['style', 'variant', 'weight', 'stretch', 'size', 'family'].map((p) => `font-${p}`).concat('line-height'),
  flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
  overflow: ['overflow-x', 'overflow-y'],
  transition: ['property', 'duration', 'timing-function', 'delay'].map((p) => `transition-${p}`),
};

/** Bản viết lại: chỉ xoá đúng thuộc tính con theo bảng. */
export function applyStyles(cssText: string, styles: Record<string, string | number>): ApplyResult {
  return applyWith(cssText, styles, (existing, prop) => existing === prop || (SHORTHANDS[prop]?.includes(existing) ?? false), true);
}

function applyWith(
  cssText: string,
  styles: Record<string, string | number>,
  overrides: (existing: string, prop: string) => boolean,
  stringify: boolean,
): ApplyResult {
  const current: Record<string, string | number> = parseCssText(cssText);
  const removed: string[] = [];
  const next: Record<string, string | number> = {};
  for (const key of Object.keys(styles)) {
    const prop = hyphenate(key);
    for (const existing of Object.keys(current)) {
      if (overrides(existing, prop)) {
        if (existing !== prop) removed.push(existing);
        delete current[existing];
      }
    }
    next[prop] = stringify ? String(styles[key]) : styles[key];
  }
  return { cssText: serializeCss({ ...current, ...next }), removed };
}

const UNITLESS = new Set(['font-weight', 'line-height', 'opacity', 'z-index', 'animation-iteration-count', '-webkit-animation-iteration-count']);

/** Kiểm tra lúc phát triển, như invariant của bản gốc; trả về câu cảnh báo hoặc null. */
export function checkStyleValue(prop: string, value: string | number): string | null {
  const p = hyphenate(prop);
  if (UNITLESS.has(p)) return null;
  const v = String(value);
  if ((p === 'width' || p === 'height') && parseInt(v, 10) < 0) return `${p} không được âm: ${v}`;
  if (v !== '' && v !== '0' && !Number.isNaN(Number(v))) return `${p}: ${v} thiếu đơn vị, có phải ý là ${v}px?`;
  return null;
}
```

:::

## Đi qua code

- **`CSS_DECL_RE`** giữ nguyên regex gốc, kể cả `?:` lạc, để bài test cho thấy đúng hành vi.
- **`parseCssText`**, **`serializeCss`**, **`hyphenate`** là ba hàm nhỏ của bản gốc. `hyphenate` gốc chỉ thêm gạch nối trước chữ hoa rồi viết thường; bản viết lại đổi thêm `ms-` thành `-ms-` cho `msTransform`, như React.
- **`applyLikeOriginal`** xoá theo tiền tố và giữ nguyên kiểu giá trị, nên tái hiện cả chuyện số 0 bị bỏ.
- **`applyStyles`** dùng bảng `SHORTHANDS` (rút gọn, đủ cho các viết tắt hay gặp) và đổi mọi giá trị thành chuỗi trước khi ghi, nên `0` thành `"0"` và được giữ.
- **`ApplyResult.removed`** liệt kê các thuộc tính bị xoá thêm, để demo và test nhìn thấy tác dụng phụ.
- **`checkStyleValue`** trả câu cảnh báo thay vì ném lỗi. Không có nhánh `filter` cho IE.
- Cả hai hàm nhận và trả chuỗi `cssText`, không đụng DOM, không sửa object `styles` của người gọi.

## Tại sao không làm cách khác?

**Tại sao không gán từng thuộc tính?** `el.style.setProperty(name, value)` là cách chuẩn và trình duyệt tự xử lý viết tắt: đặt `margin` sẽ đặt lại cả bốn thuộc tính con, không đụng `border-radius`. Nếu bạn không cần điểm kiểm soát chung, đó là lựa chọn tốt nhất; bản viết lại chủ yếu để hiểu và kiểm thử ý tưởng.

**Tại sao không dùng class?** Với những giá trị tính lúc chạy (toạ độ, kích thước theo nội dung), class không đủ. `Style.apply` chủ yếu được dùng cho đúng loại giá trị đó, như `width: c + 'px'` trong `DialogExpansion`.

**Tại sao bảng viết tắt chứ không phải danh sách đầy đủ?** Danh sách đầy đủ theo đặc tả rất dài (`grid`, `font`, `border` đều có nhiều cấp). Bảng trong bài đủ cho các trường hợp hay gặp; nếu thiếu thì hậu quả là một thuộc tính con cũ không bị xoá, tức là sai theo hướng ít gây bất ngờ hơn so với xoá nhầm.

## Edge case và cạm bẫy

- **`opacity: 0` biến mất.** Theo bản gốc, ghi số 0 thì thuộc tính cũ bị xoá và giá trị mới không được ghi: phần tử quay về giá trị của stylesheet, thường là hiện rõ. Dùng chuỗi `"0"`.
- **Object `styles` bị sửa.** Bản gốc xoá khoá camelCase và thêm khoá gạch nối vào chính object người gọi truyền vào, lại còn trong lúc `for...in` trên nó. Ai dùng lại object đó sẽ thấy khoá đã đổi; nếu có `opacity` trên IE cũ, khoá `opacity` đã thành `filter`.
- **`!important` và biến CSS.** `cssText` đọc ra `color:red !important` thành giá trị `red !important`, và ghi lại vẫn giữ. Biến CSS có chữ hoa trong tên, như `--myVar`, đi qua `hyphenate` sẽ thành `--my-var`, tức là một biến khác. Đặt biến CSS bằng `setProperty`.
- **Thứ tự thuộc tính thay đổi.** Thuộc tính mới luôn được ghi sau thuộc tính cũ. Với viết tắt và thuộc tính con cùng có mặt sau một lần `apply`, thứ tự này quyết định cái nào thắng.
- **Thiếu đơn vị không bị sửa.** Cảnh báo chỉ có lúc phát triển; giá trị `margin-top:8` vẫn được ghi và trình duyệt bỏ qua nó. Nếu muốn giống React, tự thêm `px` cho các thuộc tính không thuộc danh sách không đơn vị.
- **Regex và dấu `?`, `:`.** Như ở trên, giá trị có `?` hoặc `:` sau một chuỗi trong nháy sẽ bị đọc sai. Hiếm gặp với style nội tuyến, nhưng có thể xảy ra với `content`.

## Dùng trong dự án

```ts
import { applyStyles, checkStyleValue } from './styleApply';

function setStyles(el: HTMLElement, styles: Record<string, string | number>) {
  if (import.meta.env.DEV) {
    for (const [k, v] of Object.entries(styles)) {
      const w = checkStyleValue(k, v);
      if (w) console.warn(w);
    }
  }
  el.style.cssText = applyStyles(el.style.cssText, styles).cssText;
}

setStyles(tooltip, { left: `${x}px`, top: `${y}px`, opacity: 0, transition: 'opacity .2s' });
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { applyLikeOriginal, applyStyles, checkStyleValue, parseCssText } from './styleApply';

describe('parseCssText', () => {
  it('không cắt ở dấu chấm phẩy trong ngoặc hay chuỗi', () => {
    expect(parseCssText('background:url(data:image/png;base64,AAA);color:red')).toEqual({
      background: 'url(data:image/png;base64,AAA)',
      color: 'red',
    });
    expect(parseCssText('background:url("a;b.png") no-repeat;')).toEqual({ background: 'url("a;b.png") no-repeat' });
  });

  it('dấu hai chấm sau một chuỗi làm đọc sai (do ?: nằm trong lớp ký tự)', () => {
    expect(parseCssText('content:"a" b:c;color:red;')).toEqual({ b: 'c', color: 'red' });
  });
});

describe('apply', () => {
  const css = 'border-radius:8px;border-collapse:collapse;margin-top:4px;';

  it('bản gốc xoá theo tiền tố, bản viết lại theo bảng viết tắt', () => {
    expect(applyLikeOriginal(css, { border: '1px solid' }).removed).toEqual(['border-radius', 'border-collapse']);
    expect(applyStyles(css, { border: '1px solid' }).removed).toEqual([]);
  });

  it('viết tắt xoá thuộc tính con cũ', () => {
    expect(applyStyles(css, { margin: '8px' }).cssText).toBe('border-radius:8px;border-collapse:collapse;margin:8px;');
  });

  it('số 0 bị bản gốc bỏ, bản viết lại giữ', () => {
    expect(applyLikeOriginal('opacity:.5;', { opacity: 0 }).cssText).toBe('');
    expect(applyStyles('opacity:.5;', { opacity: 0 }).cssText).toBe('opacity:0;');
  });

  it('chuỗi rỗng xoá thuộc tính', () => {
    expect(applyStyles('left:4px;top:2px;', { left: '' }).cssText).toBe('top:2px;');
  });

  it('không sửa object của người gọi', () => {
    const s = { marginTop: '4px' };
    applyStyles('', s);
    expect(s).toEqual({ marginTop: '4px' });
  });
});

describe('checkStyleValue', () => {
  it('bắt số thiếu đơn vị và chiều rộng âm', () => {
    expect(checkStyleValue('marginTop', 8)).toContain('px');
    expect(checkStyleValue('width', '-3px')).toContain('âm');
    expect(checkStyleValue('opacity', 0.5)).toBeNull();
    expect(checkStyleValue('top', 0)).toBeNull();
  });
});
```

:::

## So với thư viện và chuẩn web

- **`CSSStyleDeclaration.setProperty`.** Chuẩn, tự xử lý viết tắt đúng theo đặc tả, có tham số `priority` cho `!important`.
- **CSS Typed OM (`el.attributeStyleMap.set('margin-top', CSS.px(8))`).** Giá trị có kiểu, không phải nối chuỗi `px`; có trên Chromium và Safari mới.
- **React `style={{ }}`.** Tự thêm `px` cho số với các thuộc tính không thuộc danh sách không đơn vị (danh sách đó rất giống danh sách của `check`), và gán từng thuộc tính bằng `style[name]` hoặc `setProperty`.
- **jQuery `.css({ ... })`.** Cũng nhận object, cũng tự thêm `px`, gán từng thuộc tính.
- Trong series: [#141 biết khi phần tử đổi cỡ bằng iframe vô hình](/blogs/facebook-element-resize-iframe), [#142 ô nhập tự giãn bằng bản sao ẩn](/blogs/facebook-textarea-autosize-mirror).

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
- **#220 Ghi nhiều style qua cssText** (bài này)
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




