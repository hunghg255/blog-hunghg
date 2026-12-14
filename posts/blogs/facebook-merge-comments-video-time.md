---
title: 'Học từ Facebook #278: Trộn hai trang bình luận theo giây của video bằng hai con trỏ, và vì sao bình luận thiếu giây lúc mất lúc còn'
description: 'Bình luận của video có thể xếp theo giây trong video mà người viết đang xem. Khi người xem tua, Facebook tải thêm một trang bình luận ở vị trí mới và trộn nó với trang cũ: hai con trỏ, bỏ trùng theo id. Bài này đọc hàm trộn đó, chỗ bình luận không có mốc giây bị bỏ ở giữa nhưng được giữ ở đuôi, và viết lại có test.'
date: '2026-12-23T17:00'
series: facebook
seriesOrder: 278
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-merge-comments-video-time.png
tags: ['facebook', 'algorithm', 'merge', 'video', 'relay']
---

Bình luận dưới một video thường xếp theo thời gian đăng. Facebook còn lưu thêm một mốc khác cho mỗi bình luận: `timestamp_in_video`, tức người viết đang xem tới giây thứ mấy khi gõ. Với mốc này, danh sách bình luận có thể chạy theo video: tới giây 41 thì hiện các bình luận viết ở giây 41.

Danh sách đó không tải một lần. Mở video thì có một trang bình luận quanh đầu video. Tua tới giây 40 thì tải thêm một trang quanh giây 40. Hai trang có thể chồng nhau, và client phải trộn chúng thành một danh sách vẫn đúng thứ tự giây, không lặp bình luận. Hàm `mergeCommentEdgesSortedByTimestampInVideo` làm đúng việc đó. Nó là phép trộn của merge sort, cộng thêm bước bỏ trùng.

> [!TIP]
> **Tóm tắt**
> - Hai đầu vào là hai danh sách cạnh (edge) Relay đã sắp tăng dần theo `timestamp_in_video`.
> - Hai con trỏ: mỗi bước lấy phần tử có giây nhỏ hơn; bằng nhau thì lấy cả hai, bên trái trước.
> - Một `Set` id bỏ bình luận đã có. Cạnh không có id bị bỏ và ghi một "expectation violation".
> - Chỗ dễ vấp: bình luận không có mốc giây bị bỏ khi cả hai danh sách còn phần tử, nhưng được giữ khi nằm ở phần đuôi. Cùng một bình luận, có mặt hay không tuỳ vị trí.
> - Thuật toán chỉ đúng khi cả hai đầu vào đã sắp; hàm không kiểm điều đó.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/merge-comments-video-time" title="Demo trộn bình luận theo giây video" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/merge-comments-video-time" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/mergeByTimestamp.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/mergeByTimestamp.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có hai trang bình luận: trang mở đầu (giây 3, 12, 41, 45 và một bình luận thiếu giây ở giữa) và trang tải khi tua tới giây 40 (giây 41, 41, 45, 52 và một bình luận thiếu giây ở cuối). Ô "Bỏ vì trùng" đếm hai bình luận có ở cả hai trang. Mặc định bình luận thiếu giây được đưa xuống cuối; nút "Thiếu giây thì bỏ" bỏ cả hai. Bấm "Bật lỗi gốc": bình luận của Hà (thiếu giây, nằm giữa trang 1) biến mất, còn bình luận của Phúc (thiếu giây, nằm cuối trang 2) vẫn ở lại. "Làm lộn thứ tự trang 2" đưa bình luận giây 52 lên đầu trang 2; ô "Chỗ lộn thứ tự" báo 3, và kết quả trộn sai thứ tự theo.

## Facebook làm thế nào?

Hàm nhận hai mảng cạnh, mỗi cạnh trỏ tới một bản ghi `node` trong store của Relay. Rút gọn, đặt lại tên:

