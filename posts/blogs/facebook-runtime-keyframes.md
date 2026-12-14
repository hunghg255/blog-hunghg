---
title: 'Học từ Facebook #115: sinh @keyframes lúc chạy, ghi nhớ luật và chạy lại bằng reflow'
description: 'KeyframeAnimation của Facebook tạo animation CSS từ JavaScript: một thẻ style dùng chung, insertRule, builder kiểu chuỗi, ghi nhớ theo thân keyframes để animation giống nhau dùng chung một tên, chạy lại bằng bỏ class, đọc offsetWidth, thêm class. Kèm hai cạm bẫy: hai duration dùng chung một selector, và animationend của phần tử con.'
date: '2026-12-13T10:50'
series: facebook
seriesOrder: 115
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-runtime-keyframes.png
tags: ['facebook', 'css', 'animation', 'cssom', 'performance']
---

Có những animation không viết sẵn trong file CSS được: điểm đến phụ thuộc vị trí con trỏ, kích thước phụ thuộc nội dung, màu phụ thuộc chủ đề của cuộc trò chuyện. Cách phổ biến hôm nay là Web Animations API (`el.animate()`), nhưng mã Facebook có từ trước khi API đó dùng được ở mọi nơi, và họ có một module nhỏ làm việc này bằng CSS thuần: **sinh luật `@keyframes` lúc chạy** rồi gắn vào trang.

Module `KeyframeAnimation` chỉ khoảng 100 dòng. Nó có một mẹo ghi nhớ thông minh (hai animation giống nhau dùng chung một luật), cách chạy lại một animation CSS mà ai cũng từng phải tra Google, và hai cạm bẫy nhỏ mà demo tái hiện được.

> [!TIP]
> **Tóm tắt**
> - **Một thẻ `<style>` dùng chung** cho mọi animation, tạo lần đầu dùng, thêm luật bằng `sheet.insertRule()`: không đụng `innerHTML`, không làm trình duyệt phân tích lại cả stylesheet.
> - **Builder kiểu chuỗi**: `new KeyframeAnimation(el).defineKeyframes({...}).setDuration(0.3).setFinishedCallback(cb).start()`. Mỗi animation có tên riêng `KeyframeAnimation-<id>`; `start()` chèn `@keyframes tên {…}` và một luật class `.tên { animation-name; animation-duration; … }`, rồi thêm class vào phần tử.
> - **Ghi nhớ**: khoá là thân luật `@keyframes` **đã bỏ tên**, viết thường, xoá khoảng trắng. Animation sau có thân giống hệt thì lấy lại tên cũ, không chèn luật mới. Thuộc tính trong mỗi mốc được sắp xếp trước, nên thứ tự khai báo không làm hỏng khoá.
> - **Chạy lại**: bỏ class, đọc `el.offsetWidth` (ép trình duyệt tính lại style), thêm class.
> - **Hai cạm bẫy**: (1) hai animation cùng keyframes, khác duration, dùng chung tên nên chung **selector** `.tên`; luật class chèn sau thắng cho **cả hai** phần tử. (2) Callback "xong" nghe mọi `animationend` nổi bọt lên phần tử, kể cả của phần tử con.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/runtime-keyframes" title="Demo runtime-keyframes" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/runtime-keyframes" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/runtimeKeyframes.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/runtimeKeyframes.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### `KeyframeAnimation` (bundle `207.js`)

Constructor (đặt lại tên cho dễ đọc):

```js
constructor(element) {
  this.element = element;
  this.memoize = true;
  this.props = new Map([['animation-name', 'KeyframeAnimation-' + uniqueID()]]);
  this.frames = new Map();
  if (!KeyframeAnimation.sheet) {
    const style = document.createElement('style');
    document.head.appendChild(style);
    KeyframeAnimation.sheet = style.sheet;
    KeyframeAnimation.memo = new Map();
  }
  this.prefix = UserAgent.isEngine('WebKit') ? '-webkit-' : '';
}
```

