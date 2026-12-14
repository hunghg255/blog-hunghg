---
title: 'Học từ Facebook #181: Số liệu một phiên tìm kiếm, query chưa bị xoá lùi và id request theo tiền tố dài nhất'
description: 'Đo ô tìm kiếm không phải đếm số lần gõ. TypeaheadMetricReporter của Facebook gom cả một phiên, từ lúc focus tới lúc chọn hoặc đóng: query dài nhất trước khi người dùng xoá lùi, lịch sử query giới hạn theo tổng số ký tự, độ trễ trung bình và độ trễ của query cuối, kết quả được chọn ở vị trí nào, bằng chuột hay bàn phím, và request nào đã trả về kết quả đó. Bài này đọc nó, nói về phần dữ liệu riêng tư nó gửi đi. Rồi viết lại có thêm bước che query.'
date: '2026-12-14T06:50'
series: facebook
seriesOrder: 181
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-search-session-metrics.png
tags: ['facebook', 'search', 'metrics', 'typeahead', 'privacy']
---

Ô tìm kiếm là một trong những thành phần được dùng nhiều nhất của một ứng dụng lớn, và cũng khó đo nhất. Một sự kiện "người dùng gõ" cho mỗi phím là quá nhiều và không nói lên gì. Một sự kiện "người dùng chọn kết quả" thì thiếu: không biết họ đã thử bao nhiêu query, có bỏ cuộc không, kết quả tới chậm hay nhanh, và kết quả được chọn đến từ request nào.

Facebook đo theo **phiên**: từ lúc ô tìm được focus tới lúc người dùng chọn một kết quả hoặc rời đi, mọi số liệu được gom vào một chỗ và gửi một lần. Bài này đọc `TypeaheadMetricReporter` và lớp bọc nguồn dữ liệu `WebAsyncSearchSourceWithMetrics`, rồi viết lại thành một phiên đo có thể dùng cho bất kỳ ô tìm kiếm nào.

> [!TIP]
> **Tóm tắt**
> - Mỗi phiên có một `sid` = `floor(Date.now() × random())`, được gắn vào mọi request tìm kiếm trong phiên.
> - Mỗi query ghi `query`, đếm `num_queries`, thêm vào lịch sử (giới hạn **1000 ký tự tổng**, bỏ query cũ nhất khi tràn), và cập nhật `last_not_backspaced_query`: gõ "hanoi" rồi xoá còn "ha" thì giá trị này vẫn là "hanoi".
> - Độ trễ: `avg_query_latency` là trung bình mọi lần nguồn trả lời; `last_query_latency` chỉ được ghi khi kết quả đang hiển thị đúng là của query cuối.
> - Mỗi request mang một `request_id` (uuid). Lúc chọn, id được tìm theo **tiền tố dài nhất** của query, vì kết quả đang hiển thị có thể đến từ request của một query ngắn hơn.
> - `sessionPause` gửi số liệu nhưng giữ phiên; `sessionEnd` gửi rồi tạo phiên mới. Bản gốc gửi nguyên văn lịch sử query và danh sách kết quả ứng viên; bản viết lại có `redact` để che.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/search-metrics" title="Demo search-metrics" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/search-metrics" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/searchMetrics.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/searchMetrics.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là ô tìm thành phố, có độ trễ giả lập. Gõ "ha noi" rồi xoá lùi còn "ha": bảng trạng thái cho thấy `last_not_backspaced_query` vẫn giữ "ha noi". Dùng mũi tên và Enter để chọn: payload gửi đi có `selected_with_mouse: 0` và vị trí của kết quả. Bấm chuột thì ngược lại. Gõ nhanh để kết quả của query ngắn còn hiển thị khi query dài đang chờ: `request_id` lúc chọn là id của request ngắn. Nhấn Esc để kết thúc phiên mà không chọn: payload chỉ có số liệu query, và `sid` đổi. Bật "Che query" để thấy lịch sử được gửi đi dưới dạng độ dài thay vì chữ.

## Facebook làm thế nào?

### Bộ đếm và lịch sử

Số liệu nằm trong một bộ đếm có ba kiểu ghi: ghi đè (`recordStat`), đếm (`recordCountStat`), và trung bình (`recordAvgStat`, giữ tổng và số lần). Lịch sử query là một danh sách giới hạn theo tổng độ dài:

```js
// (rút gọn)
add(q) {
  this.queries.push(q);
  this.length += q.length;
  while (this.queries.length && this.length > this.maxLength) this.length -= this.queries.shift().length;
}
```

Giới hạn theo ký tự thay vì theo số query, vì người dùng gõ từng chữ nên lịch sử là chuỗi các tiền tố ("h", "ha", "han"…): tổng độ dài tăng theo bình phương độ dài query cuối. 1000 ký tự giữ được khoảng 44 tiền tố của một query 44 ký tự, hoặc vài chục query ngắn.

### Một query

```js
// (rút gọn)
reportQueryBegin(q) {
  this.counter.recordStat('query', q);
  this.counter.recordCountStat('num_queries');
  this.queriesHistory.add(q);
  this.lastNotBackspacedQuery.indexOf(q) !== 0 && (this.lastNotBackspacedQuery = q);
  this.lastQuery = q;
  this.lastQueryTime = Date.now();
}
```

Dòng `lastNotBackspacedQuery` là phần thú vị. Nếu query mới là tiền tố của query đang giữ (`indexOf(q) === 0`), người dùng đang xoá lùi, giữ nguyên. Nếu không, thay. Kết quả là "query dài nhất người dùng đã gõ trước khi bắt đầu xoá". Gõ "hanoi", xoá còn "ha", gõ tiếp "hai phong": giá trị lần lượt là "hanoi", "hanoi", rồi "hai" (không phải tiền tố của "hanoi") và cuối cùng "hai phong". Số liệu này trả lời câu "người dùng định tìm gì trước khi đổi ý", thứ mà query cuối không cho biết.

### Độ trễ

Lớp bọc nguồn dữ liệu đo thời gian từ lúc gọi tìm tới mỗi lần nguồn gọi lại:

```js
// (rút gọn)
searchImpl(query, callback) {
  reporter.reportQueryBegin(query);
  const t0 = Date.now();
  source.search(query, (...args) => { reporter.reportQueryComplete(Date.now() - t0, 0); callback(...args); });
}
```

Nguồn có thể gọi lại nhiều lần cho một query (kết quả cục bộ trước, kết quả máy chủ sau), và mỗi lần đều vào trung bình. Riêng `last_query_latency` chỉ được ghi trong `reportResults(results, forQuery)` khi `forQuery === lastQuery`: thời gian từ lúc gõ query cuối tới lúc kết quả **của chính nó** hiện ra. Kết quả của query cũ tới muộn không làm sai số này.

### Id request theo tiền tố

Mỗi request tìm kiếm có một `request_id` mới:

```js
// (rút gọn)
const query = data.value || '', requestId = uuid();
new AsyncRequest(uri).setData({ request_id: requestId, ...data })
  .setInitialHandler(() => this.idByQuery.set(query, requestId))
  .setReadOnly(true).send();
```

Lưu ý id được ghép với query trong `setInitialHandler`, tức khi phản hồi bắt đầu về. Request chưa từng trả lời thì không có trong bảng.

Khi người dùng chọn, cần biết kết quả đó đến từ request nào để phía máy chủ nối "đã chọn" với "đã trả về gì". Kết quả đang hiển thị không nhất thiết của query cuối: người dùng gõ "han" rồi "hano", request "hano" chưa về, kết quả đang thấy là của "han". Lớp bọc tìm theo tiền tố dài nhất:

```js
// (rút gọn)
requestIdFor(q) {
  while (q.length > 0) {
    if (this.idByQuery.has(q)) return this.idByQuery.get(q);
    q = q.slice(0, -1);
  }
  return this.idByQuery.get('');
}
```

### Gửi

Hàm gửi chỉ chạy khi bộ đếm có dữ liệu. Nó thêm `session_time`, `sid`, `last_not_backspaced_query`, `queries_history` (JSON), `candidate_results` (JSON của danh sách kết quả đang hiển thị), `request_id` cuối và toàn bộ `request_ids`, cộng các trường bổ sung do phía dùng cung cấp (giá trị có thể là hàm, được gọi lúc gửi), rồi POST tới `/ajax/typeahead/record_basic_metrics.php`.