```js
// mergeCommentEdgesSortedByTimestampInVideo (rút gọn, tên đặt lại)
const timeOf = (edge) => {
  const t = edge?.getLinkedRecord('node')?.getValue('timestamp_in_video');
  return typeof t !== 'number' ? null : t;
};

function mergeEdges(a, b) {
  let i = 0, j = 0;
  const seen = new Set(), out = [];
  const add = (edge) => {
    const id = edge?.getLinkedRecord('node')?.getValue('id');
    if (id == null) { expectationViolation('Node should have id'); return; }
    if (seen.has(id)) return;
    seen.add(id);
    out.push(edge);
  };
  while (i < a.length && j < b.length) {
    const ta = timeOf(a[i]), tb = timeOf(b[j]);
    if (ta == null) { i++; continue; }        // bỏ qua, không thêm
    if (tb == null) { j++; continue; }
    if (ta < tb) { add(a[i++]); continue; }
    if (ta > tb) { add(b[j++]); continue; }
    add(a[i++]); add(b[j++]);                  // bằng nhau: cả hai, trái trước
  }
  for (; i < a.length; i++) add(a[i]);         // đuôi: thêm hết, không xem giây
  for (; j < b.length; j++) add(b[j]);
  return out;
}
```

Theo tên hàm và các trường nó đọc, tôi đoán nó chạy trong một updater của Relay khi một trang bình luận mới về và phải gắn vào connection đang có. Phần gọi hàm không nằm trong module này, nên tôi không khẳng định được chỗ dùng chính xác.

## Bên trong: phép trộn của merge sort, cộng một tập id

Phép trộn hai danh sách đã sắp là bước cuối của merge sort. Mỗi danh sách có một con trỏ ở đầu. So hai phần tử dưới con trỏ, lấy phần tử nhỏ hơn đưa vào kết quả, tiến con trỏ đó. Khi một danh sách hết, phần còn lại của danh sách kia đã sắp sẵn và đều lớn hơn mọi thứ đã lấy, nên chép thẳng vào cuối. Mỗi phần tử được nhìn một lần: O(n + m), không cần sắp lại cả danh sách.

Hai trang bình luận chồng nhau sinh ra phần tử trùng. Bình luận của Tú ở giây 41 có trong cả trang mở đầu lẫn trang tua tới giây 40. Hàm giữ một `Set` các id đã thêm và bỏ qua lần gặp thứ hai. Vì phép trộn đi theo thứ tự giây, hai bản của cùng bình luận gặp nhau ở cùng một bước (giây bằng nhau), nên bản bên trái luôn được giữ.

Khi giây bằng nhau, hàm thêm cả hai: phần tử bên trái trước rồi phần tử bên phải. Đó là trộn ổn định (stable): hai bình luận cùng giây giữ thứ tự "trang cũ trước, trang mới sau".

Chỗ có vấn đề là hai dòng `continue` cho phần tử không có giây. Trong vòng lặp chính, phần tử đó chỉ bị bước qua, không đi vào `add`. Ở hai vòng lặp đuôi, `add` được gọi cho mọi phần tử, không xem giây. Cùng là "bình luận thiếu giây", nó mất nếu nằm giữa và còn nếu nằm sau khi danh sách kia đã hết.

## Viết lại