Stylesheet và bảng ghi nhớ là **biến static** của class: một cho cả trang.

Định nghĩa keyframes:

```js
defineKeyframes(frames) {
  for (const [key, props] of Object.entries(frames)) {
    const pct = parseFloat(key);
    invariant(pct >= 0 && pct <= 100, 'keyframe ngoài 0..100');
    let decl = '';
    for (const [k, v] of Object.entries(props).sort()) decl += k + ': ' + v + ';';
    this.frames.set(pct, decl);
  }
  return this;
}
```

`Object.entries(props).sort()` là chi tiết nhỏ quyết định: `{ opacity: 0, transform: 'scale(0)' }` và `{ transform: 'scale(0)', opacity: 0 }` cho ra cùng một chuỗi. Hàm anh em `defineKeyframe(pct, props)` còn tự thêm tiền tố `-webkit-` cho `transform` và `animation-*` trên WebKit cũ.

Các setter (`setDuration`, `setTimingFunction`, `setIterationCount`, `setFillMode`, `setDirection`, `setAnimationDelay`) chỉ ghi vào `props` và trả về `this`.

Bắt đầu:

```js
start() {
  invariant(this.props.has('animation-duration'), 'cần duration');
  if (this.finished) { this.restartAnimation(); return; }

  const keyframesRule = this.buildKeyframes();         // "@keyframes KeyframeAnimation-7 {0% {…}100% {…}}"
  const key = keyframesRule.substring(keyframesRule.indexOf('{') + 1).toLowerCase().replace(/\s+/g, '');
  let name;
  if (this.memoize && memo.has(key)) {
    name = memo.get(key);
    this.props.set('animation-name', name);             // dùng lại tên cũ
  } else {
    sheet.insertRule(keyframesRule, sheet.cssRules.length);
    name = this.props.get('animation-name');
    if (this.memoize) memo.set(key, name);
  }
  const classRule = this.buildClassRule(name);         // ".KeyframeAnimation-7 {animation-name: …; animation-duration: 0.3s;}"
  if (!this.memoize || !memo.has(classRule)) {
    sheet.insertRule(classRule, sheet.cssRules.length);
    if (this.memoize) memo.set(classRule, name);
  }
  queryThenMutateDOM(() => {}, () => {
    ReactTransitionEvents.addEndEventListener(this.element, () => this.onEnd());
    CSS.addClass(this.element, name);
  });
}
```

Thêm class được đưa vào `queryThenMutateDOM`, hàng đợi gom đọc/ghi DOM của Facebook để tránh layout thrashing (đọc rồi ghi xen kẽ).

Chạy lại và kết thúc:

```js
restartAnimation() {
  CSS.removeClass(this.element, this.props.get('animation-name'));
  this.element.offsetWidth;                            // ép tính lại style
  this.finished = false;
  CSS.addClass(this.element, this.props.get('animation-name'));
}
onEnd() {
  if (!this.finished) { this.onFinished?.(this.element); this.finished = true; }
}
```

## Bên trong: CSSOM, ghi nhớ, và vì sao cần đọc `offsetWidth`

### `insertRule` thay vì `innerHTML`

Thêm chữ vào `style.textContent` bắt trình duyệt phân tích lại **toàn bộ** stylesheet và tính lại style cho mọi phần tử. `sheet.insertRule(rule, index)` chỉ phân tích một luật và thêm vào danh sách. Đây cũng là cách các thư viện CSS-in-JS chạy lúc runtime (styled-components, emotion ở chế độ production) chèn style: một thẻ `<style>`, rất nhiều `insertRule`.

### Ghi nhớ theo thân luật

Mỗi `new KeyframeAnimation` tạo một tên mới. Nếu một animation "bật lên" được dùng cho 50 phần tử, không có ghi nhớ thì sheet có 50 luật `@keyframes` giống hệt nhau, khác mỗi tên, cộng 50 luật class. Và vì không ai xoá luật, mỗi lần hiện lại thêm 100 luật nữa.

