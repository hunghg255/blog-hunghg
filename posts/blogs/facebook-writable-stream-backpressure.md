---
title: 'Học từ Facebook #161: Áp lực ngược phía ghi, highWaterMark, desiredSize và promise ready'
description: 'Trong bundle của Facebook có một bản polyfill WritableStream theo đúng các bước của chuẩn Streams. Đọc nó là cách nhanh nhất để hiểu áp lực ngược (backpressure) phía ghi: mỗi chunk có kích thước, hàng đợi cộng dồn, desiredSize là highWaterMark trừ tổng đang chờ, và promise ready treo khi phải chậm lại. Bài này đi qua các bước đó, chỉ ra vì sao chunk đang ghi vẫn tính vào hàng đợi, vì sao close cũng là một phần tử trong hàng đợi, và viết lại thành một hàng đợi ghi nhỏ dùng được cho bất cứ sink bất đồng bộ nào.'
date: '2026-12-14T03:30'
series: facebook
seriesOrder: 161
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-writable-stream-backpressure.png
tags: ['facebook', 'streams', 'backpressure', 'async', 'queue']
---

Đoạn code tải lên theo khối, ghi log về máy chủ, hay ghi file bằng File System Access API thường có cùng một dạng: một vòng lặp sinh dữ liệu nhanh, một hàm ghi chậm. Viết `for (const c of chunks) sink.write(c)` thì mọi khối được đẩy vào bộ nhớ ngay lập tức, và nếu nguồn là một file 2 GB thì tab hết bộ nhớ trước khi khối thứ mười kịp lên mạng. Viết `await sink.write(c)` thì an toàn nhưng chậm: không bao giờ có hai khối chờ sẵn để ghi liền nhau.

