---
title: 'Học từ Facebook #222: Tham chiếu tới module chưa tải, chờ hay tải ngay, và giữ mức ưu tiên của cú bấm'
description: 'requireDeferred("X") của facebook.com trả về một tham chiếu tới module có thể chưa tải. RequireDeferredReference có ba cách dùng: chờ module xuất hiện mà không tự tải, tải ngay và gọi lại đúng một lần, hoặc gọi đồng bộ nếu đã có và giữ mức ưu tiên của bộ lập lịch nếu phải chờ. Bài này đọc nó, chỉ ra chỗ huỷ không dừng việc tải, rồi viết lại với hệ module giả để test.'
date: '2026-12-15T12:40'
series: facebook
seriesOrder: 222
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-deferred-module-priority.png
tags: ['facebook', 'code-splitting', 'lazy-loading', 'scheduler', 'javascript']
---

Một nút "Thêm emoji" không cần code của bảng emoji cho tới khi được bấm. Tách code ra thì dễ; khó là những câu hỏi đi kèm. Khi người dùng bấm mà code chưa về thì sao? Nếu code đã có sẵn thì có nên chờ một lượt không? Và khi code về sau 300 ms, phần cập nhật giao diện đó nên chạy với mức ưu tiên nào: của cú bấm, hay của một tác vụ nền?

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `requireDeferred('X')` trả về một `RequireDeferredReference`. Module `requireDeferred` giữ đúng một tham chiếu cho mỗi id; bản thân lớp tham chiếu trả lời các câu hỏi trên bằng ba hàm khác nhau.

> [!TIP]
> **Tóm tắt**
> - `getModuleIfRequireable()`: module đã có thì trả về ngay, không thì `null`.
> - `onReady(cb)`: **không** tự tải; chỉ chờ module được định nghĩa, và luôn gọi `cb` bất đồng bộ (qua Promise), kể cả khi module đã có.
> - `loadImmediately(cb)`: vừa nhờ `Bootloader` tải, vừa nghe "module đã được định nghĩa" (`requireWeak`); bên nào tới trước thì gọi `cb`, đúng một lần. Huỷ thì huỷ cả yêu cầu tải.
> - `onReadyImmediately(cb)`: đã có thì gọi `cb` đồng bộ; chưa có thì tải ngay, ghi lại mức ưu tiên hiện tại của bộ lập lịch, và chạy `cb` trong `runWithPriority(mức đó)` khi module về.
> - Huỷ `onReady` hay `onReadyImmediately` chỉ chặn `cb`; việc tải vẫn tiếp tục.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/deferred-module" title="Demo deferred module" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/deferred-module" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/deferredModule.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/deferredModule.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một module `EmojiPicker` tải mất 0,8 giây. Bấm "onReady" rồi đợi: không có gì xảy ra, ô "Số lần tải" vẫn là 0. Bấm "Trang tự tải module" (giống một giai đoạn sau của trang tự tải nó): sau 0,8 giây, `onReady` chạy. Bấm "Làm lại", chọn mức "UserBlocking", rồi bấm "onReadyImmediately": việc tải bắt đầu ngay, và khi chạy, log ghi mức ưu tiên lúc chạy là UserBlocking, dù lúc đó cú bấm đã qua lâu. Bấm "onReadyImmediately" lần nữa khi module đã có: log ghi "(đồng bộ)". Bấm rồi "Huỷ hết" ngay: hàm không chạy, nhưng "Số lần tải" vẫn tăng.

## Facebook làm thế nào?

```js
// requireDeferred (rút gọn): một tham chiếu cho mỗi id
const refs = {};
function requireDeferred(id) {
  return refs[id] || (refs[id] = new RequireDeferredReference(id));
}
```