Khoá ghi nhớ là phần sau dấu `{` đầu tiên: bỏ chữ `@keyframes KeyframeAnimation-7`, chỉ giữ thân. Viết thường và xoá khoảng trắng để `0% { opacity: 0 }` và `0%{opacity:0}` là một. Hai animation cùng thân thì dùng chung tên, nên chung luật `@keyframes`.

Demo tab 1 bật 20 chấm cùng animation: có ghi nhớ, lần đầu chèn 2 luật, các lần sau 0 luật; không ghi nhớ, mỗi lần 40 luật, và bộ đếm luật ở đầu trang chỉ tăng.

### Chạy lại một animation CSS

Animation CSS chạy khi `animation-name` của phần tử **thay đổi** (từ không có thành có). Bỏ class rồi thêm lại ngay trong cùng một đoạn JavaScript không đổi gì cả: trình duyệt chỉ tính style khi cần, và tới lúc đó, class vẫn y như trước. Đọc một thuộc tính layout như `offsetWidth` ở giữa bắt trình duyệt tính style **ngay lúc đó** (lúc class đang vắng), nên lần thêm sau được coi là một animation mới.

Demo tab 3 có công tắc bỏ bước đọc `offsetWidth`: bấm "Chạy" bao nhiêu lần, bộ đếm `animationstart` vẫn đứng yên.

### Cạm bẫy 1: hai duration, một selector

Ghi nhớ dùng chung **tên** khi thân keyframes giống nhau. Nhưng luật class dùng chính tên đó làm selector. Hai animation cùng keyframes, A muốn 1,5 s, B muốn 6 s:

```css
@keyframes KeyframeAnimation-1 { 0% {transform: translateX(0);} 100% {transform: translateX(260px);} }
.KeyframeAnimation-1 { animation-name: KeyframeAnimation-1; animation-duration: 1.5s; }   /* A */
.KeyframeAnimation-1 { animation-name: KeyframeAnimation-1; animation-duration: 6s; }     /* B, chèn sau */
```

Khoá ghi nhớ của luật class là **cả chuỗi luật**, nên hai luật khác nhau đều được chèn. Nhưng chúng có **cùng selector** và cùng độ ưu tiên: luật chèn sau thắng cho mọi phần tử mang class đó. A đang chạy 1,5 s bỗng chậm lại thành 6 s. Và vì sheet không bao giờ xoá luật, từ đó về sau mọi animation có keyframes này đều chạy 6 s, dù gọi `setDuration(1.5)`.

Demo tab 2 đọc `getComputedStyle(A).animationDuration` mỗi 150 ms: chạy A rồi chạy B, con số của A đổi từ 1.5s thành 6s.

Bản sửa trong `src/lib/runtimeKeyframes.ts` (chế độ `'fixed'`): selector là tên animation **cộng mã băm** của các thuộc tính, nên mỗi tổ hợp duration, timing, iteration… có class riêng, vẫn dùng chung luật `@keyframes`.

### Cạm bẫy 2: `animationend` nổi bọt

`ReactTransitionEvents.addEndEventListener` gắn listener `animationend` vào phần tử. Sự kiện `animationend` **nổi bọt**: một phần tử con có animation riêng (một chấm nhấp nháy, một icon xoay) kết thúc trước sẽ gọi callback "xong" của cha. Cờ `finished` đặt thành `true`, nên khi animation thật của cha kết thúc, callback không chạy lần nữa, và lần `start()` kế tiếp đi vào nhánh "chạy lại" dù animation đầu chưa xong.

Demo tab 4: hộp chạy 2 giây, bên trong có chấm nhấp nháy 0,3 giây. Bản gốc báo xong sau khoảng 300 ms. Bản sửa lọc `e.target === el && e.animationName === tên` và báo đúng 2000 ms.

## Viết lại

::: spoiler `src/lib/runtimeKeyframes.ts`: builder, ghi nhớ, chạy lại

