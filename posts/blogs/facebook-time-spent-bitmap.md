---
title: 'Học từ Facebook #23: Đo thời gian dùng bằng bitmap 64 giây'
description: 'Facebook ghi thời gian người dùng thật sự hoạt động bằng một bit mỗi giây, gói 64 giây vào 2 số nguyên, và lấy mẫu theo crc32(userId) % 2003 mà không cần random.'
date: '2026-10-27T16:06'
series: facebook
seriesOrder: 23
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-time-spent.png
tags: ['facebook', 'analytics', 'performance', 'logging']
---

"Người dùng ở trên trang bao lâu?" là một trong những con số được hỏi nhiều nhất. Cách đo phổ biến lại sai theo nhiều kiểu:

- **Lấy giờ rời trang trừ giờ vào trang.** Tab mở cả ngày dưới nền cũng thành "8 tiếng sử dụng".
- **Gửi một sự kiện cho mỗi lần rê chuột, cuộn, gõ phím.** Một phút lướt feed sinh ra hàng trăm sự kiện, tốn băng thông và tiền lưu trữ.
- **Ping mỗi 5 giây khi tab đang hiển thị.** Đếm cả lúc người dùng bỏ đi pha cà phê.

Facebook đo "giây có hoạt động" bằng một cấu trúc rất nhỏ: mỗi giây có ít nhất một hoạt động thì bật **một bit**. 64 giây gói gọn trong 2 số nguyên 32-bit. Kèm theo đó là một cách lấy mẫu "giây hoạt động tức thời" không cần số ngẫu nhiên.

> [!TIP]
> **Tóm tắt**
> - Mỗi giây có hoạt động bật bit `offset` trong cửa sổ 64 giây: `bits[offset >> 5] |= 1 << (offset & 31)`. Nhiều sự kiện trong cùng một giây chỉ tính một lần.
> - Cửa sổ đầu tiên đóng sau 8 giây và gửi ngay; các cửa sổ sau đóng sau 64 giây. Payload chỉ khoảng 80 byte.
> - Mousemove/scroll được throttle 500ms; mousemove có toạ độ y hệt lần trước bị bỏ (đó là sự kiện giả khi nội dung cuộn dưới con trỏ đứng yên).
> - Lấy mẫu: user chỉ báo các giây có `giây % 2003 === crc32(userId) % 2003`. Bản gốc có lỗi điều kiện làm mọi người chưa đăng nhập dồn vào cùng một giây.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/time-spent" title="Demo time-spent" loading="lazy" style="height: 1300px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/time-spent" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/timeSpent.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/timeSpent.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Có ba module trong bundle `3.js` của [facebook-codebase](https://github.com/hunghg255/facebook-codebase): `TimeSpentArray` (cấu trúc bitmap), `CometTimeSpentBitArrayLogger` (nối bitmap với Banzai, hệ thống gom log đã nói ở [bài #7](/blogs/facebook-batch-logger)), và `TimeSpentImmediateActiveSecondsLoggerComet` (lấy mẫu). Nguồn sự kiện là `CometTimeSpentEventListener.react` (`2.js`).

### Bật bit

```js
var g = 2, h = g * 32;           // 2 số nguyên = 64 giây
function C(sec) {                 // ghi một giây có hoạt động
  var b = sec - m;                // m = giây bắt đầu cửa sổ
  (b < 0 || b >= h) && v();       // lệch khỏi cửa sổ (kể cả đồng hồ lùi): gửi cửa sổ cũ
  !o ? y(sec)                     // chưa có cửa sổ: mở cửa sổ mới, bit 0 bật sẵn
     : (o[b >> 5] |= 1 << (b & 31), p = b + 1, q += 1, n = sec * 1e3);
}
function B(ms) {
  if (ms >= n && ms - n < 1e3) return;   // cùng giây với lần ghi trước: bỏ
  C(Math.floor(ms / 1e3));
}
```

`o` là mảng 2 số, `p` là độ dài cửa sổ tính tới giây cuối có hoạt động, `q` (`tos_cum`) đếm tổng số giây hoạt động trong phiên, `r` (`tos_seq`) là số thứ tự cửa sổ.

### Khi nào gửi

