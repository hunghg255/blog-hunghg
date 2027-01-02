---
title: 'Học từ Telegram #29: Bộ nhớ WASM không co lại, nên phải thay cả máy'
description: 'Heap của WebAssembly chỉ biết lớn lên. Telegram Web K tách nguồn nhẹ khỏi bản đang thức, cho ngủ thứ lâu không dùng, rồi thay instance mà bên ngoài không hay.'
date: '2027-01-01T08:08'
series: telegram
seriesOrder: 29
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-wasm-recycle.png
tags: ['telegram', 'webassembly', 'memory', 'performance']
---

Comment trong mã nguồn Telegram Web K ghi lại một con số đáng giật mình: một tab từng lên tới **2,8 GB** bộ nhớ, trong đó 1,45 GB là bốn vùng nhớ của bộ giải mã sticker. Không có rò rỉ nào theo nghĩa thông thường. Sticker đã được giải phóng đàng hoàng. Chỉ là bộ nhớ của WebAssembly **lớn lên được mà không co lại được**.

Cách sửa của họ nghe hơi thô bạo: vứt cả bộ giải mã đi, dựng cái mới từ cùng module. Điều đáng học là làm sao để vứt đi mà không ai bên ngoài nhận ra.

> [!TIP]
> **Tóm tắt**
> - `memory.grow()` không có chiều ngược lại. `free()` bên trong WASM chỉ trả chỗ cho chính nó, không trả cho hệ điều hành.
> - Tách mỗi món thành **nguồn** (nhẹ, giữ ở JavaScript) và **bản đang thức** (nặng, nằm trong WASM). Để lâu không dùng thì cho ngủ.
> - Khi bộ nhớ lớn hơn nhiều lần phần đang thức, tạo instance mới rồi bỏ cái cũ. Lần dùng sau, từng món tự thức dậy trong instance mới.
> - Bên ngoài chỉ được cầm **số hiệu**, không bao giờ cầm con trỏ. Đó là điều kiện để cả trò này chạy được.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-wasm-recycle" title="Demo tg-wasm-recycle" loading="lazy" style="height: 520px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-wasm-recycle" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgWasmRecycler.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgWasmRecycler.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng một module WASM thật (25 byte, chỉ có bộ nhớ). Bỏ chọn **Tự dọn**, bấm **Mở bảng sticker** rồi **Đóng bảng**: phần đang thức về 0 nhưng heap vẫn 30 MB. Chọn lại **Tự dọn**: cột xám tụt xuống 64 KB. Rồi mở bảng, chờ hơn 2 giây, bấm **Dùng lại 3 món đầu**: chúng vẫn chạy, dù instance đã là cái khác.

## Telegram làm thế nào?

### Chính sách, viết ngay trong comment