```ts title=src/lib/runtimeKeyframes.ts
export function declarations(props: Record<string, string | number>): string {
  return Object.entries(props)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}: ${v};`)
    .join('');
}

export function memoKey(rule: string): string {
  return rule.substring(rule.indexOf('{') + 1).toLowerCase().replace(/\s+/g, '');
}

export class KeyframeAnimation {
  // …các trường: el, sheet, opts, frames, props, finished, started, className, onFinish, listener

  start(): this {
    if (!this.props.has('animation-duration')) throw new Error('Cần setDuration trước khi start');
    if (this.finished) return this.restart();
    if (this.started) return this;
    this.started = true;
    const kf = buildKeyframesRule(this.animationName, this.frames);
    const key = memoKey(kf);
    const { memoize, mode } = this.opts;
    if (memoize && this.memo.has(key)) {
      this.props.set('animation-name', this.memo.get(key)!);
    } else {
      this.sheet.insertRule(kf, this.sheet.cssRules.length);
      if (memoize) this.memo.set(key, this.animationName);
    }
    const name = this.animationName;
    // 'original': selector = tên (cạm bẫy 1). 'fixed': tên + mã băm thuộc tính.
    const selector = mode === 'fixed' ? `${name}-${hash([...this.props].join(';'))}` : name;
    const rule = this.classRule(selector);
    if (!memoize || !this.memo.has(rule)) {
      this.sheet.insertRule(rule, this.sheet.cssRules.length);
      if (memoize) this.memo.set(rule, selector);
    }
    this.className = selector;
    this.listen();
    this.el.classList.add(selector);
    return this;
  }

  restart(): this {
    this.el.classList.remove(this.className);
    if (!this.opts.skipReflow) void this.el.offsetWidth;
    this.finished = false;
    this.el.classList.add(this.className);
    return this;
  }