Cửa sổ mở bằng `y()`, đặt một timer theo cấu hình `TimeSpentWWWCometConfig`:

```js
"CONFIG": { "0_delay": 0, "0_timeout": 8, "delay": 1000, "timeout": 64 }
```

Cửa sổ số 0 đóng sau **8 giây** và gửi với độ trễ Banzai 0: server biết ngay phiên đã bắt đầu. Các cửa sổ sau đóng sau 64 giây, gửi với độ trễ 1 giây (đi chung lô với log khác). Ngoài timer, cửa sổ còn được gửi khi:

- hoạt động mới nằm ngoài 64 giây của cửa sổ;
- `WebSession` đổi id (`CometTimeSpentBitArrayLogger` so id mỗi lần có hoạt động);
- Banzai phát sự kiện `SHUTDOWN` (trang sắp đóng).

Lúc gửi, `tos_len` được kéo dài tới **thời điểm gửi** (`Math.ceil(now/1000 - m)`, tối đa 64), không chỉ tới giây hoạt động cuối. Các giây cuối là bit 0: server biết người dùng *có mặt* nhưng *không hoạt động*, khác với "không có dữ liệu".

### Nguồn sự kiện

```js
const k = CometThrottle(function (e) {
  if (e instanceof MouseEvent) {
    if (/^mouse(enter|leave|move|out|over)$/.test(e.type) && e.pageX === lastX && e.pageY === lastY) return;
    lastX = e.pageX; lastY = e.pageY;
  }
  updateTimeSpentArray(Date.now());
}, 500, { leading: true, trailing: false });
// <CometEventListener capture onClick={j} onFocus={j} onKeyDown={j} onMouseMove={k} onScroll={k} passive target="window" />
```

Click, focus, keydown báo ngay. Mousemove và scroll throttle 500ms. Điều kiện so `pageX/pageY` bắt một chi tiết tinh tế: khi nội dung cuộn hoặc đổi layout dưới con trỏ đứng yên, trình duyệt vẫn bắn `mouseover`/`mousemove` với cùng toạ độ trang. Không lọc thì một feed tự tải thêm cũng tính là "người dùng hoạt động".

### Lấy mẫu "giây hoạt động tức thời"

Bitmap được gửi theo lô, có thể trễ hơn một phút. Để có tín hiệu gần thời gian thực (bao nhiêu người đang hoạt động *ngay giây này*), FB gửi thêm một sự kiện nhỏ, nhưng chỉ cho một phần rất nhỏ số giây:

```js
var i = CurrentUser.getID(),
    j = i !== "" || i !== "0" ? 2003 : 0,      // bật lấy mẫu?
    k = (crc32(i) >>> 0) % j;                    // bucket của user
function m(ms) { return j > 0 && Math.floor(ms / 1e3) % j === k; }
```

Mỗi user có một "pha" cố định trong chu kỳ 2003 giây (khoảng 33 phút) và chỉ báo đúng giây có số dư bằng pha đó. Với hàng triệu user, các pha rải đều, nên server nhận được dòng mẫu liên tục, mỗi giây vài báo cáo, mà client không cần gọi `Math.random()`. 2003 là số nguyên tố, có lẽ để chu kỳ không trùng nhịp với các chu kỳ khác (phút, giờ).

**Bug:** `i !== "" || i !== "0"` luôn đúng (không chuỗi nào vừa bằng `""` vừa bằng `"0"`). Ý định có lẽ là `&&`: tắt lấy mẫu cho người chưa đăng nhập. Hậu quả: mọi user id `"0"` có cùng bucket `crc32("0") % 2003`, cùng báo trong **một** giây duy nhất của chu kỳ. Demo ở trên mô phỏng 10.000 user với 30% chưa đăng nhập: giây đó nhận khoảng 3.000 báo cáo, các giây khác chỉ khoảng 3–4.

## Bên trong trình duyệt: phép toán bit trong JavaScript

JavaScript lưu số dạng float 64-bit, nhưng các toán tử bit (`|`, `&`, `<<`, `>>`) ép về số nguyên **có dấu** 32-bit. `1 << 31` ra `-2147483648`. Bitmap vẫn đúng khi gửi đi dưới dạng số âm, nhưng dễ gây nhầm khi đọc. Bản viết lại thêm `>>> 0` (dịch không dấu 0 bit) để giữ số không âm.

