---
title: 'Học từ Facebook #255: Gửi lỗi JavaScript có giới hạn mà vẫn đếm đúng, nhờ trọng số bù và chuỗi lỗi trước đó'
description: 'Một vòng lặp ném cùng một lỗi 50 lần mỗi giây có thể làm ngập đường log của cả trang. Chặn thẳng thì số liệu sai, gửi hết thì tốn băng thông và quota. ErrorFilter của Facebook cho mỗi dấu vân tay lỗi gửi tối đa 6 lần trong cửa sổ trượt 60 giây, đếm số lần bị bỏ, rồi gắn số đó làm trọng số cho lần gửi kế tiếp. ErrorPoster đính kèm thứ tự lỗi trên trang và dấu vân tay của các lỗi trước. Bài này đọc cả hai, chỉ ra chỗ số liệu vẫn rơi mất, và viết lại có test.'
date: '2026-12-17T16:10'
series: facebook
seriesOrder: 255
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-error-sampling-weight.png
tags: ['facebook', 'logging', 'error', 'monitoring', 'rate-limit']
---

Một component gọi `item.id` trên `undefined` bên trong `requestAnimationFrame`. Mỗi khung hình ném một lỗi, 60 lỗi mỗi giây, cho tới khi người dùng đóng tab. Nếu mỗi lỗi là một request log, một người dùng tạo ra vài nghìn request trong một phút, và một triệu người dùng gặp cùng bug tạo ra một cơn bão ở phía server.