  private listen() {
    if (this.listener) return;
    this.listener = (e: AnimationEvent) => {
      if (this.opts.mode === 'fixed' && (e.target !== this.el || e.animationName !== this.animationName)) return; // cạm bẫy 2
      if (this.finished) return;
      this.finished = true;
      this.onFinish?.(this.el);
    };
    this.el.addEventListener('animationend', this.listener);
  }
}
```

:::

Constructor nhận thêm một `SheetLike` tuỳ chọn (chỉ cần `insertRule` và `cssRules.length`), để test bằng một sheet giả trong Node mà không cần DOM.

## Đi qua code

1. **Bảng ghi nhớ gắn theo sheet** (`WeakMap<SheetLike, Map>`), thay cho biến static: test với sheet giả không lẫn với sheet thật của trang.
2. **Khoá ghi nhớ của keyframes và của luật class nằm chung một `Map`**, như bản gốc. Không đụng nhau vì khoá keyframes không có tên, còn khoá luật class bắt đầu bằng dấu chấm.
3. **`start()` khi đang chạy không làm gì**: bản gốc trong trường hợp này chèn lại (hoặc tìm thấy trong bảng ghi nhớ) và thêm lại đúng class đó, cũng không có tác dụng. Muốn chạy lại giữa chừng thì gọi `restart()`.
4. **`dispose()`** gỡ listener và class. Bản gốc không có: listener `animationend` sống cùng phần tử.
5. **Thứ tự mốc** giữ theo thứ tự khai báo (`Map` giữ thứ tự chèn), như bản gốc. Vì vậy `{0: …, 100: …}` và `{100: …, 0: …}` cho hai khoá khác nhau; với object có khoá là số, JavaScript luôn liệt kê theo thứ tự số tăng dần nên trường hợp này hiếm gặp.

Tab cuối của demo chạy cùng animation bằng `el.animate()`: không thêm luật nào vào sheet, không cần tên, có Promise `finished`.

## Tại sao không làm cách khác?

**Inline style `style.animation = …`.** Vẫn cần luật `@keyframes` ở đâu đó: inline style không chứa được keyframes. Phần class thì làm inline được, và tránh được cạm bẫy 1 (mỗi phần tử một inline style riêng). Nhưng Facebook chọn class để `queryThenMutateDOM` chỉ phải thêm một class.

**Một thẻ `<style>` mỗi animation.** Mỗi thẻ là một stylesheet mới trong `document.styleSheets`; vài trăm thẻ làm việc tính style chậm đi. Một sheet, nhiều luật là chuẩn của mọi thư viện CSS-in-JS.

**Không ghi nhớ.** Sheet phình mãi: mỗi lần hiện một thông báo, một tin nhắn, thêm hai luật. Trên một trang mở cả ngày như Messenger, đó là hàng nghìn luật.

**Web Animations API (`el.animate`).** Ngày nay đây là lựa chọn mặc định: không sheet, không tên, không cạm bẫy selector, có `pause()`, `reverse()`, `currentTime`, `finished`. Animation chạy trên compositor như CSS nếu chỉ dùng `transform` và `opacity`. Lý do duy nhất để còn sinh keyframes là cần animation sống trong CSS (để class khác ghi đè, để `:hover` dừng nó, để SSR gửi kèm HTML), hoặc phải chạy trên trình duyệt quá cũ.

**`setTimeout` để chạy lại** (`requestAnimationFrame(() => el.classList.add(...))`). Cũng được, nhưng cần hai frame mới chắc (một rAF có thể chạy trước lần tính style kế tiếp). `offsetWidth` đồng bộ và chắc chắn, đổi lại một lần tính style ép buộc, rẻ nếu không có thay đổi DOM nào khác đang chờ.

## Edge case và cạm bẫy

- **`prefers-reduced-motion`**: animation sinh lúc chạy không chịu ảnh hưởng của media query trong file CSS. Kiểm `matchMedia('(prefers-reduced-motion: reduce)')` trước khi `start()`, hoặc chèn luật class trong một khối `@media (prefers-reduced-motion: no-preference)`.
- **Shadow DOM**: sheet gắn vào `document.head` không áp vào bên trong shadow root. Dùng `adoptedStyleSheets` cho từng root.
- **CSP `style-src`** không có `'unsafe-inline'`: thẻ `<style>` tạo bằng JavaScript bị chặn, nhưng `insertRule` vào một sheet đã có (hoặc `new CSSStyleSheet()` + `adoptedStyleSheets`) thì được phép. Đây là một lý do nữa để dùng CSSOM thay vì `textContent`.
- **`insertRule` ném lỗi** với cú pháp sai (ví dụ giá trị chứa `}` từ dữ liệu người dùng). Không bao giờ nối chuỗi giá trị chưa kiểm vào luật CSS.
- **Đọc `offsetWidth` trong vòng lặp** cho nhiều phần tử, xen kẽ với ghi class: mỗi lần đọc là một lần tính style. Gom: bỏ class tất cả, đọc một lần, thêm class tất cả.
- **`animation-fill-mode: forwards`** giữ trạng thái cuối, nhưng khi bỏ class để chạy lại, phần tử nhảy về trạng thái ban đầu trong một frame. Thường không thấy, nhưng với phần tử lớn có thể nháy.
- **Tên animation trùng với tên trong CSS của bạn**: tiền tố `KeyframeAnimation-` và `uniqueID()` tránh được; nếu tự viết, luôn đặt tiền tố.

## Dùng trong dự án

```ts
import { KeyframeAnimation } from './runtimeKeyframes';