```mermaid
flowchart LR
  E["click / keydown / focus"] --> U["update(now)"]
  M["mousemove / scroll"] --> T["throttle 500ms, bỏ toạ độ trùng"] --> U
  U --> D{"Cùng giây với lần trước?"}
  D -- "có" --> X["Bỏ qua"]
  D -- "không" --> W{"Trong cửa sổ 64 giây?"}
  W -- "có" --> B["Bật bit offset"]
  W -- "không" --> S["Gửi cửa sổ cũ, mở cửa sổ mới"]
  TM["Timer 8s rồi 64s"] --> SH["Gửi: start_time, tos_array, tos_len, tos_seq, tos_cum"]
```

## Viết lại

Phần lõi của tracker: gửi, mở cửa sổ, ghi một giây:

```ts title=src/lib/timeSpent.ts
  function snapshot(): TimeSpentPayload | null {
    if (!bits) return null;
    return { start_time: startSecond, tos_array: [bits[0], bits[1]], tos_len: length, tos_seq: seq, tos_cum: cumulative };
  }

  /** Đóng cửa sổ hiện tại và gửi đi (khi hết giờ, ra ngoài cửa sổ, đổi phiên, đóng tab). */
  function ship() {
    if (bits) {
      const t = now();
      // kéo dài tới "bây giờ" để server biết cửa sổ quan sát được bao lâu (các giây cuối là 0)
      if (t > lastActivityMs) length = Math.min(WINDOW_SECONDS, Math.ceil(t / 1000 - startSecond));
      onShip(snapshot()!, shipDelayMs);
    }
    clearTimer();
    bits = null;
    notify();
  }

  function openWindow(second: number) {
    startSecond = second;
    lastActivityMs = second * 1000;
    bits = [1, 0]; // giây đầu tiên của cửa sổ chính là giây có hoạt động
    length = 1;
    cumulative += 1;
    seq += 1;
    const config = windowConfig(seq);
    shipDelayMs = config.shipDelayMs;
    timer = setTimeout(ship, Math.min(config.timeoutSeconds, WINDOW_SECONDS) * 1000);
  }

  function recordSecond(second: number) {
    const offset = second - startSecond;
    if (bits && (offset < 0 || offset >= WINDOW_SECONDS)) ship(); // lệch khỏi cửa sổ (kể cả đồng hồ lùi)
    if (!bits) {
      openWindow(second);
    } else {
      // >>> 0 giữ số không âm khi bật bit 31
      bits[offset >> 5] = (bits[offset >> 5] | (1 << (offset & 31))) >>> 0;
      length = offset + 1;
      cumulative += 1;
      lastActivityMs = second * 1000;
    }
    notify();
  }
```

`listenForActivity` làm đúng như `CometTimeSpentEventListener` ở trên (click/focus/keydown báo ngay, mousemove/scroll throttle 500ms, bỏ toạ độ trùng), xem trong file đầy đủ. Lấy mẫu theo bucket:

```ts title=src/lib/timeSpent.ts
/**
 * Mỗi user chỉ báo các giây có `floor(t/1000) % modulo === crc32(userId) % modulo`
 * (FB: modulo 2003, số nguyên tố). Không cần random: mỗi user lệch pha một cách ổn định,
 * cả hệ thống nhận mẫu rải đều theo thời gian, khoảng 1/2003 số giây của mỗi người.
 *
 * Khác bản gốc: FB viết `id !== "" || id !== "0"` (luôn đúng), nên mọi người chưa đăng nhập
 * (id "0") dùng chung một bucket và báo cùng một giây. Ở đây user ẩn danh không được lấy mẫu.
 */
export function createActiveSecondSampler(userId: string, modulo = 2003) {
  const enabled = userId !== '' && userId !== '0';
  const bucket = enabled ? crc32(userId) % modulo : -1;
  let lastSecond = -1;
  return {
    bucket,
    /** true nếu giây chứa `ms` là giây user này phải báo (mỗi giây tối đa một lần). */
    shouldReport(ms: number) {
      const second = Math.floor(ms / 1000);
      if (!enabled || second === lastSecond) return false;
      lastSecond = second;
      return second % modulo === bucket;
    },
  };
}
```