`sessionPause(extra)` ghi thêm các trường, gửi, đánh dấu không hoạt động, nhưng **không** tạo phiên mới: ô tìm mất focus rồi được focus lại vẫn là cùng một `sid`. `sessionEnd()` gửi rồi đặt lại tất cả (sid mới, xoá lịch sử, xoá bảng id) và phát sự kiện `reset`; lớp bọc nghe sự kiện này để gắn `sid` mới vào dữ liệu của mọi request sau.

## Bên trong: dữ liệu này nói gì về người dùng

Payload của một phiên gồm mọi tiền tố người dùng đã gõ, query dài nhất trước khi xoá, và JSON của danh sách kết quả ứng viên, gắn với một id phiên, gửi lên máy chủ kể cả khi người dùng **không chọn gì**. Với ô tìm kiếm người trên một mạng xã hội, đó là danh sách những cái tên ai đó đã gõ, kể cả những cái tên họ gõ dở rồi xoá.

Facebook có lý do kỹ thuật cho từng trường: đánh giá thứ hạng cần biết kết quả nào đã được hiển thị mà không được chọn; sửa lỗi gợi ý cần biết người dùng định gõ gì. Nhưng nếu bạn dựng ô tìm kiếm của riêng mình, nên tự hỏi trường nào thật sự cần. Phần lớn câu hỏi về chất lượng tìm kiếm (độ trễ, tỉ lệ chọn, vị trí được chọn, số query mỗi phiên) trả lời được mà không cần nguyên văn query. Đây là lý do bản viết lại có `redact`, và không ghi danh sách kết quả ứng viên.

## Viết lại

::: spoiler `src/lib/searchMetrics.ts`: bộ đếm, lịch sử theo ký tự, phiên tìm kiếm, id request theo tiền tố, che query

