---
title: 'Học từ Facebook #227: OnVisible, gọi hàm khi cuộn tới một phần tử trước thời IntersectionObserver, và hai lỗi nhỏ quanh reset'
description: 'Trước khi có IntersectionObserver, Facebook dùng OnVisible: một danh sách chung, một bộ lắng nghe scroll chung, mỗi lượt kiểm tra đọc vị trí mọi phần tử rồi mới quyết định. Bài này đọc điều kiện "đã thấy" (chế độ thường tính cả phần tử đã cuộn qua phía trên), strict, inverse, khung cuộn riêng, cờ "thấy ngay lần đo đầu" không bao giờ bật lại sau reset, bộ lắng nghe không được gắn lại, và cách AutoPager tránh được lỗi thứ hai.'
date: '2026-12-15T13:30'
series: facebook
seriesOrder: 227
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-on-visible-scroll-check.png
tags: ['facebook', 'scroll', 'infinite-scroll', 'performance', 'javascript']
---

Cuộn vô hạn cần một câu hỏi duy nhất: "đã tới gần cuối danh sách chưa". Ngày nay câu trả lời là `IntersectionObserver` với `rootMargin`. Trước đó, mỗi thư viện tự nghe sự kiện `scroll`, đo vị trí phần tử và so với vùng nhìn. Làm ẩu thì mỗi phần tử một bộ lắng nghe, mỗi lần đo xen kẽ với ghi DOM, và trang giật khi cuộn.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) còn module `OnVisible` làm đúng việc này. `AutoPager.react` dùng nó để tải trang tiếp theo, `ExploreFeedEndOfFeedTracking` dùng nó (ở chế độ strict) để biết khối "hết bảng tin" đã thực sự hiện trọn. Bài [#152](/blogs/facebook-intersection-observer-fallback) đọc bản dự phòng của `IntersectionObserver`; `OnVisible` là thế hệ trước đó, đơn giản hơn nhiều và có vài lựa chọn đáng bàn.

> [!TIP]
> **Tóm tắt**
> - Một mảng chung cho mọi phần tử đang chờ và một bộ lắng nghe `scroll`, `resize` và sự kiện `dom-scroll` chung, gắn khi phần tử đầu tiên được tạo, gỡ khi một lượt kiểm tra thấy mảng rỗng.
> - Mỗi lượt kiểm tra đi qua `queryThenMutateDOM`: pha đọc đo vị trí *mọi* phần tử, pha sau mới quyết định và gọi hàm. Duyệt từ cuối mảng để xoá tại chỗ.
> - Chế độ thường chỉ hỏi "mép trên phần tử đã lên quá mép dưới vùng nhìn cộng 300px chưa", nên phần tử đã cuộn qua phía trên cũng tính. `strict` đòi phần tử nằm trọn trong vùng nhìn đã nới. `inverse` gọi khi *không* thấy.
> - Hàm được gọi với cờ "thấy ngay ở lần đo đầu". Cờ nhận ra lần đo đầu bằng `isNaN(chiều cao cũ)`; `reset` gán `null` và `isNaN(null)` là `false`, nên sau reset cờ không bao giờ bật.
> - `reset` không gắn lại bộ lắng nghe đã bị gỡ: nếu mọi phần tử đã gọi xong, phần tử vừa reset chỉ được kiểm tra một lần rồi nằm im. `AutoPager` tự nghe scroll và gọi `reset` mỗi 100ms, nên không dính.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/on-visible" title="Demo on visible" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/on-visible" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/onVisible.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/onVisible.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một khung cuộn đóng vai trang, với bốn mục được theo dõi (thường, strict, inverse, và mục đầu thấy ngay khi mở) và một mốc ở cuối danh sách. Bấm "Nhảy xuống cuối": mục 14 (thường) đổi màu dù đã bị cuộn qua, mục 16 (strict) thì không. Mốc cuối "tải" 0,8 giây rồi thêm 10 mục. Bấm "Chỉ giữ mốc cuối", rồi cuộn liên tục trong lúc nó đang tải: log ghi "gỡ bộ lắng nghe cuộn", và sau khi tải xong thì trang thôi tải thêm. Bật "Reset mốc mỗi lần cuộn" (cách của AutoPager) hoặc "Sửa" để thấy trang tải tiếp. Bấm "Chờ lại mục 1" để thấy cờ lần đo đầu sau reset.

## Facebook làm thế nào?

```js
// OnVisible (rút gọn)
const watches = [];           // mọi phần tử đang chờ
let measuredCount = 0, firstTime = [], scrollY, vpHeight, topInset, subs = null;

function measure() {                       // pha đọc
  if (!watches.length) { releaseAll(); return; }
  firstTime.length = 0;
  scrollY = Vector.getScrollPosition().y;
  vpHeight = Vector.getViewportDimensions().y;
  topInset = ViewportBounds.getTop();      // phần bị thanh cố định che
  for (let i = 0; i < watches.length; i++) {
    const w = watches[i];
    if (isNaN(w.elementHeight)) firstTime.push(i);
    w.elementHeight = Vector.getElementDimensions(w.element).y;
    w.elementPos = Vector.getElementPosition(w.element);
    w.hidden = Parent.byClass(w.element, 'hidden_elem');
    if (w.scrollArea) { /* đo cả khung cuộn riêng */ }
  }
  measuredCount = watches.length;
}

function decide() {                        // pha quyết định
  for (let i = Math.min(watches.length, measuredCount) - 1; i >= 0; --i) {
    const w = watches[i];
    if (!w.elementPos || w.removed) { watches.splice(i, 1); continue; }
    if (w.hidden) continue;
    const bottom = scrollY + vpHeight + w.buffer, top = w.elementPos.y;
    let visible = false;
    if (bottom > top) {
      const vpTop = scrollY + topInset - w.buffer;
      visible = !w.strict || (vpTop < top && bottom > top + w.elementHeight);
      if (visible && w.scrollArea) { /* thêm điều kiện nằm trong khung cuộn */ }
    }
    if (w.inverse ? !visible : visible) { w.remove(); w.handler(firstTime.indexOf(i) !== -1); }
  }
}

function check() { queryThenMutateDOM(measure, decide, 'OnVisible/positionCheck'); }

function ensureListening() {
  check();
  if (watches.length) return;               // đã có phần tử thì coi như đã nghe
  subs ??= new SubscriptionsHandler().add(listen(window, 'scroll', check), listen(window, 'resize', check), Arbiter.subscribe('dom-scroll', check));
}

class OnVisible {
  constructor(element, handler, strict, buffer = 300, inverse = false, scrollArea = null) {
    /* gán thuộc tính */
    ensureListening();
    watches.push(this);
  }
  remove() { this.removed = true; }
  reset() {
    this.elementHeight = null;
    this.removed = false;
    if (watches.indexOf(this) === -1) watches.push(this);
    ensureListening();
  }
}
```

```js
// AutoPager.react (rút gọn)
componentDidMount() {
  this.subscriptions.add(listen(scrollTarget, 'scroll', throttle(this.onScroll, 100)));
}
onScroll = () => this.getViewportListener().reset();   // tạo OnVisible lần đầu, sau đó reset
```

## Bên trong: điều kiện "đã thấy"

Gọi `bottom = scrollY + vpHeight + buffer` là mép dưới vùng nhìn đã nới, `vpTop = scrollY + topInset − buffer` là mép trên đã nới (trừ phần thanh cố định che, xem bài [#176](/blogs/facebook-viewport-bounds-scroll)).

- **Thường:** chỉ cần `bottom > top`. Không có điều kiện ở mép trên. Một phần tử ở toạ độ 200 khi người dùng đã cuộn tới 5000 vẫn "thấy". Với cuộn vô hạn đó là điều muốn: người dùng nhảy thẳng xuống cuối bằng phím End hay thanh cuộn, mốc ở cuối danh sách đã nằm phía trên mà vẫn phải tải thêm.
- **Strict:** phần tử nằm trọn giữa `vpTop` và `bottom`. Cuộn nhanh qua một phần tử có thể không bao giờ có lượt kiểm tra nào thấy nó nằm trọn, và nó chờ mãi. `ExploreFeedEndOfFeedTracking` dùng strict vì nó muốn biết người dùng đã thực sự nhìn thấy khối "hết bảng tin", không chỉ cuộn ngang qua.
- **Inverse:** đảo kết quả. Gọi khi phần tử ra khỏi vùng (dùng để dừng video, ẩn nút nổi). Với chế độ thường, "ra khỏi" chỉ có nghĩa là còn ở phía dưới; một phần tử đã cuộn lên trên không bao giờ "ra khỏi". Kết hợp inverse với strict mới cho "không nằm trọn trong vùng nhìn".
- **Khung cuộn riêng:** thêm điều kiện mép trên phần tử nằm trong khung (cộng trừ buffer). Hàm chỉ xét mép trên, không xét phần tử có bị khung cắt hay không.

Hàm được gọi một lần rồi tự gỡ (`remove`). Muốn chờ tiếp thì `reset`.

## Viết lại

::: spoiler `src/lib/onVisible.ts`: điều kiện thấy, danh sách chung và hai lỗi quanh reset

```ts /**
 * Gọi hàm khi một phần tử cuộn tới gần màn hình, kiểu trước khi có IntersectionObserver.
 *
 * - Một danh sách chung cho mọi phần tử đang chờ, một bộ lắng nghe scroll/resize chung.
 *   Mỗi lần kiểm tra chia hai pha: đọc vị trí của *tất cả* rồi mới quyết định và gọi hàm,
 *   để không xen kẽ đọc layout với ghi DOM.
 * - Mặc định nới vùng nhìn thêm `buffer` = 300px ở cả trên lẫn dưới.
 * - Chế độ thường chỉ hỏi "mép trên phần tử đã lên quá mép dưới vùng nhìn (cộng buffer) chưa":
 *   phần tử đã cuộn qua phía trên cũng tính. Hợp cho cuộn vô hạn: mốc ở cuối danh sách đã tới
 *   hoặc đã qua thì tải thêm.
 * - `strict` đòi phần tử nằm trọn trong vùng nhìn đã nới. `inverse` gọi khi phần tử *không* thấy.
 *   `scrollArea` thêm điều kiện phần tử nằm trong khung cuộn riêng.
 * - Phần tử nằm trong khối bị ẩn thì bỏ qua; gọi xong thì tự gỡ (một lần), `reset` để chờ lại.
 * - Hàm được gọi với một cờ: phần tử đã thấy ngay ở lần đo đầu tiên hay không. Bản gốc nhận ra
 *   "lần đo đầu" bằng `isNaN(chiều cao cũ)`: chưa đo là undefined (NaN), nhưng `reset` gán null,
 *   và isNaN(null) là false, nên sau reset cờ này không bao giờ bật.
 * - Bộ lắng nghe chung được gắn khi danh sách rỗng và tạo phần tử mới, gỡ khi một lượt kiểm tra
 *   thấy danh sách rỗng. Bản gốc không gắn lại khi `reset`: nếu mọi phần tử đã gọi xong và bộ
 *   lắng nghe đã bị gỡ, phần tử reset chỉ được kiểm tra đúng một lần ngay lúc đó rồi nằm im.
 *   Ở đây `onFirst`/`onEmpty` đóng vai gắn/gỡ; `faithful: false` sửa cả hai lỗi.
 *
 * Ý tưởng từ OnVisible của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface Viewport {
  scrollY: number;
  height: number;
  /** phần bị che ở trên (thanh cố định), cộng vào mép trên vùng nhìn */
  topInset: number;
}

export interface Box {
  top: number;
  height: number;
  hidden?: boolean;
}

export interface WatchOptions {
  buffer?: number;
  strict?: boolean;
  inverse?: boolean;
  /** khung cuộn riêng chứa phần tử (toạ độ trang) */
  scrollArea?: () => { top: number; height: number };
}

export function isVisible(box: Box, vp: Viewport, o: WatchOptions & { area?: { top: number; height: number } } = {}): boolean {
  const buffer = o.buffer ?? 300;
  const bottomEdge = vp.scrollY + vp.height + buffer;
  if (!(bottomEdge > box.top)) return false;
  const topEdge = vp.scrollY + vp.topInset - buffer;
  let vis = !o.strict || (topEdge < box.top && bottomEdge > box.top + box.height);
  if (vis && o.area) {
    const areaBottom = o.area.top + o.area.height + buffer;
    vis = box.top >= o.area.top - buffer && box.top < areaBottom;
  }
  return vis;
}

export interface Watch {
  readonly id: number;
  readonly options: WatchOptions;
  removed: boolean;
  /** undefined: chưa đo lần nào; null: vừa reset */
  height: number | null | undefined;
  box: Box | null;
  remove(): void;
  reset(): void;
}

type Measure = (id: number) => Box | null;

export class OnVisibleRegistry {
  private watches: (Watch & { handler: (firstCheck: boolean) => void })[] = [];
  private nextId = 1;
  private measure: Measure;
  private viewport: () => Viewport;
  private onEmpty: () => void;
  private onFirst: () => void;
  private faithful: boolean;
  private attached = false;

  /** `faithful: false` sửa lỗi cờ lần đo đầu sau reset. `onFirst`/`onEmpty` để gắn và gỡ bộ lắng nghe chung. */
  constructor(o: { measure: Measure; viewport: () => Viewport; onFirst?: () => void; onEmpty?: () => void; faithful?: boolean }) {
    this.measure = o.measure;
    this.viewport = o.viewport;
    this.onFirst = o.onFirst ?? (() => {});
    this.onEmpty = o.onEmpty ?? (() => {});
    this.faithful = o.faithful ?? true;
  }

  get size(): number {
    return this.watches.length;
  }

  /** Bộ lắng nghe chung có đang gắn không (người dùng nên chỉ gọi check() khi true). */
  get listening(): boolean {
    return this.attached;
  }

  private attach() {
    this.attached = true;
    this.onFirst();
  }

  watch(handler: (firstCheck: boolean) => void, options: WatchOptions = {}): Watch {
    const reg = this;
    const w = {
      id: this.nextId++,
      options,
      handler,
      removed: false,
      height: undefined as number | null | undefined,
      box: null as Box | null,
      remove() {
        w.removed = true;
      },
      reset() {
        w.height = reg.faithful ? null : undefined;
        w.removed = false;
        if (!reg.watches.includes(w)) reg.watches.push(w);
        // bản gốc chỉ kiểm tra một lần ở đây, không gắn lại bộ lắng nghe
        if (!reg.faithful && !reg.attached) reg.attach();
      },
    };
    // bản gốc: chỉ gắn khi danh sách rỗng VÀ chưa gắn
    if (this.faithful ? this.watches.length === 0 && !this.attached : !this.attached) this.attach();
    this.watches.push(w);
    return w;
  }

  /** Một lượt kiểm tra: pha đọc cho tất cả, rồi pha quyết định. Trả về id những phần tử đã gọi. */
  check(): number[] {
    if (this.watches.length === 0) {
      if (this.attached) {
        this.attached = false;
        this.onEmpty();
      }
      return [];
    }
    // pha đọc
    const vp = this.viewport();
    const firstMeasured = new Set<number>();
    const measuredCount = this.watches.length;
    for (const w of this.watches) {
      const prev = w.height;
      // như bản gốc: isNaN(undefined) là true, isNaN(null) là false
      if (isNaN(prev as unknown as number)) firstMeasured.add(w.id);
      w.box = this.measure(w.id);
      w.height = w.box ? w.box.height : NaN;
    }
    // pha quyết định, đi từ cuối để xoá tại chỗ
    const fired: number[] = [];
    for (let i = Math.min(this.watches.length, measuredCount) - 1; i >= 0; i--) {
      const w = this.watches[i];
      if (!w.box || w.removed) {
        this.watches.splice(i, 1);
        continue;
      }
      if (w.box.hidden) continue;
      const area = w.options.scrollArea?.();
      const vis = isVisible(w.box, vp, { ...w.options, area });
      if (w.options.inverse ? !vis : vis) {
        w.remove();
        w.handler(firstMeasured.has(w.id));
        fired.push(w.id);
      }
    }
    return fired;
  }
}
```

:::

## Đi qua code

Bản viết lại không đụng DOM. `OnVisibleRegistry` nhận hai hàm: `measure(id)` trả `{ top, height, hidden }` cho một phần tử, `viewport()` trả `{ scrollY, height, topInset }`. Người dùng tự gọi `check()` khi cuộn (thường trong `requestAnimationFrame`), và nhận `onFirst`/`onEmpty` để gắn và gỡ bộ lắng nghe thật. Tách như vậy để test được không cần trình duyệt.

**`isVisible`** là điều kiện ở trên, viết thành hàm thuần.

**`check`** giữ đúng hai pha. Pha đọc ghi `firstMeasured` cho mọi phần tử có chiều cao cũ là NaN, đo lại, rồi ghi chiều cao (NaN nếu không đo được). Pha quyết định chỉ duyệt tới `measuredCount`: phần tử được thêm *trong lúc* gọi hàm (handler tạo thêm `OnVisible`) phải chờ lượt sau, vì chưa được đo.

**Cờ lần đo đầu.** Phần tử mới có `height = undefined`, `isNaN(undefined)` là `true`. Sau `reset`, bản gốc gán `null`, và `isNaN(null)` là `false` vì `Number(null)` là 0. Với `faithful: false`, `reset` gán lại `undefined`. Hệ quả của bản gốc: handler không phân biệt được "vừa reset đã thấy ngay" với "phải cuộn mới thấy". Trong hai nơi dùng mà tôi đọc, không nơi nào dùng tới cờ này, nên lỗi không gây hậu quả ở đó.

**Bộ lắng nghe.** `ensureListening` gắn khi `watches` rỗng *tại lúc gọi*. Hàm khởi tạo gọi nó *trước* khi `push`, nên phần tử đầu tiên gắn được. `reset` gọi nó *sau* khi `push`, nên luôn thấy mảng không rỗng và không gắn. Bình thường không sao vì bộ lắng nghe vẫn còn. Nhưng chuỗi sau thì có:

1. Phần tử cuối cùng đang chờ được gọi và tự gỡ (`removed = true`).
2. Lượt kiểm tra kế tiếp xoá nó khỏi mảng; mảng rỗng.
3. Lượt kế tiếp nữa thấy mảng rỗng, gỡ bộ lắng nghe.
4. Phần tử được `reset`: vào lại mảng, chạy một lượt kiểm tra ngay, rồi không còn ai gọi `check` khi cuộn.

Với mốc cuộn vô hạn, bước 2 và 3 xảy ra khi người dùng cuộn trong lúc trang tiếp đang tải; bước 4 là lúc tải xong. Nếu mốc mới ở xa phía dưới, lượt kiểm tra ngay lúc reset không thấy nó, và trang dừng tải. Bản viết lại giữ hành vi này ở `faithful: true` (thuộc tính `listening` cho biết bộ lắng nghe có đang gắn) và sửa ở `faithful: false`: `reset` gắn lại nếu cần, `watch` không gắn trùng.

`AutoPager` không dính vì nó tự nghe `scroll` (throttle 100ms) và gọi `reset` mỗi lần, mà `reset` thì luôn chạy một lượt kiểm tra. Tôi đoán đây là lý do nó được viết như vậy, dù không có chú thích nào nói thế. Cái giá: handler có thể được gọi lại mỗi 100ms khi mốc vẫn nằm trong vùng, nên `onVisible` của AutoPager phải tự chặn khi đang tải.

## Tại sao không làm cách khác?

- **Sao không mỗi phần tử một bộ lắng nghe?** Trăm phần tử là trăm hàm chạy mỗi sự kiện cuộn, mỗi hàm tự đo, và các lần đo xen kẽ với lần ghi DOM của hàm trước gây layout đồng bộ nhiều lần. Một danh sách chung đo một lượt rồi mới quyết định (bài [#56](/blogs/facebook-read-then-write-dom)).
- **Sao không throttle trong `OnVisible`?** `queryThenMutateDOM` đã gom các lượt đọc và ghi vào cùng một frame; gọi `check` nhiều lần trong một frame không đo nhiều lần (tôi suy luận từ tên và từ bài #56, chưa đọc lại module đó cho bài này).
- **Sao chế độ thường bỏ qua mép trên?** Cho cuộn vô hạn và tải lười ảnh, "đã tới hoặc đã qua" là câu hỏi đúng. Bỏ một phép so sánh cũng làm phần tử ở phía trên không bị kẹt ở trạng thái chờ khi người dùng nhảy xuống.
- **Sao duyệt từ cuối?** Để `splice` tại chỗ mà không làm lệch chỉ số các phần tử chưa duyệt.

## Edge case và cạm bẫy

- **Phần tử bị ẩn bằng `hidden_elem`.** Được bỏ qua, không bị xoá, nên nó vẫn được đo mỗi lượt. Một trang ẩn nhiều phần tử đang chờ sẽ tốn công đo vô ích.
- **Phần tử đã bị gỡ khỏi DOM.** Bản gốc chỉ xoá khi `elementPos` rỗng. Tuỳ cách đo, phần tử đã tách khỏi DOM có thể cho vị trí (0, 0) thay vì rỗng, và với chế độ thường thì (0, 0) luôn "thấy". Bản viết lại để `measure` trả `null` khi không đo được.
- **Handler gọi `reset` ngay trong chính nó.** Phần tử vào lại mảng, nhưng lượt quyết định hiện tại chỉ duyệt tới `measuredCount` cũ; nếu phần tử ở cuối mảng thì nó đã qua rồi, chờ lượt sau. Không lặp vô hạn.
- **Cuộn bên trong khung riêng.** Phải gọi `check` cả khi khung cuộn, không chỉ khi trang cuộn. Bản gốc gắn thêm bộ lắng nghe vào `.uiScrollableAreaWrap` của khung cho từng phần tử có `scrollArea`.
- **Buffer âm.** Không bị cấm; buffer −100 nghĩa là phần tử phải lên quá mép dưới 100px mới tính. Hữu ích để đếm lượt xem thật.
- **Giữ cờ lần đo đầu.** Nếu bạn dựa vào cờ này (ví dụ để bỏ qua lần "thấy" do trang mở ra đã ở vị trí đó), nhớ rằng sau reset nó luôn `false` ở bản gốc.

## Dùng trong dự án

Ngày nay `IntersectionObserver` là lựa chọn đầu tiên. Bản viết lại vẫn có ích khi cần chế độ "đã tới hoặc đã qua" mà `IntersectionObserver` không có sẵn, hoặc khi cần kiểm tra theo yêu cầu (sau khi đổi bố cục):

```ts
import { OnVisibleRegistry } from './onVisible';

const els = new Map<number, Element>();
let raf = 0;
const onScroll = () => {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => reg.check());
};
const reg = new OnVisibleRegistry({
  measure: (id) => {
    const el = els.get(id);
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top + scrollY, height: r.height, hidden: r.height === 0 };
  },
  viewport: () => ({ scrollY, height: innerHeight, topInset: 56 }),
  onFirst: () => addEventListener('scroll', onScroll, { passive: true }),
  onEmpty: () => removeEventListener('scroll', onScroll),
  faithful: false,
});

export function whenReached(el: Element, fn: () => void, buffer = 300) {
  const w = reg.watch(() => fn(), { buffer });
  els.set(w.id, el);
  requestAnimationFrame(() => reg.check());
  return w;
}
```

Với mốc cuộn vô hạn, gọi `w.reset()` sau khi tải xong rồi `reg.check()` một lần.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { OnVisibleRegistry, isVisible } from './onVisible';

const vp = { scrollY: 0, height: 600, topInset: 0 };

describe('onVisible', () => {
  it('chế độ thường tính cả phần tử đã cuộn qua phía trên', () => {
    expect(isVisible({ top: 850, height: 100 }, vp)).toBe(true); // trong 300px buffer
    expect(isVisible({ top: 950, height: 100 }, vp)).toBe(false);
    expect(isVisible({ top: -2000, height: 100 }, vp)).toBe(true);
    expect(isVisible({ top: -2000, height: 100 }, vp, { strict: true })).toBe(false);
    expect(isVisible({ top: 850, height: 100 }, vp, { strict: true })).toBe(false); // không nằm trọn
  });

  it('cờ lần đo đầu không bật lại sau reset ở bản gốc', () => {
    for (const faithful of [true, false]) {
      const r = new OnVisibleRegistry({ measure: () => ({ top: 100, height: 50 }), viewport: () => vp, faithful });
      const flags: boolean[] = [];
      const w = r.watch((f) => flags.push(f));
      r.check();
      w.reset();
      r.check();
      expect(flags).toEqual(faithful ? [true, false] : [true, true]);
    }
  });

  it('reset không gắn lại bộ lắng nghe đã bị gỡ ở bản gốc', () => {
    for (const faithful of [true, false]) {
      const events: string[] = [];
      const r = new OnVisibleRegistry({
        measure: () => ({ top: 100, height: 50 }),
        viewport: () => vp,
        faithful,
        onFirst: () => events.push('gắn'),
        onEmpty: () => events.push('gỡ'),
      });
      const w = r.watch(() => events.push('gọi'));
      r.check(); // gọi
      r.check(); // xoá khỏi danh sách
      r.check(); // danh sách rỗng: gỡ
      w.reset();
      expect(r.listening).toBe(!faithful);
      expect(events).toEqual(faithful ? ['gắn', 'gọi', 'gỡ'] : ['gắn', 'gọi', 'gỡ', 'gắn']);
    }
  });

  it('inverse gọi khi chưa thấy, phần tử ẩn thì bỏ qua', () => {
    const r = new OnVisibleRegistry({ measure: (id) => (id === 1 ? { top: 5000, height: 10 } : { top: 0, height: 10, hidden: true }), viewport: () => vp });
    const got: string[] = [];
    r.watch(() => got.push('xa'), { inverse: true });
    r.watch(() => got.push('ẩn'));
    expect(r.check()).toEqual([1]);
    expect(got).toEqual(['xa']);
    expect(r.size).toBe(2);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`IntersectionObserver`.** `rootMargin: '300px'` tương đương buffer; `threshold: 1` gần với strict. Nó báo khi *giao nhau*, nên phần tử đã cuộn qua phía trên được báo là ra khỏi, khác chế độ thường ở đây.
- **`content-visibility: auto`.** Trình duyệt tự bỏ qua render phần ngoài màn hình, giảm nhu cầu tải lười thủ công cho nội dung đã có trong DOM.
- **react-intersection-observer, react-waypoint.** react-waypoint (thời trước IntersectionObserver) có `onEnter`/`onLeave` và `bottomOffset`, cùng ý tưởng với buffer và inverse ở đây.
- **`loading="lazy"` cho ảnh và iframe.** Chuẩn HTML cho đúng trường hợp phổ biến nhất của `OnVisible`.
- Trong series: [#1 dùng chung IntersectionObserver](/blogs/facebook-shared-intersection-observer), [#152 IntersectionObserver dự phòng](/blogs/facebook-intersection-observer-fallback), [#176 sổ ghi thanh cố định](/blogs/facebook-viewport-bounds-scroll).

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
- **#227 Kiểm tra phần tử hiện ra khi cuộn** (bài này)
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