::: spoiler Xem toàn bộ src/lib/timeSpent.ts

```ts title=src/lib/timeSpent.ts
/**
 * Đo "thời gian thực sự dùng" bằng bitmap: mỗi giây có hoạt động bật một bit,
 * cả cửa sổ 64 giây nằm gọn trong 2 số 32-bit (ý tưởng từ TimeSpentArray,
 * CometTimeSpentEventListener và TimeSpentImmediateActiveSecondsLoggerComet của Facebook).
 */

export const WINDOW_SECONDS = 64; // 2 × 32 bit

export interface TimeSpentPayload {
  /** giây (unix) bắt đầu cửa sổ */
  start_time: number;
  /** 2 số 32-bit: bit i bật = giây start_time + i có hoạt động */
  tos_array: [number, number];
  /** cửa sổ dài bao nhiêu giây tính tới lúc gửi (≤ 64) */
  tos_len: number;
  /** số thứ tự cửa sổ trong phiên: 0, 1, 2… */
  tos_seq: number;
  /** tổng số giây hoạt động đã ghi trong phiên */
  tos_cum: number;
}

export interface WindowConfig {
  /** cửa sổ tự đóng sau bấy nhiêu giây kể từ lúc mở */
  timeoutSeconds: number;
  /** độ trễ cho phép khi gửi (đưa cho batch logger) */
  shipDelayMs: number;
}

/** Cấu hình thật của Facebook (TimeSpentWWWCometConfig): cửa sổ đầu 8s gửi ngay, sau đó 64s. */
export const FB_WINDOW_CONFIG = (seq: number): WindowConfig =>
  seq === 0 ? { timeoutSeconds: 8, shipDelayMs: 0 } : { timeoutSeconds: 64, shipDelayMs: 1000 };

export interface TimeSpentTrackerOptions {
  onShip: (payload: TimeSpentPayload, shipDelayMs: number) => void;
  windowConfig?: (seq: number) => WindowConfig;
  now?: () => number;
}

export function createTimeSpentTracker({ onShip, windowConfig = FB_WINDOW_CONFIG, now = Date.now }: TimeSpentTrackerOptions) {
  let bits: [number, number] | null = null;
  let startSecond = 0;
  let lastActivityMs = 0;
  let length = 0;
  let seq = -1;
  let cumulative = 0;
  let shipDelayMs = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  // ảnh chụp ổn định giữa các lần đổi (useSyncExternalStore cần cùng object nếu không có gì đổi)
  let cached: TimeSpentPayload | null = null;
  const notify = () => {
    cached = snapshot();
    listeners.forEach((l) => l());
  };

  function clearTimer() {
    if (timer != null) clearTimeout(timer);
    timer = null;
  }

  function snapshot(): TimeSpentPayload | null {
    if (!bits) return null;
    return { start_time: startSecond, tos_array: [bits[0], bits[1]], tos_len: length, tos_seq: seq, tos_cum: cumulative };
  }

  /** Đóng cửa sổ hiện tại và gửi đi (khi hết giờ, ra ngoài cửa sổ, đổi phiên, đóng tab). */
  function ship() {
    if (bits) {
      const t = now();
      // kéo dài tới "bây giờ" để server biết cửa sổ quan sát được bao lâu (các giây cuối là 0)
      if (t > lastActivityMs) length = Math.min(WINDOW_SECONDS, Math.ceil(t / 1000 - startSecond));
      onShip(snapshot()!, shipDelayMs);
    }
    clearTimer();
    bits = null;
    notify();
  }

  function openWindow(second: number) {
    startSecond = second;
    lastActivityMs = second * 1000;
    bits = [1, 0]; // giây đầu tiên của cửa sổ chính là giây có hoạt động
    length = 1;
    cumulative += 1;
    seq += 1;
    const config = windowConfig(seq);
    shipDelayMs = config.shipDelayMs;
    timer = setTimeout(ship, Math.min(config.timeoutSeconds, WINDOW_SECONDS) * 1000);
  }

  function recordSecond(second: number) {
    const offset = second - startSecond;
    if (bits && (offset < 0 || offset >= WINDOW_SECONDS)) ship(); // lệch khỏi cửa sổ (kể cả đồng hồ lùi)
    if (!bits) {
      openWindow(second);
    } else {
      // >>> 0 giữ số không âm khi bật bit 31
      bits[offset >> 5] = (bits[offset >> 5] | (1 << (offset & 31))) >>> 0;
      length = offset + 1;
      cumulative += 1;
      lastActivityMs = second * 1000;
    }
    notify();
  }

  return {
    /** Báo có hoạt động tại thời điểm `ms`. Nhiều sự kiện trong cùng một giây chỉ tính một lần. */
    update(ms = now()) {
      if (bits && ms >= lastActivityMs && ms - lastActivityMs < 1000) return;
      recordSecond(Math.floor(ms / 1000));
    },
    ship,
    get: () => cached,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    destroy() {
      clearTimer();
      listeners.clear();
    },
  };
}

export type TimeSpentTracker = ReturnType<typeof createTimeSpentTracker>;

/** Giải bitmap ra danh sách giây có hoạt động (để debug hoặc phía server). */
export function activeSeconds(p: Pick<TimeSpentPayload, 'tos_array' | 'tos_len'>): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.tos_len; i++) if ((p.tos_array[i >> 5] >>> (i & 31)) & 1) out.push(i);
  return out;
}

/**
 * Nghe hoạt động của người dùng như CometTimeSpentEventListener:
 * click/focus/keydown báo ngay; mousemove/scroll throttle 500ms (leading).
 * Bỏ mousemove "giả": nội dung cuộn dưới con trỏ đứng yên vẫn bắn mouse event với cùng pageX/pageY.
 */
export function listenForActivity(onActivity: () => void, target: Window = window, throttleMs = 500) {
  let lastX: number | null = null;
  let lastY: number | null = null;
  let lastThrottled = -Infinity;
  const immediate = () => onActivity();
  const throttled = (event: Event) => {
    if (event instanceof MouseEvent && /^mouse(enter|leave|move|out|over)$/.test(event.type)) {
      if (event.pageX === lastX && event.pageY === lastY) return;
      lastX = event.pageX;
      lastY = event.pageY;
    }
    const t = performance.now();
    if (t - lastThrottled < throttleMs) return;
    lastThrottled = t;
    onActivity();
  };
  const opts = { capture: true, passive: true } as const;
  const immediateEvents = ['click', 'focus', 'keydown'] as const;
  const throttledEvents = ['mousemove', 'scroll', 'pointermove'] as const;
  immediateEvents.forEach((e) => target.addEventListener(e, immediate, opts));
  throttledEvents.forEach((e) => target.addEventListener(e, throttled, opts));
  return () => {
    immediateEvents.forEach((e) => target.removeEventListener(e, immediate, opts));
    throttledEvents.forEach((e) => target.removeEventListener(e, throttled, opts));
  };
}

// ---- Lấy mẫu "giây hoạt động" theo bucket cố định của từng user ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(text: string): number {
  let crc = 0xffffffff;
  for (const byte of new TextEncoder().encode(text)) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Mỗi user chỉ báo các giây có `floor(t/1000) % modulo === crc32(userId) % modulo`
 * (FB: modulo 2003, số nguyên tố). Không cần random: mỗi user lệch pha một cách ổn định,
 * cả hệ thống nhận mẫu rải đều theo thời gian, khoảng 1/2003 số giây của mỗi người.
 *
 * Khác bản gốc: FB viết `id !== "" || id !== "0"` (luôn đúng), nên mọi người chưa đăng nhập
 * (id "0") dùng chung một bucket và báo cùng một giây. Ở đây user ẩn danh không được lấy mẫu.
 */
export function createActiveSecondSampler(userId: string, modulo = 2003) {
  const enabled = userId !== '' && userId !== '0';
  const bucket = enabled ? crc32(userId) % modulo : -1;
  let lastSecond = -1;
  return {
    bucket,
    /** true nếu giây chứa `ms` là giây user này phải báo (mỗi giây tối đa một lần). */
    shouldReport(ms: number) {
      const second = Math.floor(ms / 1000);
      if (!enabled || second === lastSecond) return false;
      lastSecond = second;
      return second % modulo === bucket;
    },
  };
}
```