```js
// RequireDeferredReference (rút gọn, bỏ phần ghi thời gian InteractionTracingMetrics)
class RequireDeferredReference {
  constructor(id) { this.$1 = id; }
  __setRef(ref) { this.$2 = ref; return this; }     // ai yêu cầu, ghi vào lý do tải
  preload() {}                                      // không làm gì
  getModuleIfRequireable() { return ifRequireable(this.$1, (m) => m); }

  load() {                                          // chỉ chờ, không tải
    return new Promise((resolve) => requireWeak(this.$1, resolve));
  }

  onReady(cb) {
    let removed = false;
    const ready = this.getModuleIfRequireable();
    const p = ready != null ? Promise.resolve(ready) : this.load();
    promiseDone(p, (...args) => { removed || cb(...args); });
    return { remove() { removed = true; } };
  }

  loadImmediately(cb) {
    let called = false, removed = false;
    const once = (m) => { if (called || removed) return; called = true; cb(m); };
    const req = Bootloader.loadModules([this.$1], once, this.$2 ?? 'RequireDeferredReference.loadImmediately()');
    requireWeak(this.$1, once);
    return { remove() { if (!removed) { removed = true; req.remove(); } } };
  }

  onReadyImmediately(cb) {
    let removed = false;
    const ready = this.getModuleIfRequireable();
    if (ready != null) cb(ready);                   // đồng bộ
    else if (Scheduler /* cr:696703 */) {
      const level = Scheduler.getCurrentPriorityLevel();
      this.loadImmediately((...args) => Scheduler.runWithPriority(level, () => { removed || cb(...args); }));
    } else this.loadImmediately((...args) => { removed || cb(...args); });
    return { remove() { removed = true; } };        // không gọi req.remove()
  }
}
```

`cr:696703` là một module điều kiện (thay được theo bản build). Dump không cho biết nó trỏ tới đâu; nó có `getCurrentPriorityLevel` và `runWithPriority`, nên tôi đoán là bộ lập lịch kiểu Scheduler của React (các bài khác trong series gặp nó dưới tên `JSScheduler`).

## Bên trong: chờ, tải, và mức ưu tiên

**Một tham chiếu, không phải một Promise.** `requireDeferred` trả về object ngay, đồng bộ, và lưu lại theo id. Component có thể giữ nó ở cấp module (`const Picker = requireDeferred('EmojiPicker')`), truyền đi, so sánh bằng `===`. Promise thì phải chọn lúc tạo: tạo là bắt đầu tải, hoặc không. Tham chiếu để người dùng quyết định lúc gọi hàm.

**`onReady` không tải.** `load()` chỉ đăng ký `requireWeak`: gọi lại khi module được định nghĩa, bằng bất cứ đường nào. Tôi đoán module dùng `requireDeferred` thường đã được máy chủ xếp vào một giai đoạn tải sau của trang (Bootloader có các mức như vậy), nên `onReady` chỉ cần chờ. Hệ quả: nếu không ai tải module, `onReady` không bao giờ chạy. Đó là lý do có `loadImmediately`.

**`onReady` luôn bất đồng bộ.** Kể cả khi module đã có, `cb` chạy trong một microtask sau. Nhờ vậy code gọi luôn thấy cùng một thứ tự (dòng sau `onReady` chạy trước `cb`), không phụ thuộc module đã có hay chưa. Đây là quy tắc "đừng để hàm gọi lại lúc đồng bộ lúc không" mà nhiều người gọi là tránh Zalgo.

**`onReadyImmediately` cố ý phá quy tắc đó.** Khi người dùng bấm và code đã có, chờ thêm một microtask chẳng có lợi gì; gọi đồng bộ cho phép cập nhật giao diện ngay trong cùng sự kiện. Tên hàm có chữ `Immediately` để người gọi biết.

**Giữ mức ưu tiên.** Bộ lập lịch kiểu React chạy việc theo mức ưu tiên hiện tại: trong một trình xử lý sự kiện bấm, mức là cao (UserBlocking hoặc Immediate). Khi code về sau 300 ms, callback của `Bootloader` chạy trong một ngữ cảnh khác, mặc định là Normal. Nếu `cb` gọi `setState` ở đó, cập nhật có thể bị xếp sau các việc nền. `onReadyImmediately` ghi lại mức lúc gọi và bọc `cb` trong `runWithPriority(level)`, để cập nhật do cú bấm gây ra vẫn được đối xử như cú bấm.