// "bay" từ vị trí nút bấm tới giỏ hàng, điểm đầu điểm cuối chỉ biết lúc chạy
function flyToCart(dot: HTMLElement, from: DOMRect, to: DOMRect) {
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  new KeyframeAnimation(dot, { mode: 'fixed' })
    .defineKeyframes({
      0: { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      100: { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(0.3)`, opacity: 0.4 },
    })
    .setDuration(0.6)
    .setTimingFunction('cubic-bezier(.5,-0.3,.7,1)')
    .setFillMode('forwards')
    .setFinishedCallback((el) => el.remove())
    .start();
}
```

Làm tròn tọa độ trước khi đưa vào keyframes: `translate(120.3359px)` và `translate(120.3361px)` là hai khoá ghi nhớ khác nhau, ghi nhớ mất tác dụng. Với điểm đầu điểm cuối luôn khác nhau như thế này, `el.animate()` hợp hơn; `KeyframeAnimation` toả sáng khi cùng một animation được dùng lại nhiều lần.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { KeyframeAnimation } from './runtimeKeyframes';

function fakeSheet() {
  const rules: string[] = [];
  return { rules, insertRule: (r: string, i: number) => (rules.splice(i, 0, r), i), get cssRules() { return { length: rules.length }; } };
}
function fakeEl() {
  const listeners: Array<(e: any) => void> = [];
  return {
    classList: { add() {}, remove() {} },
    offsetWidth: 0,
    addEventListener: (_: string, f: any) => listeners.push(f),
    removeEventListener() {},
    fire: (animationName: string, target: unknown) => listeners.forEach((f) => f({ animationName, target })),
  } as any;
}
const POP = { 0: { opacity: 0, transform: 'scale(0)' }, 100: { opacity: 1, transform: 'scale(1)' } };

describe('KeyframeAnimation', () => {
  it('thân giống nhau thì dùng chung tên, kể cả khác thứ tự thuộc tính', () => {
    const sheet = fakeSheet();
    const a = new KeyframeAnimation(fakeEl(), {}, sheet).defineKeyframes(POP).setDuration(1).start();
    const b = new KeyframeAnimation(fakeEl(), {}, sheet)
      .defineKeyframes({ 0: { transform: 'scale(0)', opacity: 0 }, 100: { transform: 'scale(1)', opacity: 1 } })
      .setDuration(1)
      .start();
    expect(b.animationName).toBe(a.animationName);
    expect(sheet.rules).toHaveLength(2);
  });

  it('bản gốc: hai duration chèn hai luật cùng selector', () => {
    const sheet = fakeSheet();
    new KeyframeAnimation(fakeEl(), {}, sheet).defineKeyframes(POP).setDuration(1).start();
    new KeyframeAnimation(fakeEl(), {}, sheet).defineKeyframes(POP).setDuration(3).start();
    const selectors = sheet.rules.filter((r) => r.startsWith('.')).map((r) => r.slice(0, r.indexOf(' ')));
    expect(new Set(selectors).size).toBe(1);
  });

  it('bản sửa: animationend của con không tính', () => {
    const el = fakeEl();
    const done = vi.fn();
    const anim = new KeyframeAnimation(el, { mode: 'fixed' }, fakeSheet()).defineKeyframes(POP).setDuration(2).setFinishedCallback(done).start();
    el.fire('child-blink', {});
    expect(done).not.toHaveBeenCalled();
    el.fire(anim.animationName, el);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Web Animations API**: `el.animate(keyframes, options)`, `Animation.finished`, `getAnimations()`; mặc định cho animation tạo từ JavaScript.
- **Constructable Stylesheets**: `new CSSStyleSheet()`, `sheet.replaceSync()`, `document.adoptedStyleSheets`; một sheet dùng chung được cho cả document lẫn shadow root, hợp CSP.
- **CSS-in-JS runtime** (emotion `keyframes`, styled-components `keyframes`): cùng ý tưởng, tên sinh từ mã băm của nội dung, nên ghi nhớ là tự nhiên; class cũng băm theo nội dung, nên không gặp cạm bẫy selector.
- **CSS-in-JS lúc build** (vanilla-extract, StyleX của Meta, Linaria): `keyframes` sinh thành file CSS khi build; StyleX là cách Facebook hiện nay viết style, thay cho phần lớn các module kiểu này.
- **`@property` và biến CSS**: nhiều animation "động" chỉ cần một biến (`--dx`) trong keyframes viết sẵn, `transform: translateX(var(--dx))`, đặt biến bằng inline style. Không cần sinh luật nào.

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
- **#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow** (bài này)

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