:::

**Khác bản gốc:**

- Sửa điều kiện lấy mẫu: user rỗng hoặc `"0"` không được lấy mẫu.
- Bit thứ 31 được giữ là số không âm (`>>> 0`).
- Nghe thêm `pointermove` để bắt cảm ứng; FB có lẽ nhận tín hiệu cảm ứng qua `scroll`/`click`.
- `get()` trả về ảnh chụp được cache, để dùng trực tiếp với `useSyncExternalStore` mà không render vòng lặp.

## Đi qua code

- `update(ms)` bỏ qua nếu vẫn trong cùng giây với lần ghi trước. Đây là lý do tracker gần như không tốn gì dù mousemove bắn hàng trăm lần mỗi giây: sau throttle chỉ còn tối đa 2 lần/giây, sau bộ lọc giây chỉ còn 1.
- `recordSecond` tính `offset` so với đầu cửa sổ. Lệch ra ngoài `[0, 64)` (người dùng quay lại sau 2 phút, hoặc đồng hồ máy bị chỉnh lùi) thì gửi cửa sổ cũ và mở cửa sổ mới tại giây hiện tại.
- `openWindow` bật sẵn bit 0: cửa sổ chỉ mở khi có hoạt động, nên giây đầu tiên luôn là giây hoạt động. Timer được đặt một lần lúc mở, **không** gia hạn theo hoạt động: cửa sổ có độ dài cố định, server dễ ghép các cửa sổ liên tiếp.
- `ship` kéo `tos_len` tới hiện tại và gọi `onShip(payload, delay)`. Bạn nối `onShip` với bộ gom log của mình (ví dụ `createBatchLogger` ở bài #7, mức `vital` cho cửa sổ đầu).

## Tại sao không làm cách khác?

- **Mảng timestamp.** `[1700000000, 1700000001, …]` cho 64 giây tốn tới hàng trăm byte; bitmap luôn là 2 số.
- **Đếm số giây hoạt động.** Gọn hơn nữa, nhưng mất thông tin phân bố: 10 giây liên tục khác với 10 giây rải trong một phút. Bitmap giữ được cả hai, server muốn tính gì cũng được.
- **`setInterval` 1 giây kiểm tra "có hoạt động không".** Timer chạy cả khi tab ẩn (dù bị trình duyệt giãn ra), tốn pin. Bitmap chỉ làm việc khi có sự kiện.
- **Random sampling (`Math.random() < 1/2003`).** Cho ra cùng tỉ lệ, nhưng mỗi user có thể báo nhiều giây liên tiếp rồi im rất lâu. Bucket cố định đảm bảo mỗi user báo đều đặn đúng 1 lần mỗi chu kỳ, và server có thể tính ngược "user này đang hoạt động trong chu kỳ đó".

## Edge case và cạm bẫy

- **Tab bị đóng giữa cửa sổ.** Phải gửi khi `visibilitychange` sang `hidden` và khi `pagehide` (bằng `sendBeacon` hoặc `fetch keepalive`), không thì mất tối đa 64 giây cuối. Demo gọi `tracker.ship()` ở hai sự kiện này.
- **Đồng hồ máy sai.** `start_time` lấy từ đồng hồ client. Server nên so với thời điểm nhận để phát hiện lệch, giống `sentAt` ở bài #7.
- **Nhiều tab.** Mỗi tab có tracker riêng, cùng một giây có thể được đếm ở hai tab. Server ghép theo session/user nếu cần con số "giây duy nhất".
- **Iframe.** `CometTimeSpentBitArrayLogger.init` thoát ngay nếu đang chạy trong iframe (`isInIframe()`), tránh đếm trùng với trang chứa nó.
- **Quyền riêng tư.** Đây vẫn là theo dõi hành vi. Tôn trọng lựa chọn đồng ý (consent) của người dùng trước khi bật.

## Dùng trong dự án

```ts
const tracker = createTimeSpentTracker({
  onShip: (payload, delay) => logger.log('time_spent', payload, delay === 0 ? 'vital' : 'basic'),
});
const stop = listenForActivity(() => tracker.update());
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && tracker.ship());
window.addEventListener('pagehide', () => tracker.ship());

const sampler = createActiveSecondSampler(currentUser.id);
listenForActivity(() => sampler.shouldReport(Date.now()) && navigator.sendBeacon('/ias', String(Date.now())));
```

Phía server, giải `tos_array` bằng `activeSeconds()` (hoặc phép bit tương đương) rồi cộng dồn theo ngày.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeSeconds, crc32, createActiveSecondSampler, createTimeSpentTracker, type TimeSpentPayload } from './timeSpent';