```ts
/**
 * Viết lại ý tưởng của `TypeaheadMetricReporter` + `WebAsyncSearchSourceWithMetrics` (facebook.com):
 * một "phiên" tìm kiếm tính từ lúc ô tìm được focus tới lúc đóng hoặc chọn, gom số liệu rồi gửi một lần.
 * - query cuối "chưa bị xoá lùi": gõ "hanoi" rồi xoá còn "ha" thì vẫn giữ "hanoi";
 * - lịch sử query giới hạn theo TỔNG số ký tự, bỏ query cũ nhất khi tràn;
 * - độ trễ trung bình (cộng và đếm), độ trễ của query cuối (chỉ khi kết quả đúng là của query cuối);
 * - id phiên đi kèm mọi request; id request ghép với query, lúc chọn thì tìm theo tiền tố dài nhất;
 * - tạm dừng gửi số liệu nhưng giữ phiên, kết thúc thì gửi và tạo phiên mới.
 * Khác bản gốc: có `redact` để không gửi nguyên văn query.
 */

export type Stat = string | number | string[] | Record<string, number>;

export class StatCounter {
  private stats: Record<string, Stat> = {};
  private avg: Record<string, [number, number]> = {};
  record(k: string, v: Stat) {
    this.stats[k] = v;
  }
  count(k: string) {
    const v = this.stats[k];
    this.stats[k] = typeof v === 'number' ? v + 1 : 1;
  }
  recordAvg(k: string, v: number) {
    const a = this.avg[k];
    if (a) {
      a[0] += v;
      a[1] += 1;
    } else this.avg[k] = [v, 1];
  }
  has() {
    return Object.keys(this.stats).length > 0 || Object.keys(this.avg).length > 0;
  }
  get(): Record<string, Stat> {
    const out: Record<string, Stat> = { ...this.stats };
    for (const [k, [sum, n]] of Object.entries(this.avg)) out[k] = sum / n;
    return out;
  }
  reset() {
    this.stats = {};
    this.avg = {};
  }
}

/** Danh sách query, giới hạn theo tổng độ dài. */
export class QueryHistory {
  private list: string[] = [];
  private chars = 0;
  private readonly maxChars: number;
  constructor(maxChars: number) {
    this.maxChars = maxChars;
  }
  add(q: string) {
    this.list.push(q);
    this.chars += q.length;
    while (this.list.length && this.chars > this.maxChars) this.chars -= this.list.shift()!.length;
  }
  get() {
    return this.list.slice();
  }
  length() {
    return this.chars;
  }
  reset() {
    this.list = [];
    this.chars = 0;
  }
}

/** Query mới là tiền tố của query đang giữ (người dùng đang xoá lùi) thì giữ query cũ. */
export function nextNotBackspaced(prev: string, q: string): string {
  return prev.startsWith(q) ? prev : q;
}

export interface SessionOptions {
  send(payload: Record<string, Stat>): void;
  now?: () => number;
  random?: () => number;
  maxHistoryChars?: number;
  redact?: (q: string) => string;
  extra?: Record<string, string | number | (() => string | number)>;
  onReset?: (sid: number) => void;
}

export interface SelectInfo {
  id: string | null;
  type: string;
  position: number;
  withMouse: boolean;
  query?: string;
}

export function createSearchSession(o: SessionOptions) {
  const now = o.now ?? Date.now;
  const random = o.random ?? Math.random;
  const redact = o.redact ?? ((q: string) => q);
  const counter = new StatCounter();
  const history = new QueryHistory(o.maxHistoryChars ?? 1000);
  const requestIds = new Map<string, string>();
  let sid = 0;
  let active = false;
  let startedAt = 0;
  let lastQuery: string | null = null;
  let lastQueryAt = 0;
  let notBackspaced = '';
  let requestHistory: string[] = [];

  function reset() {
    sid = Math.floor(now() * random());
    notBackspaced = '';
    history.reset();
    requestIds.clear();
    requestHistory = [];
    counter.reset();
    o.onReset?.(sid);
  }

  function flush() {
    if (!counter.has()) return;
    counter.record('session_time', now() - startedAt);
    counter.record('sid', sid);
    if (notBackspaced) counter.record('last_not_backspaced_query', redact(notBackspaced));
    counter.record('queries_history', history.get().map(redact));
    if (requestHistory.length) counter.record('request_ids', requestHistory.slice());
    const extra: Record<string, Stat> = {};
    for (const [k, v] of Object.entries(o.extra ?? {})) extra[k] = typeof v === 'function' ? v() : v;
    o.send({ ...counter.get(), ...extra });
  }

  /** Id request của query dài nhất là tiền tố của `query` (kết quả có thể đến từ request của query ngắn hơn). */
  function requestIdFor(query: string): string | undefined {
    for (let q = query; q.length > 0; q = q.slice(0, -1)) {
      const id = requestIds.get(q);
      if (id) return id;
    }
    return requestIds.get('');
  }

  reset();

  return {
    sid: () => sid,
    isActive: () => active,
    start() {
      active = true;
      startedAt = now();
    },
    /** Gửi số liệu đang có nhưng giữ phiên (cùng sid). */
    pause(extraStats?: Record<string, Stat>) {
      if (!active) return;
      for (const [k, v] of Object.entries(extraStats ?? {})) counter.record(k, v);
      flush();
      active = false;
    },
    end() {
      if (!active) return;
      flush();
      reset();
      active = false;
    },
    queryBegin(q: string) {
      counter.record('query', redact(q));
      counter.count('num_queries');
      history.add(q);
      notBackspaced = nextNotBackspaced(notBackspaced, q);
      lastQuery = q;
      lastQueryAt = now();
    },
    queryComplete(latencyMs: number) {
      counter.recordAvg('avg_query_latency', latencyMs);
    },
    results(forQuery: string, count: number) {
      counter.record('result_count', count);
      if (forQuery === lastQuery) counter.record('last_query_latency', now() - lastQueryAt);
    },
    requestStarted(query: string, requestId: string) {
      requestIds.set(query, requestId);
      requestHistory.push(requestId);
    },
    requestIdFor,
    select(s: SelectInfo) {
      const q = s.query ?? lastQuery ?? '';
      counter.record('selected_id', s.id ?? 'SELECT_NULL');
      counter.record('selected_type', s.type);
      counter.record('selected_position', s.position);
      counter.record('selected_with_mouse', s.withMouse ? 1 : 0);
      counter.record('selected_query', redact(q));
      const rid = requestIdFor(q);
      if (rid) counter.record('request_id', rid);
    },
  };
}

export type SearchSession = ReturnType<typeof createSearchSession>;
```

