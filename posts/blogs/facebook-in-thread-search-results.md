---
title: 'Học từ Facebook #244: Tìm trong một cuộc trò chuyện, tải kết quả theo trang và ngữ cảnh có "tin lính canh"'
description: 'Ô tìm kiếm trong một cuộc trò chuyện Messenger cho bạn bước qua từng kết quả, mỗi kết quả hiện kèm vài tin trước và sau nó. Bài này đọc MessengerThreadSearchStore và MercurySearchContextResults: kẹp chỉ số kết quả, tải thêm khi bước quá phần đã có, xin dư một tin mỗi phía để biết còn tin nữa hay không, không bao giờ thay mảng ngữ cảnh bằng mảng ngắn hơn, và tô từ khoá theo vị trí của đoạn trích trong tin.'
date: '2026-12-17T14:20'
series: facebook
seriesOrder: 244
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-in-thread-search-results.png
tags: ['facebook', 'messenger', 'search', 'pagination', 'ux']
---

Bạn mở một cuộc trò chuyện dài nhiều năm, gõ "vé xe" vào ô tìm kiếm. Messenger báo "3/27", nhảy tới tin nhắn khớp gần nhất, tô vàng chữ "vé xe" và hiện vài tin trước, sau để bạn hiểu ngữ cảnh. Bấm mũi tên lên, nó nhảy tới kết quả cũ hơn. Cuộn lên trong khung ngữ cảnh thì nó tải thêm tin cũ hơn quanh kết quả đó.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), Messenger bản web cũ chia việc này làm hai phần. `MessengerThreadSearchStore` giữ truy vấn, danh sách kết quả, tổng số và chỉ số đang chọn. `MercurySearchContextResults` lấy và giữ "ngữ cảnh": các id tin trước và sau mỗi kết quả, tải thêm theo từng phía.

> [!TIP]
> **Tóm tắt**
> - Truy vấn một ký tự không gửi đi: store chỉ ghi truy vấn và xoá kết quả.
> - Bước qua kết quả: chỉ số mới kẹp trong `[0, totalCount - 1]`. Không đổi thì thôi. Vượt phần kết quả đã tải thì xin thêm trang kết quả; nếu không thì chỉ lấy ngữ cảnh cho kết quả đó.
> - Lần đầu lấy ngữ cảnh, xin `N + 1` tin mỗi phía. Tin thứ `N + 1` là "lính canh": có nó thì còn tin nữa, và nó bị bỏ đi khi hiển thị. Server trả ít hơn số xin thì phía đó đã hết.
> - Tải thêm một phía: xin `số hiện có + M`. Mảng trả về chỉ thay mảng cũ khi không ngắn hơn.
> - Tô từ khoá: vị trí = `body.indexOf(đoạn trích) + offset trong đoạn trích`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/thread-search" title="Demo tìm trong cuộc trò chuyện" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/thread-search" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/threadSearch.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/threadSearch.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Cuộc trò chuyện mẫu có 40 tin. Bấm "Tìm" với truy vấn có sẵn: ô "Kết quả" hiện vị trí trên tổng số, "Đã tải" là 3 vì kết quả về theo trang 3, và khung bên dưới hiện tin khớp (tô đậm) cùng hai tin mỗi phía. Bấm "Kết quả sau" vài lần: tới kết quả thứ tư thì nhật ký báo xin thêm trang. Bấm "Xem tin cũ hơn" hoặc "Xem tin mới hơn" để tải thêm ngữ cảnh; tới đầu hoặc cuối cuộc trò chuyện thì nút đổi thành "Đầu cuộc trò chuyện" hoặc "Tin mới nhất". Xoá truy vấn còn một ký tự rồi bấm "Tìm" để thấy truy vấn không được gửi. Ô "Request" đếm số lần gọi "server".

## Facebook làm thế nào?

Truy vấn và bước qua kết quả trong store:

```js
// MessengerThreadSearchStore (rút gọn)
search(query) {
  if (query === this.state.query) return;
  if (query && query.length == 1) {
    this.state = { ...this.state, query, selectedIndex: 0, results: List(), totalCount: 0 };
    return;
  }
  this.state = { ...this.state, query, loading: true };
  this.searcher.getAllThreadSearchResults(query, ...);
}

case CHANGE_RESULT_INDEX: {
  const i = Math.max(Math.min(this.state.totalCount - 1, this.state.selectedIndex + action.delta), 0);
  if (i === this.state.selectedIndex) break;
  i >= this.state.results.size
    ? this.loadMoreResults(i)        // getSingleThreadSearchMoreResults
    : this.loadContextFor(i);        // MercurySearchContextResults.getSearchContext
  this.emitChange();
  this.logFunnel({ mid: this.state.results.get(i)?.message_id, latency: Date.now() - this.searchStartedAt });
}
```

Tô từ khoá khi đưa tin vào khung ngữ cảnh:

```js
// MessengerThreadSearchStore.setMessages (rút gọn)
const r = this.state.results.get(this.state.selectedIndex);
const base = message.body.indexOf(r.body);   // r.body là đoạn trích có từ khoá
const ranges = Object.keys(r.matched_keywords).map((k) => ({
  offset: base + Number(k), length: r.matched_keywords[k].length, className: '__in',
}));
```

Lấy ngữ cảnh lần đầu và tải thêm:

```js
// MercurySearchContextResults (rút gọn)
getSearchContext(messageId, threadId, cb) {
  const token = contexts.executeOrEnqueue(messageId, (ctx) => cb(view(ctx, messageId)));
  if (contexts.getUnavailableResources(token).length) {
    const req = { message_id: messageId, limit: SNIPPET_COUNT + 1 };
    // đổi threadId sang id server rồi gửi /ajax/mercury/search_context.php
  }
},
getMoreSearchContext(messageId, threadId, direction, cb) {
  const ctx = contexts.getResource(messageId);
  const side = direction == UP ? ctx.up_message_ids : ctx.down_message_ids;
  const limit = side.getCurrentArraySize() + MORE_SEARCH_CONTEXT_COUNT;
  // nếu chưa có đủ: gửi { message_id, limit, direction }
},
```

Nhận phản hồi và dựng phần hiển thị:

```js
// MercurySearchContextResults.handleUpdate (rút gọn)
const fresh = !contexts.getResource(mid);
const n = fresh ? SNIPPET_COUNT + 1 : MORE_SEARCH_CONTEXT_COUNT;
if (res.up_message_ids && (ctx.up.size() === 0 || res.up_message_ids.length >= ctx.up.size()))
  replace(ctx.up, res.up_message_ids, n);
// tương tự cho down_message_ids

function replace(side, ids, n) {
  const ended = ids.length < side.size() + n;
  if (ids.length) { side.removeAll(); side.add(ids); }
  if (ended) side.setReachedEnd();
}
function view(ctx, mid) {
  const up = ctx.up.all(), down = ctx.down.all();
  if (!ctx.up.reachedEnd()) up.shift();   // bỏ lính canh phía trên (tin xa nhất)
  if (!ctx.down.reachedEnd()) down.pop(); // bỏ lính canh phía dưới
  return { message_id: mid, up_message_ids: up, up_exhausted: ctx.up.reachedEnd(), down_message_ids: down, ... };
}
```

## Bên trong: hai lớp phân trang

**Kết quả và ngữ cảnh là hai thứ khác nhau.** Kết quả là danh sách tin khớp, tải theo trang. Ngữ cảnh là các tin quanh một kết quả, tải theo từng phía. Store giữ chỉ số trên `totalCount` (tổng số server báo) chứ không trên số kết quả đã tải, nên thanh "3/27" đúng ngay từ đầu, và bước tới kết quả chưa tải là tín hiệu để tải thêm.