Phần đầu lớp quản lý trong [`lib/lottie/tlottieWasm.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/tlottieWasm.ts#L83-L101) là một bản thiết kế thu nhỏ. Các con số chính:

| Quy tắc | Giá trị |
|---|---|
| Không vẽ trong bao lâu thì ngủ | 2 phút |
| Tổng phần đang thức được phép | 24 MB (theo ước lượng) |
| Heap tối thiểu mới đáng thay | 32 MB, hoặc 8 MB nếu không còn món nào thức |
| Heap phải lớn hơn phần thức | ít nhất 4 lần |
| Hai lần thay cách nhau | ít nhất 60 giây |

Điều kiện cuối đề phòng chính ước lượng của họ sai: nếu ước thấp quá, heap lúc nào trông cũng "quá to" và sẽ bị thay liên tục.

### Thay instance chỉ vài dòng

[`recycle`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/tlottieWasm.ts#L257-L276) tạo `new WebAssembly.Instance(this.module, {})`, rồi đặt `pointer = 0` cho mọi animation. Module đã biên dịch được giữ lại, nên bước này rẻ. Theo comment, dựng lại một animation mất khoảng 2ms, cái lớn nhất đi kèm app khoảng 13ms.

### Hai chỗ tinh tế

**Cứu hộ khi WASM sập.** [`guard`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/lottie/tlottieWasm.ts#L279-L289) bọc mọi lời gọi. WASM ném `RuntimeError` giữa chừng thì con trỏ stack bên trong không được trả về chỗ cũ, và mọi animation dùng chung instance đó sẽ hỏng dần. Nên instance vừa sập bị bỏ luôn.

**Nguồn giữ dưới dạng `Blob`.** Trong worker, họ giữ `Blob` thay vì chuỗi JSON, vì worker có `FileReaderSync` để đọc đồng bộ khi cần đánh thức. Nội dung `Blob` không chiếm heap JavaScript của luồng đó.

## Bên trong trình duyệt: vì sao không co lại được

Bộ nhớ WASM là một mảng byte liền nhau, đánh số từ 0. Bộ cấp phát bên trong (`malloc` của C, của Rust) chia mảng đó thành các khối. Giải phóng 100 khối rồi mà còn một khối nằm gần cuối thì cũng không cắt ngắn được, vì địa chỉ của nó phải giữ nguyên.

Ngay cả khi mọi khối đều trống, đặc tả WebAssembly chỉ có lệnh `memory.grow`. Trả bộ nhớ nghĩa là bỏ hết tham chiếu tới instance và `Memory` của nó, rồi chờ bộ dọn rác.

```mermaid
flowchart TD
  U["use(số hiệu 7)"] --> Q{"Đang thức?"}
  Q -->|"có"| R["Chạy"]
  Q -->|"không"| W["Dựng lại từ nguồn"] --> R
  T["maintain() định kỳ"] --> S["Cho ngủ món để lâu"]
  S --> H{"heap ≥ 4 × phần thức?"}
  H -->|"có"| N["Instance mới, mọi món thành ngủ"]
  H -->|"không"| K["Để yên"]
```

## Viết lại

Phần lõi của lớp `WasmRecycler`, gồm một bộ cấp phát nhỏ viết bằng JavaScript để thấy được hiện tượng:

```ts title=src/lib/tgWasmRecycler.ts
export class WasmRecycler {
  private module = new WebAssembly.Module(MODULE_BYTES);
  private heap = new Heap(this.module);
  private items = new Map<number, Item>();
  private lastHandle = 0;
  private options: Required<RecyclerOptions>;
  wakes = 0;
  recycles = 0;

  constructor(options: RecyclerOptions = {}) {
    this.options = {
      idleMs: 2000,
      awakeBudget: 24 * 1024 * 1024,
      minHeap: 8 * 1024 * 1024,
      ratio: 4,
      now: () => performance.now(),
      ...options,
    };
  }

  create(size: number) {
    const handle = ++this.lastHandle;
    this.items.set(handle, { seed: handle & 0xff, size, pointer: undefined, usedAt: this.options.now() });
    return handle;
  }

  destroy(handle: number) {
    const item = this.items.get(handle);
    if (item) this.sleep(item);
    this.items.delete(handle);
  }

  /** Dùng một món. Nó đang ngủ thì tự thức dậy, người gọi không cần biết. */
  use(handle: number) {
    const item = this.items.get(handle);
    if (!item) throw new Error('Món này đã bị xoá');
    if (item.pointer === undefined) {
      item.pointer = this.heap.alloc(item.size);
      this.heap.view(item.pointer, item.size).fill(item.seed);
      this.wakes++;
    }
    item.usedAt = this.options.now();
    const view = this.heap.view(item.pointer, item.size);
    return view[0] + view[item.size - 1];
  }

  /** Gọi định kỳ: cho ngủ món để lâu, ép về ngân sách, rồi xem có đáng thay instance không. */
  maintain() {
    const now = this.options.now();
    const awake = [...this.items.values()].filter((item) => item.pointer !== undefined);
    awake.sort((a, b) => a.usedAt - b.usedAt);
    for (const item of awake) {
      if (now - item.usedAt >= this.options.idleMs || this.awakeBytes() > this.options.awakeBudget) this.sleep(item);
    }
    const heapBytes = this.heap.bytes;
    if (heapBytes >= this.options.minHeap && heapBytes >= this.options.ratio * this.awakeBytes()) this.recycle();
  }

  /** Cách duy nhất để trả bộ nhớ: bỏ instance cũ. Mọi con trỏ cũ vô nghĩa, nên đánh dấu tất cả là đang ngủ. */
  recycle() {
    this.heap = new Heap(this.module);
    for (const item of this.items.values()) item.pointer = undefined;
    this.recycles++;
  }

  stats() {
    return {
      heapBytes: this.heap.bytes,
      awakeBytes: this.awakeBytes(),
      items: this.items.size,
      wakes: this.wakes,
      recycles: this.recycles,
    };
  }

  private awakeBytes() {
    let sum = 0;
    for (const item of this.items.values()) if (item.pointer !== undefined) sum += item.size;
    return sum;
  }

  private sleep(item: Item) {
    if (item.pointer === undefined) return;
    this.heap.free(item.pointer);
    item.pointer = undefined;
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgWasmRecycler.ts

```ts title=src/lib/tgWasmRecycler.ts
/**
 * Bộ nhớ của WebAssembly chỉ lớn lên. Muốn trả lại thì phải bỏ cả instance. Theo ý tưởng trong
 * Telegram Web K (lib/lottie/tlottieWasm.ts). Viết lại từ đầu với một module WASM tối giản.
 *
 * Mỗi món gồm NGUỒN (nhẹ, giữ ở JavaScript) và BẢN ĐANG THỨC (nặng, nằm trong bộ nhớ WASM).
 * Bên ngoài chỉ cầm số hiệu (handle), không bao giờ cầm con trỏ.
 */

const PAGE = 64 * 1024;

// (module (memory (export "memory") 1)): đủ để thấy bộ nhớ lớn lên mà không co lại
const MODULE_BYTES = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x05, 0x03, 0x01, 0x00, 0x01, 0x07, 0x0a, 0x01, 0x06, 0x6d, 0x65,
  0x6d, 0x6f, 0x72, 0x79, 0x02, 0x00,
]);

interface Block {
  start: number;
  size: number;
}

/** Cấp phát kiểu "chỗ trống đầu tiên đủ rộng", đủ để sinh ra vùng nhớ rỗng mà heap không trả lại. */
class Heap {
  private memory: WebAssembly.Memory;
  private used: Block[] = [];

  constructor(module: WebAssembly.Module) {
    this.memory = new WebAssembly.Instance(module, {}).exports.memory as WebAssembly.Memory;
  }

  get bytes() {
    return this.memory.buffer.byteLength;
  }

  alloc(size: number) {
    let start = 0;
    let at = 0;
    for (; at < this.used.length; at++) {
      if (this.used[at].start - start >= size) break;
      start = this.used[at].start + this.used[at].size;
    }
    const missing = start + size - this.bytes;
    if (missing > 0) this.memory.grow(Math.ceil(missing / PAGE));
    this.used.splice(at, 0, { start, size });
    return start;
  }

  free(start: number) {
    this.used = this.used.filter((block) => block.start !== start);
  }

  /** Luôn tạo view mới: memory.grow() làm mọi view cũ mất hiệu lực. */
  view(start: number, size: number) {
    return new Uint8Array(this.memory.buffer, start, size);
  }
}

interface Item {
  /** đủ để dựng lại món này từ đầu */
  seed: number;
  size: number;
  /** undefined: đang ngủ */
  pointer: number | undefined;
  usedAt: number;
}

export interface RecyclerOptions {
  /** không dùng lâu hơn mức này thì cho ngủ */
  idleMs?: number;
  /** tổng dung lượng được phép thức */
  awakeBudget?: number;
  /** heap nhỏ hơn mức này thì thôi, không đáng thay */
  minHeap?: number;
  /** chỉ thay khi heap lớn hơn phần đang thức ít nhất chừng này lần */
  ratio?: number;
  now?: () => number;
}

export class WasmRecycler {
  private module = new WebAssembly.Module(MODULE_BYTES);
  private heap = new Heap(this.module);
  private items = new Map<number, Item>();
  private lastHandle = 0;
  private options: Required<RecyclerOptions>;
  wakes = 0;
  recycles = 0;

  constructor(options: RecyclerOptions = {}) {
    this.options = {
      idleMs: 2000,
      awakeBudget: 24 * 1024 * 1024,
      minHeap: 8 * 1024 * 1024,
      ratio: 4,
      now: () => performance.now(),
      ...options,
    };
  }

  create(size: number) {
    const handle = ++this.lastHandle;
    this.items.set(handle, { seed: handle & 0xff, size, pointer: undefined, usedAt: this.options.now() });
    return handle;
  }

  destroy(handle: number) {
    const item = this.items.get(handle);
    if (item) this.sleep(item);
    this.items.delete(handle);
  }

  /** Dùng một món. Nó đang ngủ thì tự thức dậy, người gọi không cần biết. */
  use(handle: number) {
    const item = this.items.get(handle);
    if (!item) throw new Error('Món này đã bị xoá');
    if (item.pointer === undefined) {
      item.pointer = this.heap.alloc(item.size);
      this.heap.view(item.pointer, item.size).fill(item.seed);
      this.wakes++;
    }
    item.usedAt = this.options.now();
    const view = this.heap.view(item.pointer, item.size);
    return view[0] + view[item.size - 1];
  }

  /** Gọi định kỳ: cho ngủ món để lâu, ép về ngân sách, rồi xem có đáng thay instance không. */
  maintain() {
    const now = this.options.now();
    const awake = [...this.items.values()].filter((item) => item.pointer !== undefined);
    awake.sort((a, b) => a.usedAt - b.usedAt);
    for (const item of awake) {
      if (now - item.usedAt >= this.options.idleMs || this.awakeBytes() > this.options.awakeBudget) this.sleep(item);
    }
    const heapBytes = this.heap.bytes;
    if (heapBytes >= this.options.minHeap && heapBytes >= this.options.ratio * this.awakeBytes()) this.recycle();
  }

  /** Cách duy nhất để trả bộ nhớ: bỏ instance cũ. Mọi con trỏ cũ vô nghĩa, nên đánh dấu tất cả là đang ngủ. */
  recycle() {
    this.heap = new Heap(this.module);
    for (const item of this.items.values()) item.pointer = undefined;
    this.recycles++;
  }

  stats() {
    return {
      heapBytes: this.heap.bytes,
      awakeBytes: this.awakeBytes(),
      items: this.items.size,
      wakes: this.wakes,
      recycles: this.recycles,
    };
  }

  private awakeBytes() {
    let sum = 0;
    for (const item of this.items.values()) if (item.pointer !== undefined) sum += item.size;
    return sum;
  }

  private sleep(item: Item) {
    if (item.pointer === undefined) return;
    this.heap.free(item.pointer);
    item.pointer = undefined;
  }
}
```

:::

## Đi qua code

- **`use()` là cửa duy nhất.** Mọi lần dùng đều đi qua nó, nên món đang ngủ tự thức mà người gọi không biết.
- **`view()` tạo mới mỗi lần.** `memory.grow()` tách rời `ArrayBuffer` cũ, mọi `Uint8Array` đang giữ thành rỗng mà không báo lỗi. Giữ view lâu hơn một lời gọi là lỗi kinh điển nhất khi làm việc với WASM.
- **`maintain()` sắp theo lần dùng cuối** rồi cho ngủ từ món cũ nhất, tới khi về trong ngân sách.

**Khác bản gốc:** ước lượng dung lượng chính xác vì tự cấp phát; không có khoảng cách tối thiểu giữa hai lần thay, và không có phần bọc lỗi. App thật nên có cả hai.

## Edge case và cạm bẫy

- **Còn một tham chiếu là không trả được gì.** Một closure giữ `exports` cũ, hay một `Uint8Array` nằm quên trong cache, đủ để giữ cả heap cũ.
- **Trạng thái nằm trong WASM sẽ mất.** Kỹ thuật này chỉ hợp khi dựng lại được từ nguồn. Thế giới vật lý đang chạy thì phải xuất trạng thái ra trước.
- **Dựng lại đồng bộ làm khựng.** Đánh thức 30 món cùng lúc là 60ms. Nên làm trong worker, hoặc chia ra nhiều khung.
- **`new WebAssembly.Module(bytes)` đồng bộ** bị Chrome chặn trên luồng chính khi module lớn hơn vài KB. Hãy dùng `WebAssembly.compile` cho module thật.

## Dùng trong dự án

Game dùng engine vật lý WASM (Rapier, Ammo) mà người chơi mở cả buổi: thay instance **lúc đổi màn**, khi đằng nào cũng dựng lại thế giới từ dữ liệu màn chơi. App xử lý ảnh, PDF, SQLite bằng WASM thì thay sau khi xong một file lớn.

Trước khi làm, hãy đo: `instance.exports.memory.buffer.byteLength`. Con số này không hiện trong `performance.memory`, nên rất dễ bị bỏ sót.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgWasmRecycler.test.ts
import { describe, expect, it } from 'vitest';
import { WasmRecycler } from './tgWasmRecycler';

const MB = 1024 * 1024;

function setup() {
  let time = 0;
  const pool = new WasmRecycler({ now: () => time, idleMs: 1000, minHeap: 4 * MB, ratio: 4, awakeBudget: 100 * MB });
  return { pool, advance: (ms: number) => (time += ms) };
}

describe('wasm recycler', () => {
  it('xoá hết mà không thay instance thì heap vẫn to', () => {
    const { pool } = setup();
    const handles = Array.from({ length: 16 }, () => pool.create(MB));
    handles.forEach((handle) => pool.use(handle));
    const before = pool.stats().heapBytes;
    handles.forEach((handle) => pool.destroy(handle));
    expect(pool.stats().awakeBytes).toBe(0);
    expect(pool.stats().heapBytes).toBe(before);
    expect(before).toBeGreaterThanOrEqual(16 * MB);
  });

  it('thay instance: heap nhỏ lại, handle cũ vẫn dùng được và cho đúng kết quả', () => {
    const { pool, advance } = setup();
    const handles = Array.from({ length: 16 }, () => pool.create(MB));
    const answers = handles.map((handle) => pool.use(handle));
    advance(2000);
    pool.maintain();
    expect(pool.recycles).toBe(1);
    expect(pool.stats().heapBytes).toBe(64 * 1024);
    expect(pool.use(handles[3])).toBe(answers[3]);
    expect(pool.stats().awakeBytes).toBe(MB);
  });

  it('phần đang thức còn nhiều thì không thay', () => {
    const { pool } = setup();
    Array.from({ length: 8 }, () => pool.create(MB)).forEach((handle) => pool.use(handle));
    pool.maintain();
    expect(pool.recycles).toBe(0);
  });

  it('quá ngân sách thì món lâu không dùng ngủ trước', () => {
    let time = 0;
    const pool = new WasmRecycler({ now: () => time++, idleMs: 1e9, awakeBudget: 2 * MB, minHeap: 1e9 });
    const [a, b, c] = [pool.create(MB), pool.create(MB), pool.create(MB)];
    [a, b, c, a].forEach((handle) => pool.use(handle)); // b để lâu nhất
    pool.maintain();
    const wakes = pool.wakes;
    pool.use(a);
    pool.use(c);
    expect(pool.wakes).toBe(wakes);
    pool.use(b);
    expect(pool.wakes).toBe(wakes + 1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Worker dùng một lần**: chạy WASM trong worker rồi `terminate()`. Đơn giản và chắc chắn nhất, hợp với việc làm một phát rồi thôi.
- **Đề xuất điều khiển bộ nhớ của WebAssembly** có bàn tới việc trả lại trang nhớ, nhưng lúc viết bài thì chưa phải thứ có thể trông cậy.
- **Mẫu "handle thay vì con trỏ"** không riêng gì WASM. Texture GPU, kết nối database, file mở sẵn đều dùng nó để thay được thứ bên dưới mà bên trên không hay.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- **#29 Thay instance WASM để trả bộ nhớ** (bài này)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