describe('createTimeSpentTracker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
  });
  afterEach(() => vi.useRealTimers());

  it('mỗi giây một bit, nhiều sự kiện trong cùng giây chỉ tính một lần', () => {
    const t = createTimeSpentTracker({ onShip: () => {} });
    t.update(); // giây 0
    vi.advanceTimersByTime(300);
    t.update(); // vẫn giây 0
    vi.advanceTimersByTime(2000);
    t.update(); // giây 2
    expect(activeSeconds(t.get()!)).toEqual([0, 2]);
    expect(t.get()!.tos_cum).toBe(2);
  });

  it('cửa sổ đầu tự gửi sau 8 giây, tos_len kéo tới lúc gửi', () => {
    const shipped: [TimeSpentPayload, number][] = [];
    const t = createTimeSpentTracker({ onShip: (p, d) => shipped.push([p, d]) });
    t.update();
    vi.advanceTimersByTime(8000);
    expect(shipped).toHaveLength(1);
    expect(shipped[0][0]).toMatchObject({ tos_seq: 0, tos_len: 8, tos_array: [1, 0] });
    expect(shipped[0][1]).toBe(0); // cửa sổ đầu gửi ngay
    expect(t.get()).toBeNull();
  });

  it('hoạt động nằm ngoài 64 giây thì gửi cửa sổ cũ và mở cửa sổ mới', () => {
    const shipped: TimeSpentPayload[] = [];
    const t = createTimeSpentTracker({ onShip: (p) => shipped.push(p), windowConfig: () => ({ timeoutSeconds: 999, shipDelayMs: 0 }) });
    t.update(Date.now());
    t.update(Date.now() + 63_000);
    t.update(Date.now() + 64_000);
    expect(shipped).toHaveLength(1);
    expect(activeSeconds(shipped[0])).toEqual([0, 63]);
    expect(shipped[0].tos_array[1] >>> 31).toBe(1); // bit 63 = bit 31 của số thứ hai
    expect(t.get()!.tos_seq).toBe(1);
  });
});