**Lính canh thay cho cờ "còn nữa".** Muốn hiện 5 tin mỗi phía, xin 6. Server trả đủ 6 thì chắc chắn còn ít nhất một tin nữa: hiện 5, giấu tin thứ 6, nút "xem thêm" vẫn bật. Trả 5 hay ít hơn thì đã chạm đầu hoặc cuối cuộc trò chuyện. API không cần trả thêm trường `has_more`, và client không cần một request trống để biết đã hết.

**Tải thêm là xin lại cả phía.** `limit = số hiện có + M`, không phải "M tin sau tin xa nhất". Server trả lại toàn bộ phía đó từ gần đến xa, client thay mảng. Đơn giản hơn ghép mảng, và không có lỗ hổng hay trùng lặp khi có tin mới chen vào giữa. Cái giá là truyền lại các id đã có.

**Không lùi.** Một phản hồi đến muộn (của request cũ hơn, nhỏ hơn) có thể ngắn hơn mảng hiện có. Điều kiện "chỉ thay khi không ngắn hơn" giữ mảng dài hơn, nên khung ngữ cảnh không co lại khi phản hồi về sai thứ tự.

**Vị trí tô theo đoạn trích.** Server trả cho mỗi kết quả một đoạn trích và vị trí từ khoá trong đoạn trích đó. Client tìm đoạn trích trong toàn bộ nội dung tin rồi cộng vị trí. Theo tôi hiểu, cách này cho server tự quyết khớp theo kiểu gì (bỏ dấu, gốc từ...) mà client không phải tìm lại.

## Viết lại