:::

## Đi qua code

- `StatCounter` có `record`, `count`, `recordAvg`. `has()` tính cả các trường trung bình; bản gốc chỉ xét trường thường, nhưng trong thực tế `query` luôn được ghi cùng lúc với độ trễ nên khác biệt không lộ ra.
- `QueryHistory(maxChars)` giữ `chars` để không phải cộng lại mỗi lần thêm.
- `nextNotBackspaced(prev, q)` là dòng `indexOf` của bản gốc, viết bằng `startsWith`.
- `createSearchSession` nhận `now` và `random` để test được, `redact` để che query trước khi gửi, `extra` cho các trường bổ sung, `onReset` thay cho sự kiện `reset`.
- `queryBegin` lưu query **gốc** vào lịch sử và chỉ che khi gửi, để `nextNotBackspaced` và `requestIdFor` vẫn so sánh trên chữ thật.
- `results(forQuery, count)` ghi số kết quả thay vì nguyên danh sách.
- `requestStarted(query, id)` ghép id với query. Bản gốc ghép khi phản hồi bắt đầu về; nếu muốn đúng như vậy, gọi hàm này từ trình xử lý phản hồi thay vì lúc gửi.
- `select` ghi vị trí, kiểu, chuột hay bàn phím, query đã che và `request_id` tìm theo tiền tố. `id` rỗng thành `'SELECT_NULL'` như bản gốc.

## Tại sao không làm cách khác?

**Gửi một sự kiện mỗi query.** Dễ làm với bất kỳ công cụ phân tích nào, nhưng tạo hàng chục sự kiện cho một lần tìm và đẩy việc ghép thành phiên về phía xử lý dữ liệu. Gom phía client cho một bản ghi mỗi phiên, đã có sẵn thứ tự và thời gian.

**Chỉ ghi query cuối.** Mất thông tin "người dùng định tìm gì" và "đã thử bao nhiêu lần". `last_not_backspaced_query` và `num_queries` là hai con số rẻ mà nhiều thông tin.

**Ghép request bằng query chính xác.** Sai đúng ở trường hợp phổ biến nhất: người dùng gõ nhanh hơn mạng, và chọn từ kết quả của một tiền tố.

**Dùng id phiên cố định theo tab.** Không phân biệt được hai lần tìm liên tiếp. Phiên theo vòng đời ô tìm (focus tới chọn hoặc đóng) khớp với cách người dùng nghĩ về "một lần tìm".

## Edge case và cạm bẫy

- **`sid` từ `Date.now() × random()`.** Không phải id duy nhất theo nghĩa chặt: hai phiên có thể trùng, và giá trị có thể là 0 (khi đó bản gốc không ghi trường `sid`, vì `this.sid && …`). Dùng `crypto.randomUUID()` nếu cần chắc chắn.
- **Phiên không bao giờ kết thúc.** Người dùng đóng tab khi đang tìm thì không có gì được gửi. Gọi `pause` trong `pagehide` và gửi bằng `navigator.sendBeacon`.
- **Gửi khi chưa có gì.** Focus rồi bỏ đi mà không gõ thì bộ đếm trống và không có request nào. Đó là hành vi đúng, nhưng nghĩa là bạn không đếm được "mở ô tìm rồi bỏ".
- **Lịch sử chứa dữ liệu cá nhân.** Người dùng có thể dán số điện thoại, email vào ô tìm. Che hoặc băm trước khi gửi, hoặc chỉ gửi độ dài.
- **Kết quả đến từ nhiều nguồn.** Nếu kết quả trộn cục bộ và máy chủ, `request_id` chỉ đúng cho phần từ máy chủ. Ghi thêm nguồn của kết quả được chọn.
- **Đồng hồ.** Bản gốc dùng `Date.now()` cho độ trễ; người dùng chỉnh giờ máy giữa chừng làm số sai. `performance.now()` an toàn hơn cho khoảng thời gian.

## Dùng trong dự án

