---
title: 'Học từ Facebook #240: Danh sách bình luận là các trang có cờ ẩn/hiện, và nút "Xem thêm" được suy ra từ số đếm'
description: 'UFI2CommentsListState là reducer giữ trạng thái danh sách bình luận dưới mỗi bài viết. Thay vì một mảng id, nó giữ các trang đã tải, mỗi trang có cờ VISIBLE/HIDDEN và hai số đếm "còn bao nhiêu trước, bao nhiêu sau". Bài này đọc cách lật trang ẩn thay vì gọi lại server, trang riêng cho bình luận tới theo thời gian thực, cách cập nhật số đếm khi xoá, và cách dựng danh sách cần vẽ cùng nút "Xem thêm N bình luận".'
date: '2026-12-17T13:40'
series: facebook
seriesOrder: 240
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-comment-list-page-states.png
tags: ['facebook', 'react', 'state', 'pagination', 'reducer']
---

Danh sách bình luận dưới một bài viết trông đơn giản: vài bình luận, một nút "Xem thêm 10 bình luận", và bình luận mới tự hiện khi có người viết. Bên dưới, các thao tác chồng lên nhau: trang tải từ hai phía, bình luận mới tới qua kênh realtime trong lúc một trang đang tải về (và trang đó có thể chứa chính bình luận đó), người dùng thu gọn rồi mở lại, xoá một bình luận làm lệch con số trên nút.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `UFI2CommentsListState` (bundle `183.js`) là reducer dài hơn hai nghìn dòng lo tất cả việc đó, cho cả cấp bình luận lẫn cấp trả lời. Cốt lõi của nó là một cách mô hình hoá: danh sách không phải là một mảng id, mà là các **trang** có cờ ẩn/hiện, cộng một trang riêng cho bình luận mới. Mọi thứ hiện ra màn hình, kể cả nút "Xem thêm", được suy ra từ đó.

> [!TIP]
> **Tóm tắt**
> - Mỗi trang (`COMMENTS_PAGE`) có `commentIDs`, `beforeCount`, `afterCount`, `hasPrevious`, `hasNext` và `state: 'VISIBLE' | 'HIDDEN'`.
> - `REQUEST_COMMENTS_PAGE`: nếu ngay cạnh trang đang hiện có một trang ẩn, chỉ lật nó thành hiện; không có mới đánh dấu đang tải để gọi server.
> - Bình luận realtime vào `NEW_COMMENTS_PAGE`, mỗi id có cờ riêng. Bình luận mình viết luôn hiện; của người khác hiện ngay chỉ khi danh sách đang mở. Khi một trang tải về, id nào đã có trong trang bị gỡ khỏi trang mới để không vẽ hai lần.
> - Bình luận mới được cộng vào `beforeCount` (hoặc `afterCount`) của mọi trang. Xoá một bình luận: trang đứng sau giảm `beforeCount`, trang đứng trước giảm `afterCount`.
> - Nút "Xem thêm" (`PAGER`) suy ra từ số đếm: ghi `min(số còn lại, pageSize)`, biến mất khi hết.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/comment-pages" title="Demo trang bình luận có cờ ẩn hiện" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/comment-pages" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/commentPages.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/commentPages.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bài viết giả có 14 bình luận, mỗi trang 3. Cột phải in trạng thái thật: các trang, số đếm và cờ. Bấm "Tải sẵn một trang ẩn" rồi bấm nút "Xem 3 bình luận trước": trang được lật lên, bộ đếm "Lần gọi server" không tăng. Bấm lần nữa: lần này phải gọi server. Bấm "Có người bình luận" rồi xoá một bình luận cũ và nhìn số đếm của các trang đổi theo. Thu gọn, cho người khác bình luận, rồi mở lại.

## Facebook làm thế nào?

Nút "Xem thêm" không phải trạng thái được lưu riêng, mà được dựng lại từ số đếm mỗi khi trạng thái đổi:

```js
// UFI2CommentsListState (rút gọn, đổi tên biến)
function makePager({ count, direction, error, hasMore, isLoading, pageSize, totalCount }) {
  if (totalCount != null && totalCount === 0) return null;
  if (count === 0) return null;
  return !hasMore ? null : {
    __type: 'PAGER', count: Math.min(count, pageSize), direction,
    status: { error, pending: isLoading },
  };
}
```