::: spoiler `src/lib/threadSearch.ts`: trạng thái tìm kiếm, bước kết quả, tô từ khoá và cửa sổ ngữ cảnh
```ts /**
 * Tìm trong một cuộc trò chuyện: bước qua từng kết quả (tải thêm khi bước quá phần đã có), mở một
 * cửa sổ ngữ cảnh quanh tin khớp, và tô đậm từ khoá bằng offset.
 *
 * - `stepResult(state, delta)`: kẹp chỉ số vào [0, tổng − 1]. Chỉ số mới nằm ngoài phần kết quả đã
 *   tải thì cần tải thêm; còn trong thì chỉ cần lấy ngữ cảnh cho tin đó.
 * - `ContextWindow`: xin N + 1 tin mỗi phía. Server trả ít hơn số đã xin thì phía đó đã hết; trả đủ thì
 *   bỏ tin thừa (tin xa nhất) trước khi hiện, để biết "còn nữa" mà không cần một request riêng. Mỗi lần
 *   "xem thêm" xin số hiện có cộng thêm một bước, và chỉ thay mảng khi mảng mới không ngắn hơn.
 * - `highlightRanges(body, result)`: kết quả tìm kiếm trả một đoạn trích (`snippet`) cùng offset của
 *   từ khoá trong đoạn trích; vị trí trong tin là `body.indexOf(snippet) + offset`.
 * - Truy vấn một ký tự không gửi đi.
 *
 * Ý tưởng từ MessengerThreadSearchStore và MercurySearchContextResults của Facebook. Đây là bản viết
 * lại; phần gọi server được thay bằng hàm truyền vào.
 */

export interface SearchResult {
  message_id: string;
  /** Đoạn trích chứa từ khoá. */
  snippet: string;
  /** offset trong đoạn trích → từ khoá. */
  matched_keywords: Record<string, string>;
}

export interface SearchState {
  query: string | null;
  results: SearchResult[];
  totalCount: number;
  selectedIndex: number;
}

export const emptySearch = (): SearchState => ({ query: null, results: [], totalCount: 0, selectedIndex: 0 });

export const shouldSearch = (query: string) => query.length > 1;

export type StepNeed = 'none' | 'more' | 'context';

export function stepResult(s: SearchState, delta: number): { state: SearchState; need: StepNeed } {
  const next = Math.max(Math.min(s.totalCount - 1, s.selectedIndex + delta), 0);
  if (next === s.selectedIndex) return { state: s, need: 'none' };
  return { state: { ...s, selectedIndex: next }, need: next >= s.results.length ? 'more' : 'context' };
}

/** Ghép trang kết quả mới vào (server trả cả danh sách đến thời điểm đó). */
export function receiveResults(s: SearchState, query: string, results: SearchResult[], total: number, selectedIndex = s.selectedIndex): SearchState {
  return { query, results, totalCount: total, selectedIndex };
}

/** Tin làm tâm cửa sổ ngữ cảnh: chỉ số vượt phần đã tải thì lấy kết quả cuối. */
export function anchorId(s: SearchState, mid: string | null = null) {
  if (mid) return mid;
  const i = s.selectedIndex >= s.results.length ? s.results.length - 1 : s.selectedIndex;
  return s.results[i]?.message_id;
}

export interface HighlightRange {
  offset: number;
  length: number;
}

export function highlightRanges(body: string, r: SearchResult): HighlightRange[] {
  const base = body.indexOf(r.snippet);
  // Bản gốc không kiểm tra -1: đoạn trích không có trong tin thì các khoảng bị lệch về đầu tin.
  if (base < 0) return [];
  return Object.keys(r.matched_keywords).map((k) => ({ offset: base + Number(k), length: r.matched_keywords[k].length }));
}

export type Direction = 'up' | 'down';

export interface ContextFetch {
  messageId: string;
  limit: number;
  direction?: Direction;
}

export interface ContextResponse {
  up_message_ids?: string[];
  down_message_ids?: string[];
}

export interface ContextView {
  messageId: string;
  up: string[];
  down: string[];
  upExhausted: boolean;
  downExhausted: boolean;
}

class Side {
  ids: string[] = [];
  exhausted = false;

  /** Thay mảng (không bao giờ thay bằng mảng ngắn hơn) và đánh dấu hết nếu server trả thiếu. */
  accept(incoming: string[], requested: number) {
    if (this.ids.length !== 0 && incoming.length < this.ids.length) return;
    const ended = incoming.length < requested;
    if (incoming.length) this.ids = incoming.slice();
    if (ended) this.exhausted = true;
  }
}

export class ContextWindow {
  readonly messageId: string;
  readonly size: number;
  readonly step: number;
  private up = new Side();
  private down = new Side();
  private loaded = false;

  constructor(options: { messageId: string; size?: number; step?: number }) {
    this.messageId = options.messageId;
    this.size = options.size ?? 5;
    this.step = options.step ?? 10;
  }

  /** Lần đầu: xin size + 1 mỗi phía. */
  firstRequest(): ContextFetch {
    return { messageId: this.messageId, limit: this.size + 1 };
  }

  moreRequest(direction: Direction): ContextFetch {
    const side = direction === 'up' ? this.up : this.down;
    return { messageId: this.messageId, limit: side.ids.length + this.step, direction };
  }

  canLoadMore(direction: Direction) {
    return !(direction === 'up' ? this.up : this.down).exhausted;
  }

  receive(res: ContextResponse, req: ContextFetch) {
    const requested = this.loaded ? req.limit : this.size + 1;
    if (res.up_message_ids && (!req.direction || req.direction === 'up')) this.up.accept(res.up_message_ids, requested);
    if (res.down_message_ids && (!req.direction || req.direction === 'down')) this.down.accept(res.down_message_ids, requested);
    this.loaded = true;
  }

  /**
   * Phía chưa hết thì bỏ tin xa nhất (tin "lính canh" xin thêm để biết còn nữa). Mảng phía trên xếp
   * từ xa tới gần nên bỏ đầu, phía dưới xếp từ gần tới xa nên bỏ cuối.
   */
  view(): ContextView {
    const up = this.up.ids.slice();
    const down = this.down.ids.slice();
    if (!this.up.exhausted) up.shift();
    if (!this.down.exhausted) down.pop();
    return { messageId: this.messageId, up, down, upExhausted: this.up.exhausted, downExhausted: this.down.exhausted };
  }
}
```
:::

## Đi qua code