::: spoiler `src/lib/mergeByTimestamp.ts`: trộn hai danh sách đã sắp theo mốc thời gian, bỏ trùng theo id
```ts /**
 * Trộn hai danh sách đã sắp theo một mốc thời gian (ví dụ: giây trong video mà bình luận được viết) thành một
 * danh sách, bỏ phần tử trùng id. Dùng khi hai trang bình luận được tải ở hai vị trí khác nhau của video và
 * vùng chồng lên nhau.
 *
 * - `mergeByTime(a, b, o)`: hai con trỏ, mỗi bước lấy phần tử có mốc nhỏ hơn. Bằng nhau thì lấy của `a` trước.
 *   Trùng id thì giữ lần gặp đầu. Thiếu id thì bỏ qua và đếm.
 * - Phần tử không có mốc thời gian: bản sửa giữ lại và đưa xuống cuối (`noTime: 'end'`) hoặc bỏ hẳn
 *   (`noTime: 'drop'`), nhưng làm giống nhau ở mọi vị trí. Bản gốc (`legacy: true`) bỏ chúng khi cả hai danh sách
 *   còn phần tử, rồi lại giữ khi chúng nằm ở đuôi.
 * - `outOfOrder` đếm số chỗ đầu vào không tăng dần, vì thuật toán chỉ đúng khi hai đầu vào đã sắp.
 *
 * Ý tưởng từ mergeCommentEdgesSortedByTimestampInVideo của Facebook. Đây là bản viết lại.
 */

export interface MergeOptions<T> {
  getTime: (item: T) => number | null | undefined;
  getId: (item: T) => string | null | undefined;
  /** Phần tử không có mốc: 'end' giữ và đưa xuống cuối, 'drop' bỏ. Mặc định 'end'. */
  noTime?: 'end' | 'drop';
  legacy?: boolean;
}

export interface MergeResult<T> {
  items: T[];
  /** Phần tử không có mốc đã bị bỏ. */
  droppedNoTime: T[];
  /** Số phần tử bị bỏ vì trùng id. */
  duplicates: number;
  /** Số phần tử bị bỏ vì thiếu id. */
  missingId: number;
  /** Số chỗ trong đầu vào mà mốc nhỏ hơn mốc trước nó. */
  outOfOrder: number;
}

function timeOf<T>(item: T, getTime: MergeOptions<T>['getTime']): number | null {
  const t = getTime(item);
  return typeof t === 'number' && Number.isFinite(t) ? t : null;
}

export function countOutOfOrder<T>(list: readonly T[], getTime: MergeOptions<T>['getTime']): number {
  let last = -Infinity;
  let n = 0;
  for (const item of list) {
    const t = timeOf(item, getTime);
    if (t == null) continue;
    if (t < last) n++;
    else last = t;
  }
  return n;
}

export function mergeByTime<T>(a: readonly T[], b: readonly T[], o: MergeOptions<T>): MergeResult<T> {
  const seen = new Set<string>();
  const items: T[] = [];
  const tail: T[] = [];
  const droppedNoTime: T[] = [];
  let duplicates = 0;
  let missingId = 0;

  const add = (item: T, into: T[] = items) => {
    const id = o.getId(item);
    if (id == null) {
      missingId++;
      return;
    }
    if (seen.has(id)) {
      duplicates++;
      return;
    }
    seen.add(id);
    into.push(item);
  };
  const noTime = (item: T) => {
    if (o.noTime === 'drop') droppedNoTime.push(item);
    else add(item, tail);
  };

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ta = timeOf(a[i], o.getTime);
    const tb = timeOf(b[j], o.getTime);
    if (ta == null) {
      if (o.legacy) droppedNoTime.push(a[i]);
      else noTime(a[i]);
      i++;
      continue;
    }
    if (tb == null) {
      if (o.legacy) droppedNoTime.push(b[j]);
      else noTime(b[j]);
      j++;
      continue;
    }
    if (ta < tb) add(a[i++]);
    else if (ta > tb) add(b[j++]);
    else {
      add(a[i++]);
      add(b[j++]);
    }
  }
  // Phần đuôi: bản gốc thêm thẳng, kể cả phần tử không có mốc.
  for (; i < a.length; i++) {
    if (o.legacy || timeOf(a[i], o.getTime) != null) add(a[i]);
    else noTime(a[i]);
  }
  for (; j < b.length; j++) {
    if (o.legacy || timeOf(b[j], o.getTime) != null) add(b[j]);
    else noTime(b[j]);
  }

  return {
    items: items.concat(tail),
    droppedNoTime,
    duplicates,
    missingId,
    outOfOrder: countOutOfOrder(a, o.getTime) + countOutOfOrder(b, o.getTime),
  };
}
```
:::

## Đi qua code