Xin trang về phía trước: tìm trang hiện đầu tiên, nhìn trang ngay trước nó:

```js
// case 'REQUEST_COMMENTS_PAGE', direction === 'backward' (rút gọn)
let first = pages.findIndex((p) => p.state === 'VISIBLE');
let target = -1;
if (first > -1) {
  invariant(pages[first].hasPrevious === true);  // không còn gì để xin thì là lỗi của người gọi
  target = first - 1;
} else if (pages.length > 0) target = 0;
const candidate = pages[target];
if (candidate && candidate.state === 'HIDDEN') {
  const next = [...pages];
  next[target] = { ...candidate, state: 'VISIBLE' };
  // dựng lại pager phía trước từ candidate.beforeCount, không đặt cờ đang tải
  return { ...state, commentPages: next, pagers: { ...pagers, backward: makePager({ count: candidate.beforeCount, ... }) } };
}
// không có trang ẩn: đặt pager phía trước sang trạng thái đang tải, component sẽ gọi server
```

Khi một trang tải về, các id đã có trong trang bình luận mới bị gỡ ra:

```js
// case 'RECEIVE_COMMENTS_PAGE' (rút gọn)
const remainingNew = newPage.commentIDs.filter((id) => !receivedIDs.includes(id));
const visibleStates = {};
remainingNew.forEach((id) => (visibleStates[id] = newPage.visibleStates[id]));
const nextNewPage = { ...newPage, commentIDs: remainingNew, visibleStates };
const pageState = state.expanded || forceVisible ? 'VISIBLE' : 'HIDDEN';
```

Xoá một bình luận nằm ở trang thứ `E`:

```js
// case 'DELETE_COMMENT' (rút gọn)
const dec = (page, dir) => dir === 'forward'
  ? { ...page, afterCount: Math.max(0, page.afterCount - 1), hasNext: page.afterCount - 1 > 0 }
  : { ...page, beforeCount: Math.max(0, page.beforeCount - 1), hasPrevious: page.beforeCount - 1 > 0 };
pages = pages.map((p, i) => i === E ? { ...p, commentIDs: p.commentIDs.filter((id) => id !== deleted) }
                        : i > E ? dec(p, 'backward') : dec(p, 'forward'));
// nếu id nằm trong trang bình luận mới: mọi trang đều dec(p, 'backward')
```

## Bên trong: vì sao là "trang có cờ" chứ không phải một mảng

**Trang ẩn là dữ liệu đã có mà chưa cho xem.** Có hai lúc trang ẩn xuất hiện: tải sẵn trước khi người dùng bấm, và trang tải về trong lúc danh sách đang thu gọn. Giữ chúng như trang riêng có cờ, thay vì gộp vào mảng chính, cho phép "Xem thêm" lật đúng một trang mỗi lần bấm mà không gọi server. Nếu gộp vào mảng, bạn phải nhớ riêng "hiện tới vị trí nào", và điều đó rối ngay khi có xoá hoặc bình luận mới chen vào.

**Số đếm thuộc về từng trang.** Mỗi trang nhớ "trước nó còn bao nhiêu, sau nó còn bao nhiêu" như lúc server trả về. Nút phía trước đọc `beforeCount` của trang hiện đầu tiên, nút phía sau đọc `afterCount` của trang hiện cuối cùng. Vì mọi trang đều mang số đếm, lật một trang ẩn lên thì nút tự có số đúng mà không phải tính lại. Cái giá là mỗi thay đổi phải sửa số đếm của *mọi* trang bị ảnh hưởng, như trong `DELETE_COMMENT` ở trên: bình luận bị xoá nằm "sau" các trang đứng trước nó và "trước" các trang đứng sau nó.

**Trang bình luận mới tách riêng.** Bình luận tới qua realtime không thuộc trang nào server đã trả, nên được giữ trong `NEW_COMMENTS_PAGE` với cờ cho từng id. Bình luận mới cũng được cộng vào số đếm của các trang, vì đối với server nó đã là một phần của danh sách. Khi một trang tải về chứa chính bình luận đó (người dùng bấm "Xem thêm" đúng lúc), bước lọc ở `RECEIVE_COMMENTS_PAGE` gỡ nó khỏi trang mới để không có hai dòng giống nhau.