- `shouldSearch` chặn truy vấn ngắn hơn hai ký tự, kể cả chuỗi rỗng (bản gốc chỉ chặn đúng một ký tự).
- `stepResult` trả trạng thái mới và việc cần làm: `none`, `more` (xin thêm kết quả) hoặc `context` (lấy ngữ cảnh). Bản gốc làm việc đó ngay trong store.
- `highlightRanges` đổi tên `body` của kết quả thành `snippet` cho rõ nghĩa, và trả mảng rỗng khi không tìm thấy đoạn trích. Bản gốc không kiểm tra `-1`, nên các khoảng tô bị lệch về đầu tin.
- `ContextWindow` gói `KeyedCallbackManager` và hai `RangedCallbackManager` của bản gốc lại thành một lớp không có callback: `firstRequest`, `moreRequest(dir)`, `receive(res, req)`, `view()`.
- `Side.accept` giữ quy tắc "không thay bằng mảng ngắn hơn" và phép tính "đã hết" của bản gốc (`số nhận < số xin`).
- `receive` chỉ nhận phía được hỏi khi request có `direction`. Bản gốc xử lý cả hai phía của mọi phản hồi; tôi đoán server chỉ trả phía được hỏi nên điều này không quan trọng, nhưng nếu server trả cả hai thì phía không được hỏi có thể bị đánh dấu hết sai.

## Tại sao không làm cách khác?

- **Tải hết kết quả một lần.** Cuộc trò chuyện nhiều năm có thể có hàng trăm kết quả cho một từ phổ biến. Người dùng thường chỉ xem vài kết quả đầu.
- **Hỏi server "còn nữa không".** Một request riêng, hoặc một trường riêng trong phản hồi. Lính canh trả lời câu đó bằng chính dữ liệu, với giá một tin.
- **Ghép trang ngữ cảnh theo cursor.** Chuẩn hơn với danh sách dài, nhưng ngữ cảnh chỉ vài chục tin; xin lại cả phía tránh được mọi chuyện cursor hết hạn hay trùng tin.
- **Tô từ khoá bằng tìm chuỗi ở client.** Không khớp được những gì server khớp (không dấu, biến thể), và tô sai chỗ khi từ khoá xuất hiện nhiều lần.

## Edge case và cạm bẫy

- **Đoạn trích không có trong tin.** Server cắt hoặc chuẩn hoá nội dung khác client (khoảng trắng, emoji) thì `indexOf` trả `-1`. Bản gốc vẫn cộng offset và tô sai chỗ.
- **Phía trên xếp từ xa đến gần.** `view` bỏ phần tử đầu của phía trên và phần tử cuối của phía dưới, vì lính canh luôn là tin xa kết quả nhất. Đảo thứ tự một phía là bỏ nhầm tin ngay cạnh kết quả.
- **Mảng rỗng.** Phía đang trống mà nhận mảng rỗng thì được đánh dấu hết, đúng với kết quả là tin đầu hoặc cuối cuộc trò chuyện. Phía đã có tin mà nhận mảng rỗng thì phản hồi bị bỏ qua hẳn, kể cả việc đánh dấu hết, vì nó ngắn hơn mảng hiện có.
- **Kẹp với `totalCount` bằng 0.** `Math.min(-1, ...)` rồi `Math.max(..., 0)` cho 0, bằng chỉ số hiện tại, nên không làm gì. An toàn, nhưng chỉ nhờ thứ tự của hai phép kẹp.
- **Truy vấn đổi giữa chừng.** Phản hồi kết quả của truy vấn cũ có thể về sau truy vấn mới. Bản gốc so truy vấn trong store; bản viết lại để `receiveResults` nhận truy vấn đi kèm để người gọi so.

## Dùng trong dự án