- `getTime` và `getId` là hai hàm lấy mốc và id, nên lib không biết gì về Relay. `timeOf` chỉ nhận số hữu hạn, nên `NaN` và `Infinity` cũng tính là thiếu mốc.
- `add` giữ đúng hành vi gốc: thiếu id thì bỏ và đếm `missingId`, trùng id thì bỏ và đếm `duplicates`.
- Phần tử không có mốc đi qua `noTime`. Mặc định (`'end'`) chúng vào mảng `tail`, cũng qua bước bỏ trùng, rồi được nối vào cuối kết quả. Với `'drop'` chúng vào `droppedNoTime`. Dù chọn cách nào, phần tử ở giữa và phần tử ở đuôi được đối xử như nhau.
- `legacy: true` tái hiện bản gốc: trong vòng lặp chính phần tử thiếu mốc vào `droppedNoTime`, ở phần đuôi thì đi thẳng vào `add`.
- `countOutOfOrder` đếm số chỗ mà mốc nhỏ hơn mốc lớn nhất đã gặp trước nó. Hàm trộn không sửa được đầu vào lộn thứ tự, nhưng ít ra cho biết.

## Tại sao không làm cách khác?

- **Nối hai mảng rồi `sort`.** Đơn giản và đúng, O((n+m) log(n+m)). Với hai trang 25 bình luận thì không ai thấy khác biệt. Phép trộn có lợi khi danh sách lớn dần (người xem tua nhiều lần, mỗi lần thêm một trang vào connection đã có hàng trăm cạnh), và nó không cần một hàm so sánh cho `sort` xử lý `null`.
- **Map theo id rồi sắp.** Bỏ trùng tự nhiên, nhưng mất thứ tự ổn định nếu không cẩn thận, và vẫn phải sắp lại.
- **Để server trả sẵn danh sách đã trộn.** Server không biết client đang giữ những trang nào; đó là trạng thái riêng của từng phiên xem.

## Edge case và cạm bẫy

- **Đầu vào chưa sắp.** Phép trộn giả định cả hai đã tăng dần. Một phần tử sai chỗ kéo theo cả đoạn sai thứ tự. Kiểm khi phát triển (`outOfOrder > 0` thì ghi log) rẻ hơn nhiều so với đi tìm vì sao bình luận nhảy lung tung.
- **Bản nào được giữ khi trùng.** Bản bên trái thắng. Nếu trang mới có dữ liệu mới hơn (số lượt thích, nội dung đã sửa), muốn giữ bản mới thì truyền trang mới vào `a`, hoặc thay `add` bằng "ghi đè".
- **Hai bản cùng id nhưng khác giây.** Ví dụ bình luận được sửa và server đổi mốc. Khi đó hai bản không gặp nhau cùng bước; bản nào đến trước theo giây thì được giữ, bản kia bị coi là trùng. Kết quả vẫn không lặp, nhưng vị trí có thể là vị trí cũ.
- **Thiếu mốc giây.** Quyết định giữ hay bỏ là của sản phẩm, nhưng phải nhất quán. Bản gốc phụ thuộc vào việc danh sách kia hết trước hay sau.
- **Thiếu id.** Bỏ là đúng, vì không có id thì không bỏ trùng được. Đếm lại để biết server có trả dữ liệu hỏng không.

## Dùng trong dự án

Bất cứ khi nào có nhiều trang dữ liệu đã sắp theo cùng một khoá và có thể chồng nhau: nhật ký tải theo hai hướng (cũ hơn và mới hơn), tin nhắn tải quanh một tin được nhảy tới, sự kiện trên timeline của bản ghi màn hình.

```ts
import { mergeByTime } from './lib/mergeByTimestamp';

const { items, duplicates, outOfOrder } = mergeByTime(current, incomingPage, {
  getTime: (c) => c.timestampInVideo,
  getId: (c) => c.id,
  noTime: 'end',
});
if (import.meta.env.DEV && outOfOrder > 0) console.warn('Trang bình luận chưa sắp theo giây', outOfOrder);
setComments(items);
```

Nếu trang mới nên thắng khi trùng, đổi chỗ hai đối số: `mergeByTime(incomingPage, current, …)`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { countOutOfOrder, mergeByTime } from './mergeByTimestamp';