**Danh sách cần vẽ là phép chiếu.** Selector ghép các trang đang hiện với các bình luận mới đang hiện, thứ tự tuỳ cấp và chế độ xem: ở cấp bình luận với chế độ thường, bình luận mới đứng trước; ở chế độ "phù hợp nhất" (sau cờ tính năng) và ở cấp trả lời, chúng đứng sau. Nút "Xem thêm" và nút mở/thu gọn trả lời (`REPLIES_EXPANDER`, `REPLIES_COLLAPSER`) cũng được dựng như `makePager`: một hàm nhận số đếm, trả `null` khi không cần hiện.

Hai điều nữa đáng chú ý trong reducer gốc: nhiều nhánh bắt đầu bằng `invariant` (ví dụ không được xin trang phía trước khi đang tải phía trước), và có nhánh ghi log `mustfix` thay vì ném lỗi khi trạng thái trái kỳ vọng (xin trang phía trước khi `hasPrevious` là false). Reducer tin rằng component sẽ không gửi hành động sai, và báo lại khi điều đó không đúng.

## Viết lại

::: spoiler `src/lib/commentPages.ts`: trang có cờ, trang bình luận mới, số đếm và danh sách cần vẽ
```ts /**
 * Trạng thái danh sách bình luận dạng "các trang có cờ ẩn/hiện", và danh sách thứ cần vẽ suy ra
 * từ đó (bình luận + nút "Xem thêm N bình luận").
 *
 * Mô hình:
 * - `pages`: các trang đã tải theo thứ tự. Mỗi trang nhớ `beforeCount`/`afterCount` (số bình luận
 *   nằm trước/sau trang đó) và cờ `VISIBLE`/`HIDDEN`. Trang ẩn là trang đã có dữ liệu nhưng chưa hiện,
 *   ví dụ tải sẵn hoặc lúc danh sách đang thu gọn.
 * - `fresh`: "trang bình luận mới", nơi bình luận tới theo thời gian thực đậu vào. Mỗi id có cờ riêng.
 *   Bình luận mình vừa viết luôn hiện; của người khác chỉ hiện ngay khi danh sách đang mở.
 * - Bình luận mới được tính vào `beforeCount` của mọi trang (hoặc `afterCount` khi đặt ở cuối),
 *   nên nút "Xem thêm" luôn đúng số.
 *
 * Các bước:
 * - `requestPage(state, dir)`: nếu cạnh trang hiện đầu/cuối có một trang ẩn, chỉ lật nó thành hiện,
 *   không gọi mạng (`fetch: false`). Không có thì đánh dấu đang tải và trả `fetch: true`.
 * - `receivePage`: thêm trang, đồng thời gỡ khỏi `fresh` các id đã có trong trang để không vẽ hai lần.
 * - `receiveNewComment`: bỏ qua nếu id đã có ở bất kỳ đâu; cập nhật số đếm của các trang.
 * - `collapse`/`expand`: thu gọn chỉ đổi cờ. Mở lại thì lật trang đầu và bình luận mới thành hiện,
 *   chỉ gọi mạng khi chưa có trang nào.
 * - `deleteComment`: gỡ id; trang đứng sau chỗ xoá giảm `beforeCount`, trang đứng trước giảm
 *   `afterCount`. Xoá trong `fresh` thì mọi trang giảm `beforeCount`.
 * - `renderItems(state)`: nút lùi, bình luận của các trang đang hiện, bình luận mới đang hiện, nút tới.
 *   Nút ghi `min(số còn lại, pageSize)` và biến mất khi hết.
 *
 * Ý tưởng từ UFI2CommentsListState của Facebook. Đây là bản viết lại cho một cấp bình luận; phần trả
 * lời lồng nhau, ẩn bình luận, chế độ xem và các lỗi phân trang đã bỏ hoặc rút gọn.
 */

export type Visibility = 'VISIBLE' | 'HIDDEN';
export type Direction = 'backward' | 'forward';

export interface CommentPage {
  ids: string[];
  beforeCount: number;
  afterCount: number;
  hasPrevious: boolean;
  hasNext: boolean;
  state: Visibility;
}

export interface ListState {
  pages: CommentPage[];
  fresh: { ids: string[]; visible: Record<string, Visibility> };
  expanded: boolean;
  loading: Record<Direction, boolean>;
  pageSize: number;
  /** Bình luận mới đứng đầu (mặc định) hay cuối danh sách. */
  freshAt: 'top' | 'bottom';
}

export type Item =
  | { type: 'pager'; direction: Direction; count: number; pending: boolean }
  | { type: 'comment'; id: string; fresh: boolean }
  | { type: 'expander'; count: number };

export function initialState(pageSize = 10, freshAt: 'top' | 'bottom' = 'top'): ListState {
  return {
    pages: [],
    fresh: { ids: [], visible: {} },
    expanded: true,
    loading: { backward: false, forward: false },
    pageSize,
    freshAt,
  };
}

const firstVisible = (s: ListState) => s.pages.findIndex((p) => p.state === 'VISIBLE');
function lastVisible(s: ListState) {
  for (let i = s.pages.length - 1; i >= 0; i--) if (s.pages[i].state === 'VISIBLE') return i;
  return -1;
}

export function hasId(s: ListState, id: string) {
  return id in s.fresh.visible || s.pages.some((p) => p.ids.includes(id));
}

export function requestPage(s: ListState, dir: Direction): { state: ListState; fetch: boolean } {
  if (s.loading[dir]) return { state: s, fetch: false };
  const edge = dir === 'backward' ? firstVisible(s) : lastVisible(s);
  let target = -1;
  if (edge > -1) {
    const page = s.pages[edge];
    if (dir === 'backward' ? !page.hasPrevious : !page.hasNext) return { state: s, fetch: false };
    target = dir === 'backward' ? edge - 1 : edge + 1;
  } else if (s.pages.length > 0) {
    target = dir === 'backward' ? s.pages.length - 1 : 0;
  }
  const candidate = s.pages[target];
  if (candidate && candidate.state === 'HIDDEN') {
    const pages = s.pages.slice();
    pages[target] = { ...candidate, state: 'VISIBLE' };
    return { state: { ...s, pages }, fetch: false };
  }
  return { state: { ...s, loading: { ...s.loading, [dir]: true } }, fetch: true };
}

export interface ReceivedPage {
  direction: Direction;
  ids: string[];
  beforeCount: number;
  afterCount: number;
  /** Tải sẵn: giữ ẩn. */
  hidden?: boolean;
}

export function receivePage(s: ListState, r: ReceivedPage): ListState {
  const freshIds = s.fresh.ids.filter((id) => !r.ids.includes(id));
  const visible: Record<string, Visibility> = {};
  for (const id of freshIds) visible[id] = s.fresh.visible[id];
  const page: CommentPage = {
    ids: r.ids,
    beforeCount: r.beforeCount,
    afterCount: r.afterCount,
    hasPrevious: r.beforeCount > 0,
    hasNext: r.afterCount > 0,
    state: r.hidden || !s.expanded ? 'HIDDEN' : 'VISIBLE',
  };
  const pages = r.direction === 'backward' ? [page, ...s.pages] : [...s.pages, page];
  return {
    ...s,
    pages,
    fresh: { ids: freshIds, visible },
    loading: r.hidden ? s.loading : { ...s.loading, [r.direction]: false },
  };
}

export function receiveNewComment(s: ListState, id: string, opts: { local?: boolean } = {}): ListState {
  if (hasId(s, id)) return s;
  const show: Visibility = s.expanded || opts.local ? 'VISIBLE' : 'HIDDEN';
  const atTop = s.freshAt === 'top';
  // Bình luận của mình luôn đứng sát chỗ người dùng đang nhìn: đầu danh sách.
  const ids = atTop || opts.local ? [id, ...s.fresh.ids] : [...s.fresh.ids, id];
  const pages = s.pages.map((p) =>
    atTop
      ? { ...p, beforeCount: p.beforeCount + 1, hasPrevious: true }
      : { ...p, afterCount: p.afterCount + 1, hasNext: true },
  );
  return { ...s, pages, fresh: { ids, visible: { ...s.fresh.visible, [id]: show } } };
}

/** Hiện mọi bình luận mới đang ẩn (nút "N bình luận mới"). */
export function revealFresh(s: ListState): ListState {
  const visible: Record<string, Visibility> = {};
  for (const id of s.fresh.ids) visible[id] = 'VISIBLE';
  return { ...s, fresh: { ...s.fresh, visible } };
}

export function hiddenFreshCount(s: ListState) {
  return s.fresh.ids.filter((id) => s.fresh.visible[id] === 'HIDDEN').length;
}

const dec = (p: CommentPage, dir: Direction): CommentPage => {
  if (dir === 'forward') {
    const afterCount = Math.max(0, p.afterCount - 1);
    return { ...p, afterCount, hasNext: afterCount > 0 };
  }
  const beforeCount = Math.max(0, p.beforeCount - 1);
  return { ...p, beforeCount, hasPrevious: beforeCount > 0 };
};

export function deleteComment(s: ListState, id: string): ListState {
  if (s.fresh.ids.includes(id)) {
    const ids = s.fresh.ids.filter((x) => x !== id);
    const visible = { ...s.fresh.visible };
    delete visible[id];
    return { ...s, fresh: { ids, visible }, pages: s.pages.map((p) => dec(p, s.freshAt === 'top' ? 'backward' : 'forward')) };
  }
  const at = s.pages.findIndex((p) => p.ids.includes(id));
  if (at === -1) return s;
  const pages = s.pages.map((p, i) => {
    if (i === at) return { ...p, ids: p.ids.filter((x) => x !== id) };
    return i > at ? dec(p, 'backward') : dec(p, 'forward');
  });
  return { ...s, pages };
}

/** Thu gọn: chỉ đổi cờ, các trang giữ nguyên dữ liệu và cờ của chúng. */
export function collapse(s: ListState): ListState {
  return s.expanded ? { ...s, expanded: false } : s;
}

/**
 * Mở lại: nếu chưa có trang nào thì cần tải (`fetch: true`). Có rồi thì chỉ lật trang đầu và mọi
 * bình luận mới thành hiện; các trang ẩn còn lại chờ người dùng bấm "Xem thêm".
 */
export function expand(s: ListState): { state: ListState; fetch: boolean } {
  if (s.expanded) return { state: s, fetch: false };
  if (s.pages.length === 0) {
    return { state: { ...s, expanded: true, loading: { ...s.loading, forward: true } }, fetch: true };
  }
  const pages = s.pages.slice();
  if (firstVisible(s) === -1) pages[0] = { ...pages[0], state: 'VISIBLE' };
  return { state: { ...revealFresh(s), expanded: true, pages }, fetch: false };
}

function pager(dir: Direction, remaining: number, hasMore: boolean, s: ListState): Item | null {
  if (!hasMore || remaining <= 0) return null;
  return { type: 'pager', direction: dir, count: Math.min(remaining, s.pageSize), pending: s.loading[dir] };
}

/** Tổng số bình luận theo hiểu biết hiện tại của client. */
export function totalCount(s: ListState): number {
  const p = s.pages[0];
  if (!p) return s.fresh.ids.length;
  const inPages = s.pages.reduce((n, x) => n + x.ids.length, 0);
  const last = s.pages[s.pages.length - 1];
  return p.beforeCount + inPages + last.afterCount;
}

export function renderItems(s: ListState): Item[] {
  if (!s.expanded) return [{ type: 'expander', count: totalCount(s) }];
  const items: Item[] = [];
  const fv = firstVisible(s);
  const lv = lastVisible(s);
  const visibleFresh = s.fresh.ids.filter((id) => s.fresh.visible[id] === 'VISIBLE');
  // Số bình luận mới đang hiện được trừ khỏi số "còn lại" của nút lùi khi chúng đứng đầu.
  const freshShownBefore = s.freshAt === 'top' ? visibleFresh.length : 0;
  const freshShownAfter = s.freshAt === 'bottom' ? visibleFresh.length : 0;
  if (fv > -1) {
    const p = s.pages[fv];
    const b = pager('backward', p.beforeCount - freshShownBefore, p.hasPrevious, s);
    if (b) items.push(b);
  }
  const body: Item[] = [];
  for (const p of s.pages) if (p.state === 'VISIBLE') for (const id of p.ids) body.push({ type: 'comment', id, fresh: false });
  const freshItems: Item[] = visibleFresh.map((id) => ({ type: 'comment', id, fresh: true }));
  if (s.freshAt === 'top') items.push(...freshItems, ...body);
  else items.push(...body, ...freshItems);
  if (lv > -1) {
    const p = s.pages[lv];
    const f = pager('forward', p.afterCount - freshShownAfter, p.hasNext, s);
    if (f) items.push(f);
  }
  return items;
}
```
:::