```ts
let state = emptySearch();
let ctx: ContextWindow | null = null;

async function search(q: string) {
  if (!shouldSearch(q)) return (state = { ...emptySearch(), query: q });
  const res = await api.searchThread(threadId, q, { limit: 20 });
  if (q !== currentInput()) return;           // truy vấn đã đổi
  state = receiveResults(state, q, res.results, res.total, 0);
  await openContext();
}

async function step(delta: number) {
  const { state: next, need } = stepResult(state, delta);
  state = next;
  if (need === 'more') {
    const res = await api.searchThread(threadId, state.query!, { limit: state.results.length + 20 });
    state = receiveResults(state, state.query!, res.results, res.total);
  }
  if (need !== 'none') await openContext();
}

async function openContext() {
  ctx = new ContextWindow({ messageId: anchorId(state)! });
  const req = ctx.firstRequest();
  ctx.receive(await api.searchContext(threadId, req), req);
  render(ctx.view());
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { ContextWindow, emptySearch, highlightRanges, receiveResults, stepResult } from './threadSearch';

const r = (id: string) => ({ message_id: id, snippet: 'vé xe', matched_keywords: { 0: 'vé' } });

describe('threadSearch', () => {
  it('bước kết quả: kẹp, xin thêm, lấy ngữ cảnh', () => {
    let s = receiveResults(emptySearch(), 'vé', [r('a'), r('b')], 4, 0);
    expect(stepResult(s, 1).need).toBe('context');
    s = stepResult(s, 1).state;
    expect(stepResult(s, 1).need).toBe('more');
    expect(stepResult(s, 10).state.selectedIndex).toBe(3);
    expect(stepResult({ ...s, selectedIndex: 0 }, -1).need).toBe('none');
  });
  it('tô theo vị trí đoạn trích', () => {
    expect(highlightRanges('mai mua vé xe nhé', r('a'))).toEqual([{ offset: 8, length: 2 }]);
    expect(highlightRanges('không có', r('a'))).toEqual([]);
  });
  it('lính canh bị giấu, trả thiếu thì hết', () => {
    const w = new ContextWindow({ messageId: 'm', size: 2, step: 3 });
    const req = w.firstRequest();
    expect(req.limit).toBe(3);
    w.receive({ up_message_ids: ['u3', 'u2', 'u1'], down_message_ids: ['d1'] }, req);
    expect(w.view()).toMatchObject({ up: ['u2', 'u1'], down: ['d1'], upExhausted: false, downExhausted: true });
    expect(w.canLoadMore('down')).toBe(false);
  });
  it('không thay bằng mảng ngắn hơn', () => {
    const w = new ContextWindow({ messageId: 'm', size: 2, step: 3 });
    w.receive({ up_message_ids: ['u3', 'u2', 'u1'] }, w.firstRequest());
    const more = w.moreRequest('up');
    expect(more.limit).toBe(6);
    w.receive({ up_message_ids: ['u2', 'u1'] }, more);
    expect(w.view().up).toEqual(['u2', 'u1']);
  });
});
```
:::

## So với thư viện và chuẩn web

- **"Fetch N + 1"** là cách phổ biến để biết còn trang sau trong phân trang offset; Relay connection dùng `pageInfo.hasNextPage` thay cho lính canh.
- **Slack, Discord** có kiểu "nhảy tới tin nhắn" với ngữ cảnh quanh tin, thường bằng API "tin quanh id X" (`around`), cùng ý với `message_id + limit` ở đây.
- **`Intl.Segmenter`** và thư viện như `mark.js` tô từ khoá ở client; khi server đã khớp theo luật riêng thì nhận vị trí từ server như bản gốc là chắc hơn.
- **TanStack Query `useInfiniteQuery`** giữ các trang theo hai hướng (`fetchPreviousPage`, `fetchNextPage`), gần với hai phía của cửa sổ ngữ cảnh.
- Trong series: [#25 tìm kiếm gõ không dấu và tô đúng chỗ](/blogs/facebook-search-diacritics-tokenize), [#181 số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics), [#202 KeyedCallbackManager](/blogs/facebook-keyed-callback-manager), [#241 id cuộc trò chuyện và bảng nối id](/blogs/facebook-typed-thread-id-map).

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
- **#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh** (bài này)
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