type C = { id: string | null; t: number | null };
const opts = { getTime: (c: C) => c.t, getId: (c: C) => c.id };
const ids = (xs: C[]) => xs.map((x) => x.id).join(',');

describe('mergeByTime', () => {
  it('trộn theo mốc tăng dần, bằng nhau thì bên trái trước', () => {
    const a = [{ id: 'a1', t: 1 }, { id: 'a2', t: 5 }];
    const b = [{ id: 'b1', t: 1 }, { id: 'b2', t: 3 }];
    expect(ids(mergeByTime(a, b, opts).items)).toBe('a1,b1,b2,a2');
  });

  it('bỏ trùng id và đếm', () => {
    const r = mergeByTime([{ id: 'x', t: 2 }, { id: 'y', t: 4 }], [{ id: 'y', t: 4 }, { id: 'z', t: 6 }], opts);
    expect(ids(r.items)).toBe('x,y,z');
    expect(r.duplicates).toBe(1);
  });

  it('bỏ phần tử thiếu id', () => {
    const r = mergeByTime([{ id: null, t: 1 }], [{ id: 'k', t: 2 }], opts);
    expect(ids(r.items)).toBe('k');
    expect(r.missingId).toBe(1);
  });

  it('bản gốc: thiếu mốc ở giữa thì mất, ở đuôi thì còn', () => {
    const mid = mergeByTime([{ id: 'a', t: 1 }, { id: 'n', t: null }, { id: 'c', t: 9 }], [{ id: 'b', t: 5 }], { ...opts, legacy: true });
    expect(ids(mid.items)).toBe('a,b,c');
    expect(mid.droppedNoTime).toHaveLength(1);
    const tail = mergeByTime([{ id: 'a', t: 1 }, { id: 'n', t: null }], [{ id: 'b', t: 0 }], { ...opts, legacy: true });
    expect(ids(tail.items)).toBe('b,a,n');
  });

  it('bản sửa: thiếu mốc luôn xuống cuối, hoặc luôn bị bỏ', () => {
    const a = [{ id: 'a', t: 1 }, { id: 'n', t: null }, { id: 'c', t: 9 }];
    const b = [{ id: 'b', t: 5 }, { id: 'm', t: null }];
    expect(ids(mergeByTime(a, b, opts).items)).toBe('a,b,c,n,m');
    const dropped = mergeByTime(a, b, { ...opts, noTime: 'drop' });
    expect(ids(dropped.items)).toBe('a,b,c');
    expect(dropped.droppedNoTime).toHaveLength(2);
  });

  it('đếm chỗ lộn thứ tự trong đầu vào', () => {
    expect(countOutOfOrder([{ id: '1', t: 9 }, { id: '2', t: 3 }, { id: '3', t: 4 }, { id: '4', t: 10 }], (c) => c.t)).toBe(2);
    expect(mergeByTime([{ id: 'a', t: 1 }], [{ id: 'b', t: 8 }, { id: 'c', t: 2 }], opts).outOfOrder).toBe(1);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Lodash** không có hàm trộn danh sách đã sắp; `_.sortedUniqBy` chỉ bỏ trùng liền kề trong một mảng đã sắp. Cách thường gặp là `_.uniqBy(_.sortBy([...a, ...b], 't'), 'id')`, đúng nhưng sắp lại toàn bộ.
- **Apollo Client** gắn trang mới qua hàm `merge` trong `typePolicies`; Relay dùng `ConnectionHandler` và updater. Cả hai để việc "trộn theo khoá khác thời gian đăng" cho người viết, đúng như Facebook làm ở đây.
- **Python** có `heapq.merge` cho k danh sách đã sắp; JavaScript chưa có hàm chuẩn tương tự.
- Trong series: [#259 tìm nhị phân để cắt chữ](/blogs/facebook-binary-search-ellipsis), [#218 một request, nhiều phản hồi](/blogs/facebook-multi-response-transport), [#264 merge sâu với chiến lược](/blogs/facebook-merge-deep-strategies).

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

- **#278 Trộn bình luận theo giây video** (bài này)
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