## Đi qua code

- `ListState` giữ `pages`, `fresh` (trang bình luận mới), `expanded`, cờ đang tải cho hai phía, `pageSize` và `freshAt` (bình luận mới đứng đầu hay cuối).
- `requestPage` trả `{ state, fetch }`: `fetch: false` khi chỉ lật trang ẩn hoặc không còn gì để xin. Bản gốc ném `invariant` khi xin lúc đang tải; ở đây trả về nguyên trạng thái.
- `receivePage` gỡ id trùng khỏi `fresh`, thêm trang vào đúng phía, và để trang ẩn nếu danh sách đang thu gọn hoặc đây là trang tải sẵn.
- `receiveNewComment` bỏ qua id đã có ở bất kỳ đâu, chọn cờ hiện/ẩn, và cộng số đếm cho mọi trang.
- `deleteComment` theo đúng quy tắc trước/sau ở trên. `collapse` chỉ đổi cờ; `expand` lật trang đầu và mọi bình luận mới thành hiện, chỉ cần gọi server khi chưa có trang nào.
- `renderItems` là selector. Phần trả lời lồng nhau, ẩn bình luận theo người xem, chế độ xem và lỗi phân trang đã bỏ.

## Tại sao không làm cách khác?

- **Một mảng id cộng con trỏ đầu/cuối.** Đủ cho danh sách chỉ tải một chiều. Có tải sẵn, thu gọn và bình luận realtime thì phải thêm "đã tải tới đâu" và "đang hiện tới đâu" riêng, và giữ chúng nhất quán khi xoá. Trang có cờ gói cả hai vào một chỗ.
- **Để store chuẩn hoá (Relay) lo.** Connection của Relay giữ edges và `pageInfo` ([#90](/blogs/facebook-relay-connection-pagination)), nhưng không có khái niệm "đã tải mà chưa cho xem". Reducer này là lớp trạng thái giao diện nằm trên dữ liệu.
- **Đếm lại từ đầu mỗi lần thay vì sửa từng trang.** Cần biết tổng số bình luận chính xác ở mọi thời điểm, mà client chỉ biết qua số server trả cùng mỗi trang. Sửa tương đối (+1, −1) là thứ client làm được.
- **Gọi lại server sau mỗi lần xoá.** Đúng nhất, nhưng nút "Xem thêm" sẽ nhảy số sau một vòng request.

## Edge case và cạm bẫy

- **Trang tải về chứa bình luận mới.** Đã nói ở trên; quên bước lọc là thấy một bình luận hai lần.
- **Số đếm âm.** Xoá nhiều lần một id (sự kiện realtime tới hai lần) có thể làm số đếm trôi; bản gốc kẹp `Math.max(0, …)` và kiểm id có tồn tại trước khi xoá (không có thì chỉ ghi cảnh báo).
- **Thu gọn rồi có bình luận mới.** Bình luận của người khác vào trạng thái ẩn; mở lại thì `EXPAND_LIST` lật chúng thành hiện cùng trang đầu. Bình luận của chính mình luôn hiện, kể cả lúc thu gọn, để người dùng thấy cái mình vừa viết.
- **Thứ tự phụ thuộc chế độ xem.** Bình luận mới đứng đầu hay cuối, và được cộng vào `beforeCount` hay `afterCount`, đổi theo cấp và chế độ xem. Trộn lẫn hai quy tắc là số trên nút lệch đúng bằng số bình luận mới.
- **Bản viết lại đơn giản hoá thứ tự.** Tôi dùng một cờ `freshAt` cho cả danh sách. Bản gốc có thêm trường hợp cấp trả lời đảo ngược thứ tự bình luận mới, và vài điều kiện quanh danh sách rỗng mà tôi không chép.

## Dùng trong dự án

```ts
function useCommentList(postId: string) {
  const [state, setState] = useState(() => initialState(10, 'bottom'));
  const ref = useRef(state);
  const apply = (s: ListState) => setState((ref.current = s));

  async function loadOlder() {
    const { state: s, fetch } = requestPage(ref.current, 'backward');
    apply(s);
    if (!fetch) return;
    const first = s.pages[0]?.ids[0];
    const page = await api.comments(postId, { before: first, limit: s.pageSize });
    apply(receivePage(ref.current, { direction: 'backward', ids: page.ids, beforeCount: page.before, afterCount: page.after }));
  }

  useEffect(() => realtime.onComment(postId, (c) => apply(receiveNewComment(ref.current, c.id, { local: c.authorId === me }))), [postId]);
  return { items: renderItems(state), loadOlder, remove: (id: string) => apply(deleteComment(ref.current, id)) };
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { deleteComment, initialState, receiveNewComment, receivePage, renderItems, requestPage } from './commentPages';

const base = () => {
  let s = initialState(2);
  s = receivePage(s, { direction: 'forward', ids: ['c5', 'c6'], beforeCount: 4, afterCount: 0 });
  return receivePage(s, { direction: 'backward', ids: ['c3', 'c4'], beforeCount: 2, afterCount: 2, hidden: true });
};

describe('commentPages', () => {
  it('lật trang ẩn thay vì gọi server', () => {
    const first = requestPage(base(), 'backward');
    expect(first.fetch).toBe(false);
    expect(renderItems(first.state).filter((i) => i.type === 'comment')).toHaveLength(4);
    expect(requestPage(first.state, 'backward').fetch).toBe(true);
  });
  it('nút ghi min(còn lại, pageSize)', () => {
    expect(renderItems(base())[0]).toEqual({ type: 'pager', direction: 'backward', count: 2, pending: false });
  });
  it('trang tải về gỡ bình luận mới trùng', () => {
    let s = receiveNewComment(base(), 'c7');
    s = receivePage(s, { direction: 'forward', ids: ['c7'], beforeCount: 6, afterCount: 0 });
    expect(s.fresh.ids).toEqual([]);
    expect(renderItems(s).filter((i) => i.type === 'comment' && i.id === 'c7')).toHaveLength(1);
  });
  it('xoá: trang sau giảm beforeCount, trang trước giảm afterCount', () => {
    const s = deleteComment(base(), 'c3');
    expect(s.pages.map((p) => [p.beforeCount, p.afterCount])).toEqual([[2, 2], [3, 0]]);
    const t = deleteComment(base(), 'c6');
    expect(t.pages.map((p) => [p.beforeCount, p.afterCount])).toEqual([[2, 1], [4, 0]]);
  });
});
```
:::

## So với thư viện và chuẩn web

- **TanStack Query `useInfiniteQuery`** giữ mảng `pages` và `pageParams`, có `fetchPreviousPage`/`fetchNextPage`; không có cờ ẩn/hiện, nhưng có thể thêm bằng `select`.
- **Relay `usePaginationFragment`**: `loadPrevious`/`loadNext`, `hasPrevious`/`hasNext`; bình luận realtime thường vào connection qua `ConnectionHandler.insertEdgeAfter` trong updater của subscription.
- **Apollo `fetchMore` + `typePolicies` merge**: ghép trang ở cache; phần "chưa cho xem" phải tự làm.
- **Redux Toolkit `createEntityAdapter`** cho dữ liệu theo id; danh sách trang có cờ là trạng thái giao diện riêng nằm bên cạnh.
- Trong series: [#158 cache cho bảng cuộn dài](/blogs/facebook-paged-list-cache), [#90 phân trang connection của Relay](/blogs/facebook-relay-connection-pagination), [#142 ô bình luận tự giãn](/blogs/facebook-textarea-autosize-mirror).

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
- **#240 Trang bình luận có cờ ẩn hiện** (bài này)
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