Chuẩn Streams giải bài này bằng áp lực ngược (backpressure) phía ghi, và bundle của Facebook có một bản `WritableStreamPolyfill` đi đúng theo các bước của chuẩn (tên trường như `_writeRequests`, `_inFlightWriteRequest`, `_backpressure` khớp với văn bản chuẩn). Ở [#93](/blogs/facebook-pausable-range-stream) mình đã nói về áp lực ngược phía đọc với `ReadableStream`; bài này là nửa còn lại.

> [!TIP]
> **Tóm tắt**
> - **Kích thước và mức nước cao**: mỗi chunk có kích thước (mặc định 1, hoặc theo hàm `size`). Hàng đợi cộng dồn kích thước. `desiredSize = highWaterMark − tổng đang chờ`.
> - **`ready`**: khi `desiredSize <= 0`, promise `ready` của writer bị thay bằng một promise treo; khi hàng đợi vơi xuống dưới mức, nó được giải. Người ghi `await writer.ready` trước mỗi lần ghi là tự chậm lại đúng lúc.
> - **Một lần ghi mỗi lúc**: sink chỉ nhận chunk tiếp khi lần ghi trước đã xong. Chunk đang ghi vẫn nằm trong hàng đợi và vẫn tính vào tổng.
> - **`close` cũng xếp hàng**: đóng là một phần tử kích thước 0 trong hàng đợi, nên nó chạy sau mọi chunk đã ghi trước đó.
> - **Lỗi lan ra cả luồng**: hàm `size` ném lỗi, kích thước không hợp lệ, hay sink ghi lỗi đều chuyển luồng sang trạng thái lỗi và từ chối mọi lần ghi đang chờ.
> - **Viết lại** thành `createWritableQueue(sink, strategy)` vài trăm dòng, không cần cả bộ Streams.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/stream-backpressure" title="Demo stream-backpressure" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/stream-backpressure" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/writableQueue.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/writableQueue.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một nhà sản xuất sinh 40 khối thật nhanh và một sink ghi chậm. Bấm "Chạy 40 khối" với "Chờ ready trước mỗi lần ghi" đang bật: thanh hàng đợi đứng quanh vạch highWaterMark. Tắt công tắc rồi chạy lại: cả 40 khối dồn vào hàng đợi ngay lập tức. Đổi highWaterMark lên 4 hoặc 10 để thấy sink luôn có khối chờ sẵn, hoặc về 0 để thấy `ready` treo ngay từ đầu và nhà sản xuất đứng chờ mãi (bấm "Huỷ" để thoát). "Cho lần ghi tới bị lỗi" cho thấy một lỗi từ chối tất cả khối đang chờ; "Huỷ" bỏ hàng đợi ngay.

## Facebook làm thế nào?

Module `WritableStreamPolyfill` phụ thuộc ba module trợ giúp (`stream-helpers`, `stream-utils`, `stream-queue-with-sizes`) và `MaybeNativePromise`. Trong bundle mình đọc không có module nào phụ thuộc vào nó; có thể nó được tải theo tên khi trình duyệt thiếu `WritableStream`, mình không thấy chỗ gọi nên không khẳng định.

### Chiến lược hàng đợi

Khi tạo luồng, bạn đưa một sink và một chiến lược `{ highWaterMark, size }`. Nếu không có `size`, mọi chunk có kích thước 1, tức `highWaterMark` đếm số chunk. Nếu có, ví dụ `size: (chunk) => chunk.byteLength`, thì `highWaterMark` đếm byte.

`stream-queue-with-sizes` là hàng đợi giữ cặp `{ value, size }` và một tổng `_queueTotalSize`. Khi thêm, nó kiểm tra kích thước là số hữu hạn không âm, nếu không thì ném `RangeError`. Khi lấy ra, nó trừ tổng và kẹp ở 0 (phòng sai số dấu phẩy động khi kích thước lẻ).

Hàm `size` do người dùng viết nên có thể ném lỗi. Bộ điều khiển bắt lỗi đó, chuyển luồng sang lỗi, và vẫn trả về kích thước 1 để các bước sau không gãy.

### desiredSize và ready

```js
desiredSize = strategyHWM - queueTotalSize;
backpressure = desiredSize <= 0;
```

Mỗi khi hàng đợi thay đổi (thêm chunk, ghi xong một chunk), bộ điều khiển tính lại `backpressure`. Nếu giá trị đổi từ sai sang đúng, promise `ready` của writer được thay bằng một promise mới chưa giải. Nếu đổi từ đúng sang sai, promise đó được giải. Khi tạo writer, nếu luồng đang ở trạng thái áp lực ngược (ví dụ `highWaterMark: 0`), `ready` bắt đầu ở trạng thái treo.

`desiredSize` là `null` khi luồng lỗi, 0 khi đã đóng. Đọc nó cho biết còn bao nhiêu chỗ trước khi phải chậm lại; số âm nghĩa là đã vượt bấy nhiêu.

### Một lần ghi mỗi lúc

Hàm "tiến lên" của bộ điều khiển chỉ làm việc khi luồng đã khởi động (sink `start` xong), không có lần ghi đang chạy, và hàng đợi có phần tử. Nó nhìn phần tử đầu:

- Nếu là `"close"`: gọi `sink.close()`.
- Nếu là chunk: gọi `sink.write(chunk)`.

Khi lần ghi xong, phần tử mới được lấy ra khỏi hàng đợi, tổng giảm, áp lực ngược được tính lại, và hàm "tiến lên" chạy tiếp. Tức là chunk đang ghi vẫn tính vào tổng trong suốt lúc ghi.

### close và abort

`writer.close()` thêm phần tử `"close"` với kích thước 0 vào hàng đợi, rồi nếu đang có áp lực ngược thì giải `ready` (sau khi đóng thì không còn gì để chờ). Vì nằm trong hàng đợi, `sink.close()` chỉ chạy sau khi mọi chunk trước đó đã ghi xong.

`writer.abort(reason)` thì không xếp hàng: luồng chuyển sang lỗi, mọi lần ghi đang chờ bị từ chối với `reason`, và `sink.abort(reason)` được gọi khi lần ghi đang chạy (nếu có) kết thúc.

## Bên trong: hai chi tiết dễ bỏ qua

**Chunk đang ghi chiếm chỗ.** Vì phần tử chỉ được lấy ra sau khi ghi xong, với `highWaterMark: 1` (mặc định) thì chỉ cần một chunk đang ghi là `desiredSize` đã bằng 0 và `ready` treo. Người ghi chờ `ready` sẽ không bao giờ có chunk nằm chờ sẵn: mỗi lúc đúng một chunk trong tay sink. Muốn sink luôn có việc ngay khi xong (ví dụ để mạng không nghỉ giữa hai lần gửi), đặt `highWaterMark` từ 2 trở lên. Trong demo, so 1 với 4 để thấy khác biệt.

**`write()` không chờ `ready`.** Writer không từ chối lần ghi khi đang có áp lực ngược: chunk vẫn được thêm vào hàng đợi, `desiredSize` thành số âm. Áp lực ngược là một lời đề nghị, không phải giới hạn. Gọi `write` liên tục mà không chờ `ready` thì hàng đợi phình vô hạn, đúng như khi tắt công tắc trong demo. Muốn có giới hạn cứng, người dùng phải tự chờ.

## Viết lại

::: spoiler `src/lib/writableQueue.ts`: hàng đợi ghi có áp lực ngược, theo mô hình WritableStream

```ts
/**
 * Hàng đợi ghi có áp lực ngược (backpressure), theo đúng mô hình của WritableStream:
 * - mỗi chunk có "kích thước" (mặc định 1), hàng đợi cộng dồn kích thước;
 * - desiredSize = highWaterMark - tổng kích thước đang chờ; <= 0 nghĩa là "chậm lại";
 * - ready là promise treo khi đang phải chậm lại, xong khi hàng đợi vơi;
 * - mỗi lúc chỉ có một lần ghi đang chạy, ghi xong mới lấy chunk tiếp;
 * - close xếp hàng như một chunk kích thước 0, chạy sau mọi chunk trước nó;
 * - hàm size ném lỗi hay sink ghi lỗi thì cả hàng đợi chuyển sang lỗi, mọi lần ghi đang chờ bị từ chối.
 * Ý tưởng từ WritableStreamPolyfill (bản cài đặt tham chiếu của chuẩn Streams) trong bundle Facebook.
 * Đây là bản viết lại thu gọn, không phải mã của Meta hay của WHATWG.
 */

export interface Sink<T> {
  start?(): void | Promise<void>;
  write(chunk: T): void | Promise<void>;
  close?(): void | Promise<void>;
  abort?(reason: unknown): void | Promise<void>;
}

export interface Strategy<T> {
  highWaterMark?: number;
  size?(chunk: T): number;
}

export type QueueState = 'starting' | 'writable' | 'closing' | 'closed' | 'errored';

export interface QueueEvent {
  type: 'enqueue' | 'write-start' | 'write-end' | 'backpressure' | 'relief' | 'closed' | 'errored';
  desiredSize: number | null;
  detail?: string;
}

interface Pending<T> {
  close: boolean;
  chunk?: T;
  size: number;
  resolve(): void;
  reject(e: unknown): void;
}

export function createWritableQueue<T>(sink: Sink<T>, strategy: Strategy<T> = {}, onEvent?: (e: QueueEvent) => void) {
  const hwm = strategy.highWaterMark ?? 1;
  if (!(hwm >= 0) || Number.isNaN(hwm)) throw new RangeError('highWaterMark phải là số không âm');
  const queue: Pending<T>[] = [];
  let total = 0;
  let state: QueueState = 'starting';
  let started = false;
  let inFlight = false;
  let storedError: unknown;
  let backpressure = false;
  let readyResolve: (() => void) | null = null;
  let readyReject: ((e: unknown) => void) | null = null;
  let ready: Promise<void> = Promise.resolve();

  const desiredSize = (): number | null => {
    if (state === 'errored') return null;
    if (state === 'closed') return 0;
    return hwm - total;
  };
  const emit = (type: QueueEvent['type'], detail?: string) => onEvent?.({ type, desiredSize: desiredSize(), detail });

  const setBackpressure = (on: boolean) => {
    if (on === backpressure) return;
    backpressure = on;
    if (on) {
      ready = new Promise<void>((res, rej) => {
        readyResolve = res;
        readyReject = rej;
      });
      // Không ai chờ ready thì đừng để promise bị từ chối thành lỗi không ai bắt.
      ready.catch(() => {});
      emit('backpressure');
    } else {
      readyResolve?.();
      readyResolve = readyReject = null;
      emit('relief');
    }
  };

  const updateBackpressure = () => {
    if (state === 'writable' || state === 'starting') setBackpressure(total >= hwm);
  };

  function fail(error: unknown) {
    if (state === 'errored' || state === 'closed') return;
    state = 'errored';
    storedError = error;
    for (const p of queue.splice(0)) p.reject(error);
    total = 0;
    readyReject?.(error);
    if (!backpressure) {
      ready = Promise.reject(error);
      ready.catch(() => {});
    }
    readyResolve = readyReject = null;
    emit('errored', String(error));
  }

  function pump() {
    if (!started || inFlight || state === 'errored' || state === 'closed') return;
    const next = queue[0];
    if (!next) return;
    inFlight = true;
    if (next.close) {
      queue.shift();
      Promise.resolve()
        .then(() => sink.close?.())
        .then(
          () => {
            inFlight = false;
            state = 'closed';
            next.resolve();
            emit('closed');
          },
          (e: unknown) => {
            inFlight = false;
            next.reject(e);
            fail(e);
          },
        );
      return;
    }
    emit('write-start');
    Promise.resolve()
      .then(() => sink.write(next.chunk as T))
      .then(
        () => {
          inFlight = false;
          queue.shift();
          total = Math.max(0, total - next.size);
          next.resolve();
          emit('write-end');
          updateBackpressure();
          pump();
        },
        (e: unknown) => {
          inFlight = false;
          queue.shift();
          next.reject(e);
          fail(e);
        },
      );
  }

  // Tính backpressure ngay lúc tạo: highWaterMark 0 nghĩa là chưa ghi gì đã phải chờ.
  updateBackpressure();
  Promise.resolve()
    .then(() => sink.start?.())
    .then(
      () => {
        started = true;
        if (state === 'starting') state = 'writable';
        pump();
      },
      (e: unknown) => {
        started = true;
        fail(e);
      },
    );

  function write(chunk: T): Promise<void> {
    if (state === 'errored') return Promise.reject(storedError);
    if (state === 'closing' || state === 'closed') return Promise.reject(new TypeError('Hàng đợi đang đóng hoặc đã đóng'));
    let size = 1;
    if (strategy.size) {
      try {
        size = strategy.size(chunk);
      } catch (e) {
        fail(e);
        return Promise.reject(e);
      }
    }
    if (!Number.isFinite(size) || size < 0) {
      const e = new RangeError('Kích thước chunk phải là số hữu hạn, không âm');
      fail(e);
      return Promise.reject(e);
    }
    const p = new Promise<void>((resolve, reject) => queue.push({ close: false, chunk, size, resolve, reject }));
    total += size;
    emit('enqueue');
    updateBackpressure();
    pump();
    return p;
  }

  function close(): Promise<void> {
    if (state === 'errored') return Promise.reject(storedError);
    if (state === 'closing' || state === 'closed') return Promise.reject(new TypeError('Đã gọi close rồi'));
    state = 'closing';
    // Đang phải chậm lại thì vẫn mở ready: sau close không còn gì để chờ.
    if (backpressure) {
      readyResolve?.();
      readyResolve = readyReject = null;
      backpressure = false;
    }
    const p = new Promise<void>((resolve, reject) => queue.push({ close: true, size: 0, resolve, reject }));
    pump();
    return p;
  }

  async function abort(reason?: unknown): Promise<void> {
    if (state === 'closed' || state === 'errored') return;
    fail(reason ?? new Error('Đã huỷ'));
    await sink.abort?.(reason);
  }

  return {
    write,
    close,
    abort,
    get ready() {
      return ready;
    },
    get desiredSize() {
      return desiredSize();
    },
    get state() {
      return state;
    },
    get queued() {
      return queue.filter((p) => !p.close).length;
    },
  };
}

export type WritableQueue<T> = ReturnType<typeof createWritableQueue<T>>;

/** Ghi lần lượt, chờ ready trước mỗi chunk: cách dùng đúng để không làm phình hàng đợi. */
export async function writeAll<T>(q: WritableQueue<T>, chunks: Iterable<T>): Promise<void> {
  for (const c of chunks) {
    await q.ready;
    void q.write(c).catch(() => {});
  }
}
```

:::

## Đi qua code

- **`Sink<T>`** và **`Strategy<T>`** như chuẩn: `start`, `write`, `close`, `abort` đều tuỳ chọn trừ `write`, có thể trả promise.
- **`Pending<T>`** là một phần tử hàng đợi: chunk hoặc lệnh đóng, kích thước, và hai hàm giải promise của lần gọi `write`/`close` tương ứng.
- **`setBackpressure(on)`** thay hoặc giải `ready` khi trạng thái đổi. Promise treo được gắn `.catch` rỗng để nếu luồng lỗi mà không ai chờ `ready` thì không sinh cảnh báo "unhandled rejection".
- **`pump()`** là hàm "tiến lên": một lần ghi mỗi lúc, lấy phần tử ra sau khi ghi xong, tính lại áp lực ngược, gọi lại chính nó.
- **`fail(error)`** chuyển sang lỗi, từ chối mọi phần tử, đưa tổng về 0 và từ chối `ready`.
- **`write`** tính kích thước (bắt lỗi của `size`, kiểm tra hữu hạn không âm), thêm vào hàng đợi, tính áp lực ngược, gọi `pump`.
- **`close`** xếp lệnh đóng kích thước 0, giải `ready` nếu đang treo. **`abort`** không xếp hàng.
- **`writeAll(q, chunks)`** là cách dùng đúng: chờ `ready` trước mỗi lần ghi, không chờ lần ghi đó xong.
- So với chuẩn, bản viết lại bỏ phần writer riêng (khoá luồng cho một writer), bỏ `AbortSignal` của controller, và không đợi lần ghi đang chạy xong trước khi gọi `sink.abort`.

## Tại sao không làm cách khác?

- **`await sink.write(c)` trong vòng lặp.** Đúng và đơn giản, nhưng tương đương `highWaterMark: 1` mà không có lợi ích nào khác. Không có chỗ để nói "cho tôi tối đa 4 khối chờ sẵn" hay "tối đa 1 MB đang chờ".
- **`Promise.all` theo lô.** Giới hạn được số lần ghi song song, nhưng nhiều sink (một kết nối, một file) phải ghi tuần tự. Hàng đợi này giữ thứ tự và chỉ một lần ghi mỗi lúc.
- **Một semaphore tự viết.** Làm được, nhưng phải tự xử lý đóng sau khi ghi xong hết, lỗi lan ra các lần chờ, huỷ. Mô hình của chuẩn đã nghĩ hết những trường hợp đó.
- **Dùng `WritableStream` thật.** Nên dùng khi có sẵn, nhất là khi ghép với `pipeTo` từ một `ReadableStream`. Bản viết lại hữu ích khi cần chạy ở môi trường cũ, cần test dễ, hoặc chỉ cần phần hàng đợi.

## Edge case và cạm bẫy

- **`highWaterMark: 0`.** `ready` treo ngay từ đầu. Người chờ `ready` trước lần ghi đầu tiên sẽ chờ mãi, vì hàng đợi rỗng không bao giờ "vơi". Chuẩn cũng vậy. Dùng 0 chỉ khi bạn ghi trước rồi mới chờ.
- **Kích thước lẻ.** Đếm theo MB bằng số thực thì tổng có thể còn `1e-16` thay vì 0. Kẹp ở 0 như Facebook, hoặc đếm bằng số nguyên (byte).
- **Bỏ quên promise của `write`.** Khi luồng lỗi, mọi promise `write` đang chờ bị từ chối. Không gắn `.catch` thì mỗi cái là một cảnh báo. `writeAll` gắn sẵn.
- **Ghi sau khi `close`.** Bị từ chối với `TypeError`. Nếu có nhiều nhà sản xuất, đóng khi người cuối cùng xong.
- **`abort` khi đang ghi.** Lần ghi đang chạy vẫn tiếp tục ở sink (không thể hủy một `fetch` đã gửi nếu sink không hỗ trợ). Truyền `AbortSignal` vào sink nếu cần dừng thật.

## Dùng trong dự án

```ts
import { createWritableQueue } from './writableQueue';

// Tải file lên theo khối 1 MB, tối đa 4 MB đang chờ trong bộ nhớ.
async function upload(file: File, uploadId: string) {
  let part = 0;
  const q = createWritableQueue<Blob>(
    {
      async write(blob) {
        const n = part++;
        const r = await fetch(`/upload/${uploadId}/${n}`, { method: 'PUT', body: blob });
        if (!r.ok) throw new Error(`Khối ${n} lỗi ${r.status}`);
      },
      close: () => fetch(`/upload/${uploadId}/done`, { method: 'POST' }).then(() => undefined),
    },
    { highWaterMark: 4 * 1024 * 1024, size: (b) => b.size },
  );
  for (let off = 0; off < file.size; off += 1024 * 1024) {
    await q.ready;
    q.write(file.slice(off, off + 1024 * 1024)).catch(() => {});
  }
  await q.close();
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createWritableQueue } from './writableQueue';

const tick = () => new Promise((r) => setTimeout(r, 0));

test('chunk đang ghi vẫn tính vào hàng đợi', async () => {
  let release!: () => void;
  const q = createWritableQueue({ write: () => new Promise<void>((r) => (release = r)) }, { highWaterMark: 1 });
  await tick();
  q.write('a');
  await tick();
  expect(q.desiredSize).toBe(0);
  release();
  await tick();
  expect(q.desiredSize).toBe(1);
});

test('close chạy sau mọi lần ghi trước', async () => {
  const log: string[] = [];
  const q = createWritableQueue<string>({ write: async (c) => void log.push(c), close: () => void log.push('close') });
  q.write('a');
  q.write('b');
  await q.close();
  expect(log).toEqual(['a', 'b', 'close']);
});

test('size ném lỗi làm hỏng cả luồng', async () => {
  const q = createWritableQueue<string>({ write() {} }, { size: () => { throw new Error('x'); } });
  await expect(q.write('a')).rejects.toThrow('x');
  expect(q.state).toBe('errored');
  expect(q.desiredSize).toBeNull();
});
```

:::

## So với thư viện và chuẩn web

- **WHATWG Streams Standard**: `WritableStream`, `WritableStreamDefaultWriter` (`ready`, `desiredSize`), `CountQueuingStrategy` và `ByteLengthQueuingStrategy` là bản đầy đủ của những gì ở đây.
- **`ReadableStream.prototype.pipeTo`** tự chờ `ready` của đích, nên áp lực ngược đi xuyên suốt từ nguồn tới đích mà không cần viết vòng lặp.
- **Node.js `stream.Writable`** dùng cùng ý tưởng với tên khác: `highWaterMark`, `write()` trả `false` khi phải chậm lại, sự kiện `'drain'` thay cho `ready`.
- **`web-streams-polyfill`** là polyfill hiện đại, theo sát chuẩn, cho môi trường thiếu `WritableStream`.
- **`p-queue`** giới hạn số tác vụ đồng thời với `onEmpty`/`onSizeLessThan`, gần giống `ready` nhưng không có khái niệm kích thước chunk.
- Trong series: [#93](/blogs/facebook-pausable-range-stream) (áp lực ngược phía đọc với `ReadableStream` kiểu pull), [#62](/blogs/facebook-resumable-upload) (tải lên tiếp tục được).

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
- **#161 Áp lực ngược phía ghi: highWaterMark và ready** (bài này)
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