describe('createActiveSecondSampler', () => {
  it('crc32 đúng giá trị chuẩn', () => {
    expect(crc32('123456789')).toBe(0xcbf43926);
  });

  it('mỗi user báo đúng 1 giây trong mỗi chu kỳ 2003 giây', () => {
    const s = createActiveSecondSampler('100042');
    let reports = 0;
    for (let sec = 0; sec < 2003 * 3; sec++) if (s.shouldReport(sec * 1000)) reports++;
    expect(reports).toBe(3);
  });

  it('user chưa đăng nhập không bị lấy mẫu', () => {
    const s = createActiveSecondSampler('0');
    expect(Array.from({ length: 2003 }, (_, i) => s.shouldReport(i * 1000)).some(Boolean)).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- Google Analytics 4 có chỉ số "engagement time", tính khi trang ở foreground và có focus, gửi kèm sự kiện. Cách tính chi tiết không công khai đầy đủ, nên khó so trực tiếp.
- [Idle Detection API](https://developer.mozilla.org/docs/Web/API/Idle_Detection_API) cho biết người dùng có đang dùng **máy** hay không, cần xin quyền và chỉ có trên trình duyệt nhân Chromium (tính tới 10/2026). Nó trả lời câu hỏi khác: bitmap đo hoạt động **trong trang**.
- `document.visibilityState` và `document.hasFocus()` nên dùng kèm: tab ẩn thì chắc chắn không hoạt động, nhưng tab hiện chưa chắc có người nhìn.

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
- **#23 Đo thời gian dùng bằng bitmap 64 giây** (bài này)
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




