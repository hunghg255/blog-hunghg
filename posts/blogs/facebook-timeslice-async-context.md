---
title: 'Học từ Facebook #179: TimeSlice, biết callback bất đồng bộ này sinh ra từ cú click nào'
description: 'Một lỗi trong setTimeout hay một đoạn chậm trong then của promise thường mất dấu nguồn gốc: stack trace chỉ còn vòng lặp sự kiện. TimeSlice của Facebook bọc mọi callback lúc đăng ký, nhớ ngữ cảnh đang chạy lúc đó, và khi callback chạy thì biết nó thuộc chuỗi nào, đây là lần chạy thứ mấy, và chuỗi đó có chỉ gồm các bước tiếp nối hay không. Ngữ cảnh gốc được ghi vào một buffer vòng và mở cho observer theo thứ tự. Bài này đọc nó. Rồi viết lại.'
date: '2026-12-14T06:30'
series: facebook
seriesOrder: 179
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-timeslice-async-context.png
tags: ['facebook', 'async', 'performance', 'tracing', 'javascript']
---

Người dùng bấm Thích. Trình xử lý click gọi `setTimeout` để gom các lượt bấm, trong timeout có một `fetch`, trong `then` của fetch có một đoạn tính layout chạy mất 180ms. Công cụ đo thấy một tác vụ dài 180ms, nhưng stack của nó bắt đầu từ vòng lặp sự kiện, không có gì nói nó là hệ quả của cú bấm Thích. Lỗi cũng vậy: một lỗi ném ra trong `then` có stack trace kết thúc ở `processTicksAndRejections` hoặc tương đương.

Node.js giải quyết việc này bằng `AsyncLocalStorage`. Trình duyệt chưa có cơ chế chuẩn tương đương (đề xuất `AsyncContext` của TC39 vẫn đang trong quá trình chuẩn hoá). Facebook tự làm, trong module `TimeSliceImpl`: mỗi callback được bọc lúc **đăng ký**, và khi chạy nó biết ai đã đăng ký nó. Bài này đọc module đó, rồi viết lại phần lõi.

> [!TIP]
> **Tóm tắt**
> - `TimeSlice.guard(fn, name, options)` trả về một hàm bọc. Lúc gọi `guard`, nếu đang ở trong một ngữ cảnh, ngữ cảnh đó được nhớ làm cha.
> - Mỗi lần hàm bọc chạy, một ngữ cảnh mới được đẩy lên ngăn xếp: `contextID`, `name`, `isRoot` (không nằm trong ngữ cảnh nào khác), `executionNumber` (lần chạy thứ mấy của cùng một guard), và `indirectParentID`: id của **ngữ cảnh gốc** đã sinh ra chuỗi.
> - Kiểu lan truyền `CONTINUATION` (ví dụ `then`) khác `EXECUTION` (một tác vụ mới). `isEdgeContinuation` đúng khi chuỗi từ gốc tới đây chỉ gồm các bước tiếp nối.
> - Ngữ cảnh gốc chạy trong `ErrorGuard` và được ghi vào một buffer vòng (mặc định 5000). Observer đăng ký theo thứ tự và nhận các móc "đã tạo", "trước khi chạy", "sau khi chạy", "đã xong".
> - Hàm bọc được đánh dấu bằng một khoá ngẫu nhiên, nên bọc hai lần trả về chính nó.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/time-slice" title="Demo time-slice" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/time-slice" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/timeSlice.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/timeSlice.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "Bấm Thích". Log in ra ngăn xếp tên ở ba chỗ: trong click (`click: Thích`), trong một hàm con gọi đồng bộ (`click: Thích › tính layout`), và trong `setTimeout` 100ms (`setTimeout 100`, chỉ một tầng vì lúc đó ngăn xếp đã trống). Bảng bên dưới cho thấy timeout và `then` được ghi là ngữ cảnh gốc riêng nhưng có cột "sinh ra từ" trỏ về id của cú click, và chỉ dòng `then` có dấu "tiếp nối". "Tự làm mới 3 lần" chạy một `setInterval` ba lần, log in số lần chạy 0, 1, 2. "Callback lỗi" ném lỗi trong ngữ cảnh gốc: lỗi được báo vào log và bị nuốt, trang không vỡ. Bật observer để thấy các móc trước và sau được gọi quanh mỗi ngữ cảnh.