Cách chữa đầu tiên ai cũng nghĩ tới là chặn: mỗi lỗi chỉ gửi vài lần. Nhưng khi đó bảng thống kê nói lỗi này xảy ra 6 lần mỗi người, trong khi thật ra là 3600. Một lỗi xảy ra một lần ở mười nghìn người và một lỗi xảy ra mười nghìn lần ở một người trông giống hệt nhau.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hai module nhỏ giải chuyện này: `ErrorFilter` quyết định gửi hay bỏ, và trả về một con số gọi là trọng số; `ErrorPoster` dựng payload và gửi qua Banzai ([#7](/blogs/facebook-batch-logger)).

> [!TIP]
> **Tóm tắt**
> - Mỗi lỗi có một `hash` (dấu vân tay). Bộ lọc giữ cho mỗi hash: mảng thời điểm đã gửi, số lần đã bỏ, và lần chạm cuối.
> - Cửa sổ trượt 60 giây: bỏ các thời điểm cũ hơn 60 giây, còn dưới 6 thì gửi, đủ 6 thì bỏ và tăng `dropped`.
> - Khi được gửi, trọng số là `dropped + 1` rồi `dropped` về 0. Server cộng trọng số là ra số lần xảy ra thật.
> - Dọn bộ nhớ: tối đa mỗi phút một lần, xoá hash không được chạm trong 10 phút.
> - Payload có `page_position` (lỗi thứ mấy trên trang, tính cả lỗi bị lọc), `ancestors` (hash của các lỗi đã gửi trước, giữ 15 cái đầu), và cắt chuỗi thông điệp, tham số ở 1024 ký tự.
> - Số lần bị bỏ chỉ được gửi khi lỗi đó xảy ra lại sau khi cửa sổ trống bớt. Cơn bão dừng hẳn thì phần `dropped` cuối cùng mất.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/error-sampler" title="Demo lọc lỗi JS có trọng số bù" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/error-sampler" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/errorSampler.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/errorSampler.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo chạy trên đồng hồ ảo, mỗi lỗi cách nhau 250 ms. Bấm "Bắn 50 lỗi giống nhau": nhật ký có 6 dòng "gửi", ô "Lỗi thật" là 50, "Bản đã gửi" là 6, "Đang treo" là 44. Bấm "Chờ một phút" rồi "Lỗi đọc thuộc tính": bản gửi này có trọng số 45, ô "Tổng trọng số" bằng "Lỗi thật". Mỗi dòng gửi cũng ghi số thứ tự trên trang và số lỗi tổ tiên. Thử lại từ đầu, bắn 50 lỗi rồi bấm "Chờ 11 phút": bộ lọc dọn hash của lỗi cũ trước khi ghi lỗi hiếm, ô "Đang treo" về 0, và tổng trọng số thiếu 44 so với số lỗi thật.

## Facebook làm thế nào?

Bộ lọc có ba hằng số và một `Map`:

```js
// ErrorFilter (rút gọn, tên đặt lại)
const MAX_PER_WINDOW = 6;
const WINDOW = 60_000;
const IDLE = 10 * WINDOW;
const entries = new Map();
let lastSweep = 0;

function sweep() {
  const now = performanceNow();
  if (now > lastSweep + WINDOW) {
    const cutoff = now - IDLE;
    for (const [hash, e] of entries) if (e.lastAccessed < cutoff) entries.delete(hash);
    lastSweep = now;
  }
}
```

Quyết định gửi:

```js
// ErrorFilter (rút gọn, tên đặt lại)
function check(hash) {
  sweep();
  const now = performanceNow();
  const e = entries.get(hash);
  if (e == null) { entries.set(hash, { dropped: 0, logged: [now], lastAccessed: now }); return 1; }
  const { dropped, logged } = e;
  e.lastAccessed = now;
  while (logged[0] < now - WINDOW) logged.shift();
  if (logged.length < MAX_PER_WINDOW) { e.dropped = 0; logged.push(now); return dropped + 1; }
  e.dropped++;
  return null;
}
export function shouldLog(error) { return check(error.hash); }
```

`ErrorPoster.postError` dùng con số đó:

```js
// ErrorPoster (rút gọn)
const ancestors = [];
let position = 0;
export function postError(error, context) {
  position++;
  const weight = ErrorFilter.shouldLog(error);
  if (weight == null) return false;
  const payload = createErrorPayload(error, context);
  Object.assign(payload, { ancestors: ancestors.slice(), clientWeight: weight, page_position: position });
  if (ancestors.length < 15) ancestors.push(error.hash);
  Banzai.post('js_error_logging', payload);
  return true;
}
```

`createErrorPayload` chép vài chục trường từ lỗi đã chuẩn hoá và ngữ cảnh: tên, dòng, cột, stack đã rút gọn còn bốn trường mỗi khung, revision của client và server, phiên. Hai chỗ đáng chú ý:

```js
// ErrorPoster (rút gọn)
const MAX = 1024;
const cut = (v) => { const s = String(v); return s.length > MAX ? s.substring(0, MAX - 3) + '...' : s; };

function mergeExtra(own, defaults) {
  const set = {};
  defaults?.forEach((k) => (set[k] = true));
  Object.keys(own).forEach((k) => (own[k] ? (set[k] = true) : delete set[k]));
  return Object.keys(set);
}
// messageFormat: cut(error.messageFormat), messageParams: error.messageParams.map(cut)
```

## Bên trong: tại sao trọng số cho ra con số đúng

Gọi `n` là số lần một lỗi xảy ra trong một khoảng, `s` là số lần được gửi. Mỗi lần bị bỏ, `dropped` tăng một. Mỗi lần được gửi, payload mang `dropped + 1` rồi `dropped` về 0. Vậy tổng trọng số của mọi bản gửi bằng số lần được gửi cộng số lần bị bỏ **trước mỗi lần gửi**, tức là `n` trừ đi số lần bị bỏ sau lần gửi cuối cùng. Đó là bất biến duy nhất cần nhớ: tổng trọng số luôn bằng số lần thật, trừ phần đang treo.

Phía server, mọi phép đếm trở thành phép cộng trọng số: "lỗi này xảy ra bao nhiêu lần" là `sum(clientWeight)`, "bao nhiêu người gặp" vẫn là đếm phiên khác nhau. Không cần biết client đã lọc thế nào. Đây cũng là cách quen thuộc của mọi hệ thống lấy mẫu: giữ 1 trong 32 trace (như [#66](/blogs/facebook-seeded-prng-sampling)) thì mỗi trace giữ lại đại diện cho 32 trace, chỉ khác là ở đây trọng số thay đổi theo từng bản gửi.

Cửa sổ trượt khác giới hạn theo phút cố định ở chỗ không có ranh giới để lợi dụng. Giới hạn "6 lần mỗi phút đồng hồ" cho 6 lần ở giây 59 và 6 lần ở giây 61, tức 12 lần trong 2 giây. Cửa sổ trượt luôn nhìn 60 giây ngay trước thời điểm hiện tại. Cái giá là giữ tới 6 thời điểm cho mỗi hash thay vì một bộ đếm.

`page_position` và `ancestors` trả lời câu hỏi khác: lỗi nào là gốc. Khi một module không tải được, hàng chục lỗi kéo theo xảy ra sau đó. Nhìn từng lỗi riêng thì không biết; nhìn `ancestors` thì thấy lỗi "Cannot read property of undefined" ở vị trí 14 có tổ tiên là lỗi tải module ở vị trí 1. `page_position` đếm cả lỗi bị lọc, nên khoảng cách giữa hai vị trí liên tiếp cho biết có bao nhiêu lỗi đã bị bỏ ở giữa.

## Viết lại

Bản viết lại tách bộ lọc thành lớp có đồng hồ tiêm vào (để test và để demo chạy trên đồng hồ ảo), thêm `pending()` để đọc phần đang treo, và giữ người gửi nhỏ gọn.

::: spoiler `src/lib/errorSampler.ts`: cửa sổ trượt theo dấu vân tay, trọng số, payload
```ts /**
 * Gửi lỗi JavaScript về server mà không để một lỗi lặp lại làm ngập đường log, nhưng vẫn đếm đúng.
 *
 * - Bộ lọc theo dấu vân tay lỗi (`hash`): trong cửa sổ trượt 60 giây, mỗi lỗi chỉ được gửi tối đa 6
 *   lần. Lần thứ 7 trở đi bị bỏ và cộng vào bộ đếm `dropped`.
 * - Khi lỗi đó lại được phép gửi, bản gửi mang trọng số `dropped + 1`: server cộng trọng số là ra số
 *   lần xảy ra thật, dù chỉ nhận một phần.
 * - Dọn bộ nhớ: tối đa mỗi phút một lần, xoá các dấu vân tay không gặp lại trong 10 phút.
 * - Người gửi đánh số mọi lỗi trên trang (cả lỗi bị lọc), đính kèm danh sách dấu vân tay của các lỗi
 *   đã gửi trước đó (tối đa 15 lỗi đầu tiên), cắt chuỗi thông điệp và tham số ở 1024 ký tự.
 * - Bản gốc không có cách gửi phần `dropped` còn treo khi cơn bão dừng hẳn: lỗi không lặp lại thì số
 *   đó mất khi mục bị dọn. `pending()` ở đây trả về các mục còn treo để gửi tổng kết khi rời trang.
 *
 * Ý tưởng từ ErrorFilter và ErrorPoster của Facebook. Đây là bản viết lại.
 */

export interface FilterOptions {
  perWindow?: number;
  windowMs?: number;
  idleMs?: number;
  now?: () => number;
}

interface Entry {
  dropped: number;
  logged: number[];
  lastAccessed: number;
}

export class ErrorRateFilter {
  readonly perWindow: number;
  readonly windowMs: number;
  readonly idleMs: number;
  private now: () => number;
  private map = new Map<string, Entry>();
  private lastSweep = 0;

  constructor(o: FilterOptions = {}) {
    this.perWindow = o.perWindow ?? 6;
    this.windowMs = o.windowMs ?? 60_000;
    this.idleMs = o.idleMs ?? 10 * 60_000;
    this.now = o.now ?? (() => performance.now());
  }

  private sweep(t: number) {
    if (t <= this.lastSweep + this.windowMs) return;
    const cutoff = t - this.idleMs;
    for (const [k, e] of this.map) if (e.lastAccessed < cutoff) this.map.delete(k);
    this.lastSweep = t;
  }

  /** Trả về trọng số nếu được gửi, `null` nếu phải bỏ. */
  shouldLog(hash: string): number | null {
    const t = this.now();
    this.sweep(t);
    const e = this.map.get(hash);
    if (!e) {
      this.map.set(hash, { dropped: 0, logged: [t], lastAccessed: t });
      return 1;
    }
    e.lastAccessed = t;
    while (e.logged.length && e.logged[0] < t - this.windowMs) e.logged.shift();
    if (e.logged.length < this.perWindow) {
      const w = e.dropped + 1;
      e.dropped = 0;
      e.logged.push(t);
      return w;
    }
    e.dropped++;
    return null;
  }

  pending(): { hash: string; dropped: number }[] {
    return [...this.map].filter(([, e]) => e.dropped > 0).map(([hash, e]) => ({ hash, dropped: e.dropped }));
  }

  get size() {
    return this.map.size;
  }
}

export const MAX_STRING = 1024;
export const MAX_ANCESTORS = 15;

export function truncate(v: unknown, max = MAX_STRING): string {
  const s = String(v);
  return s.length > max ? s.slice(0, max - 3) + '...' : s;
}

/** Gộp cờ: bắt đầu từ danh sách mặc định, cờ `true` thì thêm, cờ `false` thì gỡ. */
export function mergeFlags(own: Record<string, boolean>, defaults: string[] = []): string[] {
  const set = new Set(defaults);
  for (const [k, on] of Object.entries(own)) on ? set.add(k) : set.delete(k);
  return [...set];
}

export interface NormalizedError {
  hash: string;
  name: string;
  messageFormat: string;
  messageParams: unknown[];
  extra?: Record<string, boolean>;
}

export interface ErrorPayload {
  hash: string;
  name: string;
  messageFormat: string;
  messageParams: string[];
  extra: string[];
  ancestors: string[];
  clientWeight: number;
  pagePosition: number;
}

export class ErrorReporter {
  private ancestors: string[] = [];
  private position = 0;
  private filter: ErrorRateFilter;
  private send: (p: ErrorPayload) => void;
  private defaults: { extra?: string[] };

  constructor(filter: ErrorRateFilter, send: (p: ErrorPayload) => void, defaults: { extra?: string[] } = {}) {
    this.filter = filter;
    this.send = send;
    this.defaults = defaults;
  }

  post(err: NormalizedError): boolean {
    this.position++;
    const w = this.filter.shouldLog(err.hash);
    if (w == null) return false;
    const payload: ErrorPayload = {
      hash: err.hash,
      name: err.name,
      messageFormat: truncate(err.messageFormat),
      messageParams: err.messageParams.map((p) => truncate(p)),
      extra: mergeFlags(err.extra ?? {}, this.defaults.extra),
      ancestors: this.ancestors.slice(),
      clientWeight: w,
      pagePosition: this.position,
    };
    if (this.ancestors.length < MAX_ANCESTORS) this.ancestors.push(err.hash);
    this.send(payload);
    return true;
  }
}

/** Dấu vân tay đơn giản cho demo: tên lỗi + thông điệp đã bỏ số + khung đầu của stack. */
export function fingerprint(name: string, messageFormat: string, topFrame = ''): string {
  const s = `${name}|${messageFormat.replace(/\d+/g, '#')}|${topFrame}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
```
:::

## Đi qua code

**`ErrorRateFilter`** nhận `perWindow`, `windowMs`, `idleMs` và `now`. Mặc định giống bản gốc: 6, 60 giây, 10 phút, `performance.now()`. Dùng `performance.now()` chứ không `Date.now()` là đúng: đồng hồ hệ thống có thể bị chỉnh lùi, còn đồng hồ đơn điệu thì không.

**`sweep(t)`** chạy ở đầu mỗi `shouldLog`, nhưng chỉ duyệt `Map` khi đã quá một cửa sổ kể từ lần quét trước. Chi phí quét được trải đều, không có timer chạy nền.

**`shouldLog(hash)`** giữ đúng thứ tự của bản gốc: hash mới thì trọng số 1; hash cũ thì cập nhật lần chạm, bỏ thời điểm hết hạn, rồi quyết định. Mảng `logged` không bao giờ dài quá `perWindow`, nên `shift()` trên nó rẻ.

**`pending()`** là phần thêm. Nó trả các hash còn `dropped > 0`. Gọi nó trong `pagehide` và gửi một bản tổng kết bằng `sendBeacon` là lấy lại được phần đang treo.

**`truncate`** và **`mergeFlags`** chép đúng hành vi gốc: cắt ở `max - 3` rồi thêm ba dấu chấm để tổng độ dài đúng bằng `max`; cờ `true` thêm, cờ `false` gỡ khỏi danh sách mặc định.

**`ErrorReporter.post`** tăng `position` trước khi lọc (nên lỗi bị bỏ vẫn chiếm một số thứ tự), sao chép `ancestors` **trước** khi thêm hash hiện tại (nên một lỗi không là tổ tiên của chính nó), và chỉ thêm hash của lỗi **được gửi**. Lỗi bị lọc không vào danh sách tổ tiên; điều này hợp lý vì server không có bản ghi nào của nó để tra.

**`fingerprint`** chỉ để demo có hash: tên lỗi, thông điệp đã thay số bằng `#`, khung stack đầu, băm FNV-1a. Bản gốc nhận `hash` đã tính sẵn từ lớp chuẩn hoá lỗi; bài này không đọc phần đó.

## Tại sao không làm cách khác?

- **Lấy mẫu ngẫu nhiên (gửi 1%).** Rẻ và công bằng giữa các lỗi, nhưng lỗi hiếm (xảy ra một lần) có 99% khả năng không bao giờ tới server. Giới hạn theo hash thì lỗi hiếm luôn được gửi, lỗi ồn ào bị chặn.
- **Chống trùng hoàn toàn (mỗi hash gửi một lần mỗi trang).** Mất thông tin tần suất và mất các lần xảy ra với ngữ cảnh khác (thông điệp có tham số khác, stack khác ở khung sâu hơn).
- **Bộ đếm và gửi tổng kết định kỳ.** Đúng số liệu nhưng mất chi tiết từng lần xảy ra, và cần timer. Cách của Facebook giữ 6 bản đầy đủ mỗi phút và gộp phần còn lại vào trọng số.
- **Token bucket.** Cho phép bùng một đợt rồi nạp dần, mượt hơn cửa sổ cứng. Với lỗi thì mượt không quan trọng; quan trọng là con số dễ giải thích ("tối đa 6 lần mỗi phút").
- **Giới hạn ở server.** Server vẫn phải nhận request rồi mới vứt; băng thông và pin của client đã tiêu.

## Edge case và cạm bẫy

- **Phần treo cuối cơn bão.** Lỗi xảy ra 50 lần trong 12 giây rồi thôi: 6 bản được gửi với trọng số 1, 44 lần nằm trong `dropped`, không lần nào sau đó để mang chúng đi. Sau 10 phút mục bị dọn và con số mất hẳn. Bảng thống kê thấy 6 thay vì 50. Bản gốc chấp nhận điều này; tôi đoán vì lỗi thật sự ồn ào thường lặp lại đủ lâu để trọng số được gửi.
- **Hash quá thô hoặc quá mịn.** Hash gồm cả số trong thông điệp ("Request 504", "Request 502") thì mỗi mã là một hash riêng, bộ lọc gần như không chặn. Hash bỏ qua stack thì hai bug khác nhau cùng thông điệp chia chung 6 suất.
- **Danh sách tổ tiên chỉ giữ 15 lỗi đầu tiên**, không phải 15 lỗi gần nhất. Trang chạy lâu với lỗi lẻ tẻ thì lỗi thứ 200 vẫn mang tổ tiên từ lúc tải trang. Với câu hỏi "lỗi gốc là gì" thì đó là lựa chọn đúng: lỗi gốc thường ở đầu.
- **`performance.now()` khi tab ngủ.** Trên một số trình duyệt đồng hồ đơn điệu không chạy khi máy ngủ. Tab mở qua đêm có thể thấy "10 phút không chạm" lâu hơn 10 phút thật. Không ảnh hưởng tính đúng, chỉ giữ mục lâu hơn.
- **Cắt chuỗi giữa cặp surrogate.** `substring(0, 1021)` có thể cắt đôi một emoji, để lại một nửa cặp surrogate. Server nhận chuỗi UTF-16 hỏng; nếu nó chuyển sang UTF-8 thì thành ký tự thay thế. Không nguy hiểm, nhưng đáng biết khi so chuỗi.
- **Lỗi trong chính bộ gửi.** Nếu `Banzai.post` ném lỗi thì lỗi đó đi qua `postError` lần nữa. Bộ lọc giới hạn được vòng lặp này ở 6 lần mỗi phút, một tác dụng phụ dễ chịu.

## Dùng trong dự án

Gắn vào `window.onerror` và `unhandledrejection`, gửi bằng `sendBeacon`, và gửi phần treo khi rời trang:

```ts
import { ErrorRateFilter, ErrorReporter, fingerprint } from './errorSampler';

const filter = new ErrorRateFilter();
const reporter = new ErrorReporter(filter, (p) => navigator.sendBeacon('/log/js-error', JSON.stringify(p)));

function report(e: Error) {
  const top = e.stack?.split('\n')[1]?.trim() ?? '';
  reporter.post({ hash: fingerprint(e.name, e.message, top), name: e.name, messageFormat: e.message, messageParams: [] });
}
window.addEventListener('error', (ev) => ev.error && report(ev.error));
window.addEventListener('unhandledrejection', (ev) => ev.reason instanceof Error && report(ev.reason));
window.addEventListener('pagehide', () => {
  const left = filter.pending();
  if (left.length) navigator.sendBeacon('/log/js-error-dropped', JSON.stringify(left));
});
```

Phía server, mọi phép đếm số lần xảy ra dùng `SUM(clientWeight)` cộng tổng `dropped` của bản tổng kết.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { ErrorRateFilter, ErrorReporter, mergeFlags, truncate, type ErrorPayload } from './errorSampler';

function clock() {
  let t = 0;
  return { now: () => t, tick: (ms: number) => (t += ms) };
}

describe('ErrorRateFilter', () => {
  it('cho 6 lần mỗi cửa sổ rồi bỏ', () => {
    const c = clock();
    const f = new ErrorRateFilter({ now: c.now });
    const r = Array.from({ length: 8 }, () => (c.tick(100), f.shouldLog('a')));
    expect(r).toEqual([1, 1, 1, 1, 1, 1, null, null]);
  });

  it('lần gửi kế mang trọng số dropped + 1', () => {
    const c = clock();
    const f = new ErrorRateFilter({ now: c.now });
    for (let i = 0; i < 50; i++) (c.tick(100), f.shouldLog('a'));
    expect(f.pending()).toEqual([{ hash: 'a', dropped: 44 }]);
    c.tick(61_000);
    expect(f.shouldLog('a')).toBe(45);
    expect(f.pending()).toEqual([]);
  });

  it('cửa sổ trượt, không theo phút cố định', () => {
    const c = clock();
    const f = new ErrorRateFilter({ now: c.now });
    c.tick(59_000);
    for (let i = 0; i < 6; i++) f.shouldLog('a');
    c.tick(2_000);
    expect(f.shouldLog('a')).toBeNull();
  });

  it('dọn hash không chạm trong 10 phút', () => {
    const c = clock();
    const f = new ErrorRateFilter({ now: c.now });
    f.shouldLog('a');
    c.tick(11 * 60_000);
    f.shouldLog('b');
    expect(f.size).toBe(1);
  });
});

describe('ErrorReporter', () => {
  it('đếm vị trí cả lỗi bị lọc, tổ tiên không gồm chính nó', () => {
    const c = clock();
    const sent: ErrorPayload[] = [];
    const rep = new ErrorReporter(new ErrorRateFilter({ now: c.now, perWindow: 1 }), (p) => sent.push(p));
    const e = (hash: string) => ({ hash, name: 'E', messageFormat: 'x', messageParams: [] });
    rep.post(e('a'));
    rep.post(e('a'));
    rep.post(e('b'));
    expect(sent.map((p) => [p.hash, p.pagePosition, p.ancestors])).toEqual([
      ['a', 1, []],
      ['b', 3, ['a']],
    ]);
  });

  it('cắt chuỗi và gộp cờ như bản gốc', () => {
    expect(truncate('x'.repeat(2000))).toHaveLength(1024);
    expect(truncate('x'.repeat(2000)).endsWith('...')).toBe(true);
    expect(mergeFlags({ b: true, a: false }, ['a', 'c'])).toEqual(['c', 'b']);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Sentry** có `sampleRate` (lấy mẫu ngẫu nhiên theo tỉ lệ) và tích hợp `Dedupe` (bỏ lỗi trùng liên tiếp); giới hạn theo tốc độ nằm ở phía server và quota của dự án. Không có trọng số bù ở client.
- **Datadog RUM** và **New Relic Browser** lấy mẫu theo phiên: một phiên được chọn thì gửi mọi thứ, không thì không gửi gì.
- **OpenTelemetry** có đặc tả lấy mẫu theo xác suất ghi ngưỡng lấy mẫu vào `tracestate` (khoá `th` trong mục `ot`) để backend nhân ngược ra số lượng thật, cùng ý tưởng với trọng số.
- **`ReportingObserver`** và **Reporting API** (`Report-To`, `report-uri`) cho trình duyệt tự gửi báo cáo (vi phạm CSP, API sắp bị bỏ, can thiệp của trình duyệt) theo lô.
- **`navigator.sendBeacon`** gửi được cả khi trang đang đóng, hợp cho bản tổng kết phần treo.
- Trong series: [#125 chặn bão log](/blogs/facebook-log-suppressor), [#7 Banzai gom log theo lô](/blogs/facebook-batch-logger), [#6 ErrorGuard](/blogs/facebook-error-guard), [#66 lấy mẫu trace có seed](/blogs/facebook-seeded-prng-sampling).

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
- **#255 Lọc lỗi theo cửa sổ và gắn trọng số** (bài này)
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