**Hai đường cùng chạy, gọi một lần.** `loadImmediately` vừa nhờ `Bootloader.loadModules`, vừa nghe `requireWeak`. Tôi đoán lý do là module có thể được định nghĩa bằng đường khác trước khi yêu cầu này xong (một gói khác chứa nó, hoặc một yêu cầu khác đã tải), và nghe `requireWeak` giúp không phải chờ thừa. Cờ `called` bảo đảm `cb` chỉ chạy một lần.

## Viết lại

::: spoiler `src/lib/deferredModule.ts`: tham chiếu module chưa tải, bộ lập lịch tối giản và hệ module giả

```ts /**
 * Viết lại ý tưởng của `RequireDeferredReference` (facebook.com, thứ đứng sau `requireDeferred('X')`):
 * một THAM CHIẾU tới module có thể chưa tải.
 * - `getModuleIfRequireable()`: có sẵn thì trả về ngay, không thì null;
 * - `onReady(cb)`: luôn gọi `cb` bất đồng bộ (qua Promise), kể cả khi module đã có; KHÔNG tự tải, chỉ chờ
 *   module được định nghĩa (tôi đoán file của nó đã được xếp tải ở một giai đoạn sau của trang);
 * - `onReadyImmediately(cb)`: module đã có thì gọi `cb` NGAY trong cùng lượt; chưa có thì tải NGAY, và khi tải
 *   xong thì chạy `cb` dưới ĐỘ ƯU TIÊN của bộ lập lịch lúc gọi (`getCurrentPriorityLevel` rồi
 *   `runWithPriority`), để một cú bấm của người dùng không bị hạ xuống ưu tiên thường chỉ vì phải chờ tải;
 * - `loadImmediately(cb)`: vừa nhờ bộ tải tải, vừa nghe "module đã được định nghĩa" từ bất cứ đâu; ai tới
 *   trước thì gọi `cb`, đúng một lần;
 * - mọi hàm đăng ký trả về `{ remove }` để huỷ: huỷ thì `cb` không chạy nữa (nhưng việc tải vẫn tiếp).
 * Khác bản gốc: hệ module, bộ tải và bộ lập lịch được truyền vào (bản gốc dùng `Bootloader`, `requireWeak` và
 * module điều kiện `cr:696703` có `getCurrentPriorityLevel`/`runWithPriority`); bỏ phần ghi thời gian InteractionTracing.
 */

export interface ModuleSystem {
  /** Module đã được định nghĩa thì trả về, không thì undefined. */
  get(id: string): unknown;
  /** Gọi `cb` khi module được định nghĩa (ngay nếu đã có). */
  whenDefined(id: string, cb: (mod: unknown) => void): void;
  /** Nhờ bộ tải tải file chứa module; trả về hàm huỷ lời nhờ. */
  load(id: string, cb: (mod: unknown) => void): { remove(): void };
}

export const Priority = { Immediate: 1, UserBlocking: 2, Normal: 3, Low: 4, Idle: 5 } as const;
export type PriorityLevel = (typeof Priority)[keyof typeof Priority];

export interface SchedulerLike {
  getCurrentPriorityLevel(): PriorityLevel;
  runWithPriority<T>(level: PriorityLevel, fn: () => T): T;
}

/** Bộ lập lịch tối giản: chỉ nhớ mức ưu tiên đang chạy. */
export function createScheduler(): SchedulerLike {
  let current: PriorityLevel = Priority.Normal;
  return {
    getCurrentPriorityLevel: () => current,
    runWithPriority(level, fn) {
      const prev = current;
      current = level;
      try {
        return fn();
      } finally {
        current = prev;
      }
    },
  };
}

export interface Handle {
  remove(): void;
}

export class DeferredRef<T = unknown> {
  readonly id: string;
  private readonly system: ModuleSystem;
  private readonly scheduler: SchedulerLike | null;

  constructor(id: string, system: ModuleSystem, scheduler: SchedulerLike | null = null) {
    this.id = id;
    this.system = system;
    this.scheduler = scheduler;
  }

  getModuleIfRequireable(): T | null {
    const m = this.system.get(this.id);
    return m === undefined ? null : (m as T);
  }

  load(): Promise<T> {
    return new Promise((resolve) => this.system.whenDefined(this.id, (m) => resolve(m as T)));
  }

  onReady(cb: (mod: T) => void): Handle {
    let removed = false;
    const ready = this.getModuleIfRequireable();
    const p = ready != null ? Promise.resolve(ready) : this.load();
    void p.then((m) => {
      if (!removed) cb(m);
    });
    return { remove: () => void (removed = true) };
  }

  loadImmediately(cb: (mod: T) => void): Handle {
    let called = false;
    let removed = false;
    const once = (m: unknown) => {
      if (called || removed) return;
      called = true;
      cb(m as T);
    };
    const req = this.system.load(this.id, once);
    this.system.whenDefined(this.id, once);
    return {
      remove() {
        if (!removed) {
          removed = true;
          req.remove();
        }
      },
    };
  }

  onReadyImmediately(cb: (mod: T) => void): Handle {
    let removed = false;
    const ready = this.getModuleIfRequireable();
    if (ready != null) {
      cb(ready);
    } else if (this.scheduler) {
      const level = this.scheduler.getCurrentPriorityLevel();
      this.loadImmediately((m) => this.scheduler!.runWithPriority(level, () => !removed && cb(m)));
    } else {
      this.loadImmediately((m) => !removed && cb(m));
    }
    return { remove: () => void (removed = true) };
  }
}

/** Hệ module trong bộ nhớ, tải giả bằng setTimeout; dùng cho demo và test. */
export function createFakeModuleSystem(
  files: Record<string, () => unknown>,
  latencyMs = 300,
  timer: (fn: () => void, ms: number) => unknown = setTimeout,
) {
  const defined = new Map<string, unknown>();
  const waiters = new Map<string, ((m: unknown) => void)[]>();
  const inflight = new Set<string>();
  let loads = 0;
  const define = (id: string, mod: unknown) => {
    defined.set(id, mod);
    const ws = waiters.get(id) ?? [];
    waiters.delete(id);
    ws.forEach((w) => w(mod));
  };
  const system: ModuleSystem = {
    get: (id) => defined.get(id),
    whenDefined(id, cb) {
      if (defined.has(id)) cb(defined.get(id));
      else waiters.set(id, [...(waiters.get(id) ?? []), cb]);
    },
    load(id, cb) {
      let active = true;
      system.whenDefined(id, (m) => active && cb(m));
      if (!defined.has(id) && !inflight.has(id)) {
        inflight.add(id);
        loads++;
        timer(() => {
          inflight.delete(id);
          const f = files[id];
          if (f) define(id, f());
        }, latencyMs);
      }
      return { remove: () => void (active = false) };
    },
  };
  return { system, define, loadCount: () => loads };
}
```