## Facebook làm thế nào?

### Bọc lúc đăng ký

Phần đầu của `guard` chạy ngay lúc bọc, không phải lúc callback chạy:

```js
// (rút gọn)
guard(fn, name, options) {
  const meta = toMeta(options);       // propagationType → isContinuation, extendsExecution
  if (fn[KEY]) return fn;             // đã bọc rồi
  let parent;
  insideSlice && (parent = top());    // ngữ cảnh đang chạy lúc đăng ký
  let executions = 0;
  ...
}
```

`KEY` là chuỗi `"key" + Math.random()` tạo một lần khi module tải, gắn lên hàm bọc. Nhờ vậy các thư viện bọc chồng nhau (một hàm qua cả trình gom sự kiện lẫn trình hẹn giờ) không tạo hai tầng ngữ cảnh.

Có một tuỳ chọn lấy mẫu: nếu `registerCallStack` bật và trúng tỉ lệ `deferred_stack_trace_rate`, `guard` tạo `new Error("deferred execution source")` ngay lúc đăng ký. Stack của lỗi đó là stack **nơi đăng ký callback**, thứ bị mất khi callback chạy sau. Nếu callback ném lỗi, `ErrorGuard` (bài [#6](/blogs/facebook-error-guard)) đính kèm stack này.

### Chạy

```js
// (rút gọn)
const wrapped = function (...args) {
  const ctx = { contextID: nextId++, name, isRoot: !insideSlice, executionNumber: executions++, meta, absBeginTimeMs: now() };
  pushAndNotify(ctx);
  if (parent != null) {
    const isCont = !!meta.isContinuation;
    if (parent.isRoot) { ctx.indirectParentID = parent.contextID; ctx.isEdgeContinuation = isCont; }
    else { ctx.indirectParentID = parent.indirectParentID; ctx.isEdgeContinuation = !!(isCont && parent.isEdgeContinuation); }
  }
  insideSlice = true;
  try {
    if (!ctx.isRoot || isWorker) return fn.apply(this, args);
    return ErrorGuard.applyWithGuard(fn, this, args, { name: 'TimeSlice: ' + name, deferredSource });
  } finally { /* ghi lại, bật ngăn xếp */ }
};
```

Ba điểm:

- `indirectParentID` không phải cha trực tiếp mà là **gốc**. Nếu cha là gốc thì lấy id của cha; nếu không, lấy tiếp `indirectParentID` của cha. Mọi ngữ cảnh trong một chuỗi đều trỏ về cùng một gốc, nên gom theo cú click chỉ cần một phép so sánh.
- `isEdgeContinuation` chỉ đúng khi mọi bước từ gốc tới đây đều là tiếp nối. Chỉ cần một bước là `EXECUTION` (một tác vụ mới, như một `setTimeout` độc lập) là cờ tắt cho cả phần còn lại của chuỗi. Tôi suy luận cờ này dùng để phân biệt "phần tiếp theo của cùng một thao tác" với "tác vụ khác do thao tác đó khởi động".
- Chỉ ngữ cảnh gốc chạy trong `ErrorGuard`. Ngữ cảnh lồng bên trong để lỗi nổi lên, gốc sẽ bắt.

### Ghi lại

Trong `finally`, nếu ngăn xếp trống bất thường thì ghi log "timeslice stack misaligned, not logging the block" và đặt lại trạng thái. Nếu không, ghi thời điểm kết thúc, và nếu ngữ cảnh là gốc thì đẩy một bản ghi vào `IntervalTrackingBoundedBuffer`:

```js
// (rút gọn)
if (ctx.isRoot) buffer.pushElement({ begin, end, id: ctx.contextID, indirectParentID, representsExecution: true, isEdgeContinuation: parent && ctx.isEdgeContinuation, guard: name, ...meta });
```

Kích thước buffer lấy từ `Env.timesliceBufferSize`, mặc định 5000. Chỉ gốc được ghi, vì ngữ cảnh lồng chạy trọn trong thời gian của gốc; ghi chúng chỉ thêm dữ liệu trùng.

### Observer

Các module khác (đo hiệu năng, gán chi phí CPU cho thao tác) đăng ký observer với bốn móc: `onNewContextCreated` lúc `guard` được gọi, `onBeforeContextStarted` và `onAfterContextStarted` quanh lúc đẩy lên ngăn xếp, `onAfterContextEnded` khi xong. Mỗi observer có `getBeforeID()` và `getAfterID()`, và danh sách được giữ sắp theo hai số đó, để observer A luôn chạy trước observer B ở phần "trước" và theo thứ tự riêng ở phần "sau". Giá trị một móc trả về được giữ lại và đưa cho các móc sau của cùng observer, giống cách `async_hooks` của Node cho phép gắn dữ liệu vào một tài nguyên.

### Được gắn vào đâu

Cuối module là một dòng quan trọng:

```js
// (rút gọn)
wrapFunction.setWrapper((fn, name) => TimeSlice.guard(fn, name, { registerCallStack: true }), 'entry');
```

`wrapFunction` là điểm bọc chung của Facebook cho trình nghe sự kiện, hẹn giờ và các điểm vào khác. Đặt `TimeSlice.guard` làm trình bọc "entry" nghĩa là hầu hết callback đi qua TimeSlice mà code ứng dụng không phải gọi `guard` thủ công. Ngoài ra có `getGuardedContinuation(name)` để tạo một hàm tiếp nối dùng ngay, và `getReusableContinuation` cho trường hợp một tiếp nối được gọi nhiều lần.

## Bên trong: ngăn xếp đồng bộ, cha bất đồng bộ

TimeSlice dựa trên một quan sát đơn giản: JavaScript chạy từng tác vụ một. Trong lúc một callback chạy, mọi thứ nó gọi đồng bộ nằm trên cùng một ngăn xếp, nên một mảng `stack` toàn cục là đủ để biết "đang ở đâu". Phần bất đồng bộ được xử lý bằng cách **chụp** đỉnh ngăn xếp lúc đăng ký và mang nó theo trong closure của hàm bọc.

Cái giá: mọi đường vào bất đồng bộ phải đi qua `guard`. Một callback đăng ký qua API không được bọc (một thư viện tự gọi `requestAnimationFrame`, một `MutationObserver`) làm đứt chuỗi: nó chạy như một gốc mới, không có cha. Đây là lý do Facebook gắn TimeSlice vào `wrapFunction` thay vì để từng nơi tự gọi.

`await` là trường hợp khó hơn. Phần sau `await` là một microtask do engine tạo, không đi qua hàm nào của ứng dụng, nên không bọc được. Code Facebook đọc được chủ yếu là code đã qua Babel, nơi `async/await` có thể được biến thành generator và promise. Tôi không kiểm tra được họ có bọc promise toàn cục hay không; bản viết lại không thử, và để `then` đi qua `continuation()` một cách thủ công.

## Viết lại

::: spoiler `src/lib/timeSlice.ts`: guard, ngăn xếp ngữ cảnh, id gốc, buffer vòng, observer theo thứ tự

```ts
/**
 * Viết lại ý tưởng của `TimeSliceImpl` (facebook.com): gắn ngữ cảnh cho callback bất đồng bộ.
 * - `guard(fn, name)` bọc callback lúc ĐĂNG KÝ, nhớ ngữ cảnh đang chạy lúc đó (cha);
 * - lúc callback CHẠY: đẩy một ngữ cảnh mới lên ngăn xếp, ghi id gốc (ngữ cảnh gốc đã sinh ra chuỗi này),
 *   số lần chạy (một guard có thể chạy nhiều lần, như setInterval), rồi bật ra khi xong;
 * - ngữ cảnh gốc (không nằm trong ngữ cảnh nào khác) được ghi vào một buffer vòng có giới hạn;
 * - observer đăng ký theo thứ tự, nhận báo trước và sau mỗi ngữ cảnh (như async_hooks của Node).
 */

export interface SliceContext {
  id: number;
  name: string;
  isRoot: boolean;
  executionNumber: number;
  /** Id của ngữ cảnh gốc đã (trực tiếp hoặc gián tiếp) đăng ký callback này. */
  rootId?: number;
  /** Chuỗi chỉ gồm các bước "tiếp nối" kể từ gốc (ví dụ then của promise), không có bước "thực thi" mới nào xen vào. */
  isEdgeContinuation?: boolean;
  begin: number;
}

export interface SliceRecord {
  id: number;
  name: string;
  begin: number;
  end: number;
  rootId?: number;
  isEdgeContinuation?: boolean;
}

export interface SliceObserver {
  /** Thứ tự gọi: số nhỏ trước. */
  order: number;
  created?(parent: SliceContext | null, name: string): unknown;
  before?(ctx: SliceContext, createdToken: unknown): unknown;
  after?(ctx: SliceContext, createdToken: unknown, beforeToken: unknown): void;
}

export interface GuardOptions {
  continuation?: boolean;
}

export interface TimeSlice {
  guard<A extends unknown[], R>(fn: (...args: A) => R, name: string, opts?: GuardOptions): (...args: A) => R | undefined;
  getContext(): SliceContext | null;
  nameStack(): string[];
  addObserver(o: SliceObserver): () => void;
  records(): SliceRecord[];
  /** Hàm tiếp nối: gọi `cont(fn)` sau này thì fn chạy trong ngữ cảnh con của nơi tạo `cont`. */
  continuation(name: string): <R>(fn: () => R) => R | undefined;
}

const GUARDED = Symbol('guarded');

export function createTimeSlice(opts: { now?: () => number; bufferSize?: number; onError?: (err: unknown, name: string) => void } = {}): TimeSlice {
  const now = opts.now ?? (() => performance.now());
  const capacity = opts.bufferSize ?? 5000;
  const buffer: SliceRecord[] = [];
  const stack: SliceContext[] = [];
  const observers: SliceObserver[] = [];
  let nextId = 1;

  const current = () => (stack.length ? stack[stack.length - 1] : null);

  function guard<A extends unknown[], R>(fn: (...args: A) => R, name: string, g: GuardOptions = {}): (...args: A) => R | undefined {
    if ((fn as unknown as Record<symbol, boolean>)[GUARDED]) return fn;
    const parent = current();
    const createdTokens = observers.map((o) => o.created?.(parent, name));
    const obs = observers.slice();
    let executions = 0;

    const wrapped = function (this: unknown, ...args: A): R | undefined {
      const ctx: SliceContext = { id: nextId++, name, isRoot: stack.length === 0, executionNumber: executions++, begin: now() };
      if (parent) {
        ctx.rootId = parent.isRoot ? parent.id : parent.rootId;
        ctx.isEdgeContinuation = parent.isRoot ? !!g.continuation : !!(g.continuation && parent.isEdgeContinuation);
      }
      const beforeTokens = obs.map((o, i) => o.before?.(ctx, createdTokens[i]));
      stack.push(ctx);
      try {
        if (!ctx.isRoot) return fn.apply(this, args);
        try {
          return fn.apply(this, args);
        } catch (err) {
          // Ở ngữ cảnh gốc, lỗi được báo rồi nuốt, như ErrorGuard của bản gốc. Không có onError thì ném tiếp.
          if (!opts.onError) throw err;
          opts.onError(err, name);
          return undefined;
        }
      } finally {
        const top = stack.pop();
        if (top !== ctx) stack.length = 0; // ngăn xếp lệch: bỏ hết thay vì ghi sai
        obs.forEach((o, i) => o.after?.(ctx, createdTokens[i], beforeTokens[i]));
        if (ctx.isRoot) {
          const rec: SliceRecord = { id: ctx.id, name, begin: ctx.begin, end: now() };
          if (parent) Object.assign(rec, { rootId: ctx.rootId, isEdgeContinuation: ctx.isEdgeContinuation });
          buffer.push(rec);
        }
        if (buffer.length > capacity) buffer.splice(0, buffer.length - capacity);
      }
    };
    (wrapped as unknown as Record<symbol, boolean>)[GUARDED] = true;
    return wrapped;
  }

  return {
    guard,
    getContext: current,
    nameStack: () => stack.map((c) => c.name),
    addObserver(o) {
      const i = observers.findIndex((x) => x.order > o.order);
      if (i === -1) observers.push(o);
      else observers.splice(i, 0, o);
      return () => {
        const j = observers.indexOf(o);
        if (j !== -1) observers.splice(j, 1);
      };
    },
    records: () => buffer.slice(),
    continuation(name) {
      const run = guard(<R>(f: () => R) => f(), name, { continuation: true });
      return run as <R>(fn: () => R) => R | undefined;
    },
  };
}
```

:::

## Đi qua code

- `createTimeSlice({ now, bufferSize, onError })` thay cho module toàn cục, tiện cho test và cho trang có nhiều ứng dụng nhúng.
- `guard` kiểm tra `GUARDED` (một `Symbol` thay cho khoá chuỗi ngẫu nhiên), chụp `parent = current()`, gọi `created` của từng observer và giữ bản sao danh sách observer lúc đó.
- Trong hàm bọc: `isRoot` là `stack.length === 0` tại lúc chạy, tương đương cờ `insideSlice` của bản gốc. `rootId` và `isEdgeContinuation` tính đúng như bản gốc.
- Lỗi ở gốc: có `onError` thì báo và trả `undefined`; không có thì ném tiếp. Bản gốc luôn dùng `ErrorGuard`; bản viết lại không muốn nuốt lỗi khi chưa ai lắng nghe.
- `finally` bật ngăn xếp. Nếu phần tử bật ra không phải ngữ cảnh vừa đẩy, ngăn xếp được xoá hẳn thay vì để lệch mãi.
- Bản ghi chỉ cho ngữ cảnh gốc, buffer cắt đầu khi vượt sức chứa.
- `addObserver` chèn theo `order` và trả về hàm gỡ. Bản gốc có hai thứ tự riêng cho trước và sau; một số là đủ cho phần lớn trường hợp.
- `continuation(name)` là `getGuardedContinuation`: trả về một hàm `cont(fn)` chạy `fn` trong ngữ cảnh con, với cờ tiếp nối.

## Tại sao không làm cách khác?

**Zone.js.** Angular dùng Zone.js để vá mọi API bất đồng bộ của trình duyệt (`setTimeout`, `Promise`, `addEventListener`…) và mang theo "zone" hiện tại. Đầy đủ hơn nhiều, nhưng vá toàn cục có chi phí và rủi ro tương thích, và không bắt được `await` gốc nếu không hạ cấp code. TimeSlice chọn chỉ bọc ở các điểm vào mà ứng dụng kiểm soát.

**Truyền ngữ cảnh bằng tham số.** Rõ ràng và không có phép thuật, nhưng phải sửa mọi chữ ký hàm trên đường đi, kể cả trong thư viện.

**Đọc stack trace.** `new Error().stack` chỉ thấy phần đồng bộ. DevTools có "async stack trace" nhưng chỉ khi đang mở công cụ, không dùng được cho đo đạc ở người dùng thật.

**Long Animation Frames API.** Cho biết tác vụ dài và script nào chạy trong đó (kèm `invoker`, ví dụ `TimerHandler:setTimeout`), nhưng không nối tác vụ đó với thao tác người dùng đã gây ra nó. Hai cách bổ sung cho nhau.

## Edge case và cạm bẫy

- **Callback không được bọc làm đứt chuỗi.** Triệu chứng: một ngữ cảnh gốc không có `rootId` dù bạn biết nó sinh ra từ một cú click.
- **Bọc ở sai chỗ.** `guard` phải được gọi **lúc đăng ký**, trong ngữ cảnh cha. Bọc trước rồi mới đăng ký sau, ở một nơi khác, thì cha là ngữ cảnh lúc bọc.
- **Interval chạy nhiều lần.** Cùng một hàm bọc, `executionNumber` tăng mỗi lần. Các lần sau vẫn trỏ về gốc ban đầu, kể cả khi đã chạy hàng giờ sau đó. Nếu điều đó gây nhiễu, tạo `guard` mới cho mỗi lần.
- **Ngăn xếp lệch.** Xảy ra khi một hàm bọc bị gọi lại đệ quy qua một đường bất thường hoặc khi có lỗi trong observer. Bản gốc và bản viết lại đều đặt lại trạng thái thay vì ghi số sai.
- **Observer chậm.** Móc chạy quanh **mọi** callback. Một observer làm việc nặng làm chậm cả trang.
- **Lỗi bị nuốt.** Ở gốc, lỗi được báo rồi nuốt. Code nào trông chờ lỗi nổi lên `window.onerror` sẽ không thấy nó.

## Dùng trong dự án

```ts
import { createTimeSlice } from './timeSlice';

export const ts = createTimeSlice({ onError: (err, name) => reportError({ err, where: name }) });

// Bọc ở điểm vào: một lần cho cả ứng dụng
export function on<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) {
  el.addEventListener(type, ts.guard(fn, `${type}: ${el.dataset.action ?? el.tagName}`));
}
export const later = (fn: () => void, ms: number, name = 'timeout') => setTimeout(ts.guard(fn, name), ms);

// Gom thời gian theo thao tác gốc
export function costByInteraction() {
  const byRoot = new Map<number, number>();
  for (const r of ts.records()) {
    const key = r.rootId ?? r.id;
    byRoot.set(key, (byRoot.get(key) ?? 0) + (r.end - r.begin));
  }
  return byRoot;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createTimeSlice } from './timeSlice';

describe('timeSlice', () => {
  it('ngữ cảnh lồng và id gốc qua lời gọi trễ', () => {
    let t = 0;
    const ts = createTimeSlice({ now: () => (t += 10) });
    let later: (() => void) | undefined;
    const click = ts.guard(() => {
      ts.guard(() => expect(ts.nameStack()).toEqual(['click', 'inner']), 'inner')();
      later = ts.guard(() => {
        expect(ts.getContext()?.isRoot).toBe(true);
      }, 'timeout');
    }, 'click');
    click();
    later!();
    const [a, b] = ts.records();
    expect(a.name).toBe('click');
    expect(b).toMatchObject({ name: 'timeout', rootId: a.id, isEdgeContinuation: false });
  });

  it('chuỗi tiếp nối và số lần chạy', () => {
    const ts = createTimeSlice();
    let cont: ReturnType<typeof ts.continuation> | undefined;
    let tick: (() => void) | undefined;
    ts.guard(() => {
      cont = ts.continuation('then');
      tick = ts.guard(() => ts.getContext()!.executionNumber, 'interval');
    }, 'root')();
    cont!(() => 1);
    expect(ts.records()[1].isEdgeContinuation).toBe(true);
    expect([tick!(), tick!(), tick!()]).toEqual([0, 1, 2]);
  });

  it('bọc hai lần trả về chính nó, lỗi ở gốc được báo', () => {
    const errors: string[] = [];
    const ts = createTimeSlice({ onError: (_e, name) => errors.push(name) });
    const g = ts.guard(() => {
      throw new Error('x');
    }, 'boom');
    expect(ts.guard(g, 'again')).toBe(g);
    expect(g()).toBeUndefined();
    expect(errors).toEqual(['boom']);
    expect(ts.getContext()).toBeNull();
  });

  it('observer theo thứ tự', () => {
    const ts = createTimeSlice();
    const seen: string[] = [];
    ts.addObserver({ order: 2, before: () => seen.push('b') });
    ts.addObserver({ order: 1, before: () => seen.push('a') });
    ts.guard(() => {}, 'x')();
    expect(seen).toEqual(['a', 'b']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Đề xuất TC39 `AsyncContext`**: `AsyncContext.Variable` và `AsyncContext.Snapshot` sẽ mang giá trị qua `await`, `then` và các API hẹn giờ một cách chuẩn, đúng thứ TimeSlice làm bằng tay.
- **Node.js `AsyncLocalStorage` và `async_hooks`**: cùng mô hình "tạo, trước, sau, huỷ" cho mỗi tài nguyên bất đồng bộ.
- **Zone.js**: vá toàn cục để mang zone qua mọi API bất đồng bộ.
- **Long Animation Frames API** và **Event Timing**: đo tác vụ dài và độ trễ thao tác ở phía trình duyệt; cần thêm ngữ cảnh như TimeSlice để biết thao tác nào gây ra tác vụ nào.
- Trong series: [#6 ErrorGuard, bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard), [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer), [#171 Đo độ trễ một cú click](/blogs/facebook-event-latency-profiler), [#78 setImmediate bằng postMessage](/blogs/facebook-setimmediate-mouse-batching).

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
- **#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ** (bài này)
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