```ts
import { createSearchSession } from './searchMetrics';

const session = createSearchSession({
  send: (payload) => navigator.sendBeacon('/metrics/search', JSON.stringify(payload)),
  now: () => performance.timeOrigin + performance.now(),
  redact: (q) => `len:${q.length}`,
  extra: { surface: 'top_bar', viewport: () => innerWidth },
});

input.addEventListener('focus', () => session.start());
input.addEventListener('blur', () => session.pause());
addEventListener('pagehide', () => session.pause());

input.addEventListener('input', async () => {
  const q = input.value;
  session.queryBegin(q);
  const t0 = performance.now();
  const requestId = crypto.randomUUID();
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&sid=${session.sid()}&rid=${requestId}`);
  session.requestStarted(q, requestId);
  const items = await res.json();
  session.queryComplete(performance.now() - t0);
  if (input.value.startsWith(q)) {
    render(items);
    session.results(q, items.length);
  }
});

function onPick(item: { id: string; type: string }, index: number, viaMouse: boolean) {
  session.select({ id: item.id, type: item.type, position: index, withMouse: viaMouse });
  session.end();
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createSearchSession, nextNotBackspaced, QueryHistory } from './searchMetrics';

describe('searchMetrics', () => {
  it('query chưa bị xoá lùi', () => {
    let v = '';
    for (const q of ['h', 'ha', 'hanoi', 'han', 'ha', 'hai', 'hai phong']) v = nextNotBackspaced(v, q);
    expect(v).toBe('hai phong');
    expect(['hanoi', 'ha'].reduce(nextNotBackspaced, '')).toBe('hanoi');
  });

  it('lịch sử giới hạn theo tổng ký tự', () => {
    const h = new QueryHistory(6);
    ['ab', 'abc', 'abcd'].forEach((q) => h.add(q));
    expect(h.get()).toEqual(['abcd']);
    expect(h.length()).toBe(4);
  });

  it('một phiên: độ trễ, id request theo tiền tố, pause giữ sid, end đổi sid', () => {
    let t = 1000;
    const sent: Record<string, unknown>[] = [];
    const s = createSearchSession({ send: (p) => sent.push(p), now: () => t, random: () => 0.5, redact: (q) => `#${q.length}` });
    const sid = s.sid();
    s.start();
    s.queryBegin('han');
    s.requestStarted('han', 'r1');
    t += 40;
    s.queryComplete(40);
    s.results('han', 3);
    s.queryBegin('hano');
    t += 10;
    s.select({ id: 'hn', type: 'city', position: 0, withMouse: false });
    s.pause();
    expect(s.sid()).toBe(sid);
    expect(sent[0]).toMatchObject({ request_id: 'r1', last_query_latency: 40, avg_query_latency: 40, selected_query: '#4', num_queries: 2, queries_history: ['#3', '#4'] });
    s.start();
    s.end();
    expect(s.sid()).not.toBe(sid);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Algolia Insights** và **Elasticsearch Search UI analytics**: gửi `queryID` của lần tìm cùng sự kiện click và vị trí, cùng mục đích nối "đã hiển thị" với "đã chọn". Ở đó id do máy chủ tìm kiếm trả về, nên không cần ghép theo tiền tố.
- **Google Analytics 4 `view_search_results` / `select_item`**: sự kiện rời rạc, không có khái niệm phiên ô tìm.
- **`navigator.sendBeacon`**: gửi payload khi trang đóng mà không chặn việc đóng, hợp cho `pause` trong `pagehide`.
- **Nguyên tắc tối thiểu hoá dữ liệu**: chỉ thu thập dữ liệu cần cho mục đích đã nêu. Áp vào đây nghĩa là ưu tiên độ dài, số lần, vị trí hơn nguyên văn.
- Trong series: [#100 Kết quả typeahead không nhảy](/blogs/facebook-typeahead-stable-results), [#132 Chỉ mục typeahead cục bộ](/blogs/facebook-local-typeahead-index), [#25 Tách từ và bỏ dấu khi tìm](/blogs/facebook-search-diacritics-tokenize), [#7 Gom log rồi gửi một lần](/blogs/facebook-batch-logger), [#167 Kiểm tra phễu mất sự kiện](/blogs/facebook-funnel-loss-audit).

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
- **#181 Số liệu một phiên tìm kiếm** (bài này)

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