:::

## Đi qua code

- **`ModuleSystem`** gom ba thứ bản gốc lấy từ biến toàn cục: `get` (như `ifRequireable`), `whenDefined` (như `requireWeak`) và `load` (như `Bootloader.loadModules`, trả `{ remove }`).
- **`SchedulerLike`** và **`createScheduler`** là bộ lập lịch tối giản: chỉ nhớ mức hiện tại và đổi nó trong lúc chạy một hàm. Đủ để thấy mức được giữ lại.
- **`DeferredRef`** chép bốn hàm của bản gốc, cùng thứ tự kiểm tra, cùng cách huỷ (huỷ `onReadyImmediately` không gọi `remove` của yêu cầu tải).
- **`createFakeModuleSystem`** là hệ module trong bộ nhớ: tải giả bằng một bộ hẹn giờ truyền vào, gộp các yêu cầu tải trùng, đếm số lần tải, và có `define` để mô phỏng "trang tự tải module".
- Bỏ: phần ghi thời gian cho `InteractionTracingMetrics`, `__setRef`, `preload` rỗng.

## Tại sao không làm cách khác?

**Tại sao không dùng `import()`?** `import()` trả Promise, tức là luôn bất đồng bộ và luôn bắt đầu tải. Không có cách hỏi "đã có chưa" một cách đồng bộ, và không có cách huỷ phần gọi lại. Một lớp bọc nhỏ quanh `import()` (giữ module đã tải trong một biến) là đủ để có `getModuleIfRequireable` và nhánh đồng bộ.

**Tại sao không `React.lazy`?** `React.lazy` hợp khi thứ cần tải là một component được render. Ở đây thứ cần tải thường là một hàm (mở hộp thoại, gửi log), gọi trong trình xử lý sự kiện, không nằm trong cây component.

**Tại sao giữ mức ưu tiên mà không chỉ dùng mức cao cho mọi callback?** Không phải callback nào cũng do người dùng gây ra. Một `onReadyImmediately` gọi từ một tác vụ nền nên chạy ở mức nền khi module về; ghi lại mức lúc gọi là cách duy nhất để đúng cho cả hai trường hợp.

## Edge case và cạm bẫy

- **Huỷ không dừng việc tải.** `remove()` của `onReady` và `onReadyImmediately` chỉ bật cờ. Với `onReadyImmediately`, yêu cầu tải đã được gửi và vẫn chạy tới cùng. Thường thì không sao (module tải rồi sẽ dùng sau), nhưng nếu module nặng và người dùng đóng giao diện ngay, đó là băng thông phí. Dùng `loadImmediately` trực tiếp nếu cần huỷ thật.
- **`onReady` không bao giờ chạy.** Nếu module không thuộc giai đoạn nào của trang và không ai gọi `loadImmediately`, `onReady` chờ mãi. Không có lỗi, không có hạn giờ.
- **Lẫn lộn đồng bộ và bất đồng bộ.** Code viết với giả định `onReadyImmediately` luôn bất đồng bộ (ví dụ đặt cờ "đang tải" sau lời gọi) sẽ sai khi module đã có: `cb` chạy trước khi cờ được đặt. Đặt trạng thái trước khi gọi.
- **Gọi lại khi component đã gỡ.** Lưu `{ remove }` và gọi nó trong phần dọn dẹp của effect, nếu không `cb` sẽ `setState` trên component đã gỡ.
- **Mức ưu tiên chỉ có tác dụng nếu `cb` đi qua bộ lập lịch.** `runWithPriority` chỉ đổi mức cho những gì được xếp lịch bên trong nó (như cập nhật state của React). Code đồng bộ thường trong `cb` chạy như nhau ở mọi mức.
- **Module được định nghĩa nhưng lỗi khi chạy.** `ifRequireable` và `requireWeak` của bản gốc xử lý chuyện module có trong gói nhưng chưa chạy được (thiếu phụ thuộc); hệ module giả trong bài không mô phỏng chuyện này.

## Dùng trong dự án

```ts
import { DeferredRef, type ModuleSystem } from './deferredModule';
import { unstable_getCurrentPriorityLevel, unstable_runWithPriority } from 'scheduler';

const cache = new Map<string, unknown>();
const system: ModuleSystem = {
  get: (id) => cache.get(id),
  whenDefined: (id, cb) => void loaders[id]().then((m) => (cache.set(id, m), cb(m))),
  load: (id, cb) => {
    let active = true;
    loaders[id]().then((m) => { cache.set(id, m); if (active) cb(m); });
    return { remove: () => void (active = false) };
  },
};
const loaders: Record<string, () => Promise<unknown>> = { EmojiPicker: () => import('./EmojiPicker') };

const Picker = new DeferredRef<typeof import('./EmojiPicker')>('EmojiPicker', system, {
  getCurrentPriorityLevel: unstable_getCurrentPriorityLevel as any,
  runWithPriority: unstable_runWithPriority as any,
});

button.onclick = () => {
  setLoading(true);
  Picker.onReadyImmediately((m) => { setLoading(false); m.open(); });
};
```

(`whenDefined` ở đây tự tải, nên `onReady` không còn là "chỉ chờ"; nếu bạn muốn đúng nghĩa đó, hãy cho `whenDefined` chỉ nghe một sự kiện "module đã tải".)

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { DeferredRef, Priority, createFakeModuleSystem, createScheduler } from './deferredModule';

function setup() {
  const queue: (() => void)[] = [];
  const timer = (fn: () => void) => queue.push(fn);
  const fake = createFakeModuleSystem({ M: () => ({ v: 1 }) }, 100, timer);
  const scheduler = createScheduler();
  const ref = new DeferredRef<{ v: number }>('M', fake.system, scheduler);
  const flush = () => queue.splice(0).forEach((f) => f());
  return { fake, scheduler, ref, flush };
}

describe('DeferredRef', () => {
  it('onReady không tự tải', async () => {
    const { fake, ref, flush } = setup();
    const got: number[] = [];
    ref.onReady((m) => got.push(m.v));
    flush();
    await Promise.resolve();
    expect(fake.loadCount()).toBe(0);
    expect(got).toEqual([]);
    fake.define('M', { v: 2 });
    await Promise.resolve();
    expect(got).toEqual([2]);
  });

  it('onReady bất đồng bộ kể cả khi module đã có', async () => {
    const { fake, ref } = setup();
    fake.define('M', { v: 3 });
    const order: string[] = [];
    ref.onReady(() => order.push('cb'));
    order.push('sau lời gọi');
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['sau lời gọi', 'cb']);
  });

  it('onReadyImmediately đồng bộ khi đã có', () => {
    const { fake, ref } = setup();
    fake.define('M', { v: 4 });
    const order: string[] = [];
    ref.onReadyImmediately(() => order.push('cb'));
    order.push('sau lời gọi');
    expect(order).toEqual(['cb', 'sau lời gọi']);
  });

  it('onReadyImmediately tải ngay và giữ mức ưu tiên lúc gọi', () => {
    const { fake, ref, scheduler, flush } = setup();
    let seen = 0;
    scheduler.runWithPriority(Priority.UserBlocking, () => {
      ref.onReadyImmediately(() => (seen = scheduler.getCurrentPriorityLevel()));
    });
    expect(fake.loadCount()).toBe(1);
    expect(scheduler.getCurrentPriorityLevel()).toBe(Priority.Normal);
    flush();
    expect(seen).toBe(Priority.UserBlocking);
  });

  it('huỷ chặn cb nhưng không dừng việc tải', () => {
    const { fake, ref, flush } = setup();
    let called = false;
    ref.onReadyImmediately(() => (called = true)).remove();
    flush();
    expect(called).toBe(false);
    expect(fake.loadCount()).toBe(1);
    expect(ref.getModuleIfRequireable()).toEqual({ v: 1 });
  });

  it('loadImmediately gọi đúng một lần dù cả hai đường cùng tới', () => {
    const { ref, flush } = setup();
    let n = 0;
    ref.loadImmediately(() => n++);
    flush();
    expect(n).toBe(1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`import()` động.** Chuẩn, luôn bất đồng bộ, luôn tải; không có trạng thái "đã có chưa" đồng bộ và không huỷ được.
- **`React.lazy` + `Suspense`.** Tải lười cho component; React 18 trở lên tự giữ mức ưu tiên của cập nhật trong `startTransition` và sự kiện người dùng, nhưng chỉ cho phần render.
- **`scheduler` (`unstable_runWithPriority`, `unstable_getCurrentPriorityLevel`).** Gói lập lịch của React, đúng hai hàm mà `cr:696703` cung cấp.
- **webpack `/* webpackPrefetch */` và `/* webpackPreload */`.** Cho trình duyệt tải trước theo gợi ý, gần với vai trò "giai đoạn sau của trang" mà `onReady` trông vào.
- Trong series: [#3 preload code và data khi hover](/blogs/facebook-preload-on-hover), [#14 tab "Xem thêm" và runWithPriority](/blogs/facebook-priority-tabs-sticky-header), [#162 trả handle đăng ký ngay, tải kết nối sau](/blogs/facebook-deferred-subscription-handle), [#28 bitmap tài nguyên đã tải](/blogs/facebook-bootloader-bitmap-consistency).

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
- **#222 Module tải lười giữ mức ưu tiên** (bài này)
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




