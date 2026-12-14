---
title: 'Học từ Facebook #144: Thanh tiến trình giả bằng một hàm mũ, và ba chỗ gãy của formatFileSize'
description: 'fakeProgress của Facebook vẽ tiến độ cho việc không báo được phần trăm: cứ 150 tới 500 ms lại tính 0,98 nhân (1 trừ e mũ âm t chia 2T), chạy nhanh lúc đầu, chậm dần, không bao giờ chạm 98%. Trình quản lý quảng cáo dùng nó cho giai đoạn khởi tạo và trộn với số mục đã đăng thật. Cùng nhóm tiện ích, formatFileSize chia theo luỹ thừa 1024 nhưng ném TypeError với số dưới 1, vượt mảng đơn vị với số quá lớn, và có thể in ra 1024 KB. Bài này đi qua cả hai và viết lại.'
date: '2026-12-14T00:40'
series: facebook
seriesOrder: 144
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-fake-progress-file-size.png
tags: ['facebook', 'progress', 'ux', 'intl', 'bugs']
---

Có những việc server không báo được tiến độ: một lời gọi API chạy năm giây rồi trả kết quả một lần, một bước "chuẩn bị" trước khi tải lên, một lệnh đăng hàng loạt mà bước đầu là xác thực toàn bộ. Hiện vòng xoay thì người dùng không biết còn bao lâu; hiện thanh đứng im ở 0% thì họ nghĩ trang treo. Nhiều sản phẩm chọn một thanh **giả**: chạy đều đều theo thời gian, chậm dần, chờ việc thật xong thì nhảy lên 100%.

Module `fakeProgress` (`64.js`) của Facebook làm đúng việc đó trong khoảng hai mươi dòng. Bài này đọc nó cùng một tiện ích nhỏ khác hay đi kèm giao diện tải lên: `formatFileSize` (`99.js`), hàm đổi số byte thành chữ như "1.5 MB".

> [!TIP]
> **Tóm tắt**
> - **Công thức**: `p = 0.98 × (1 − e^(−t / 2T))`, với `T` là số giây dự kiến. Tại `t = T` thanh ở khoảng 38,6%, tại `2T` khoảng 62%, tại `4T` khoảng 85%, và không bao giờ tới 98%.
> - **Nhịp**: mỗi bước cách nhau ngẫu nhiên 150 tới 500 ms, nên thanh nhích không đều như thật. Thời gian `t` là **tổng các khoảng đã hẹn**, không phải đồng hồ.
> - **API**: `fakeProgress(T, cb)` trả về `{ stop }`. Không có "xong"; người gọi tự đặt 100%.
> - **Dùng thật**: `AdsDraftPublishUIStore` gọi với `T = 0.75` cho giai đoạn khởi tạo, và tính tiến độ chung là `(tiến độ khởi tạo + số mục đã đăng) / (tổng số mục + 1)`.
> - **`formatFileSize`**: `b = floor(log|n| / log 1024)`, chia, làm tròn hai chữ số. Số trong khoảng (0, 1) cho `b = −1` và ném `TypeError`; từ `1024^7` trở lên vượt mảng đơn vị; `1023.999 KB` làm tròn thành `"1024 KB"`.
> - **Viết lại**: `startFakeProgress` có `complete()` và chọn đồng hồ thật hay tổng khoảng hẹn; `blendProgress` cho cách trộn; `formatFileSize` kẹp chỉ số, đẩy đơn vị khi làm tròn chạm 1024, định dạng số theo locale.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/fake-progress" title="Demo fake-progress" loading="lazy" style="height: 980px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/fake-progress" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fakeProgress.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fakeProgress.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### fakeProgress

Ba hằng số: trần `0.98`, bước ngắn nhất `150` ms, bước dài nhất `500` ms. Hàm `fakeProgress(expectedSec, callback)`:

```js
let timer, elapsed = 0;
function tick() {
  const p = CAP * (1 - Math.exp(-elapsed / (2 * expectedSec * 1000)));
  callback(p, elapsed);
  schedule();
}
function schedule() {
  const step = Math.random() * (MAX - MIN) + MIN;
  elapsed += step;
  timer = setTimeout(tick, step);
}
schedule();
return { stop: () => clearTimeout(timer) };
```

`elapsed` được cộng **trước** khi hẹn giờ, bằng đúng khoảng vừa hẹn. Hằng `1000` trong bản gốc đến từ `DateConsts.MS_PER_SEC`.

Người dùng duy nhất trong bộ mã là `AdsDraftPublishUIStore`, store của luồng "Đăng" trong trình soạn quảng cáo. Khi bắt đầu đăng, store gọi `fakeProgress(0.75, p => dispatch({ progress: p }))` và lưu `{ stop }` vào state. Mỗi lần có số liệu mới, tiến độ hiển thị được tính lại:

```js
progress = (initProgress + publishedCount) / (totalCount + 1);
```

Giai đoạn khởi tạo là **một phần** trong `totalCount + 1` phần. Trong lúc khởi tạo, phần đó chạy theo thanh giả; khi server trả về kết quả khởi tạo, store `stop()` thanh giả, đặt `initProgress = 1`, và từ đó mỗi mục đăng xong cộng thêm một phần thật.

### formatFileSize

```js
const LABELS = [B, KB, MB, GB, TB, PB, EB]; // mỗi cái là một hàm fbt: v => `${v} KB`
function formatFileSize(n) {
  if (n == undefined) return null;
  if (n === 0) return LABELS[0](0);
  const b = Math.floor(Math.log(Math.abs(n)) / Math.log(1024));
  const v = Math.round((n / Math.pow(1024, b)) * 100) / 100;
  return LABELS[b](v);
}
```

Mỗi nhãn là một chuỗi dịch qua `fbt` (thư viện dịch của Facebook), nên "KB" có thể được dịch theo ngôn ngữ. Trong bộ mã, `PEAppLogger` (bộ ghi log của Power Editor) dùng nó để cảnh báo khi một sự kiện log quá nặng: `"... is trying to log %s of data"`.

## Bên trong: vì sao một hàm mũ

Hàm `1 − e^(−x)` có ba tính chất hợp với thanh giả:

- **Bắt đầu dốc**: ngay giây đầu thanh đã nhích rõ, người dùng thấy có chuyện đang xảy ra.
- **Chậm dần đều**: mỗi khoảng thời gian bằng nhau, thanh đi được một **tỉ lệ** cố định của quãng còn lại. Không có điểm gãy để mắt bắt được.
- **Không bao giờ tới đích**: việc thật chậm gấp ba dự kiến thì thanh vẫn còn nhích, chỉ là rất chậm. Thanh tuyến tính sẽ chạm 100% rồi đứng im, tệ hơn nhiều.

Mẫu số `2T` quyết định tốc độ. Với `t = T` thì số mũ là `−0.5`, `1 − e^(−0.5) ≈ 0.393`, nhân `0.98` ra khoảng **38,6%**. Tức là nếu việc xong đúng như dự kiến, thanh mới đi hơn một phần ba rồi nhảy vọt lên 100%. Cú nhảy lớn ở cuối là cảm giác "nhanh hơn mình tưởng", dễ chịu hơn là thanh chạy tới 95% rồi đứng chờ.

Trần `0.98` là để thanh không bao giờ trông như đã xong khi chưa xong. Bước ngẫu nhiên 150 tới 500 ms làm thanh nhích theo nhịp không đều, giống tiến độ thật của mạng hơn là một hoạt ảnh CSS trơn tru.

## Bên trong: đồng hồ là tổng khoảng hẹn

`elapsed` cộng dồn **khoảng đã hẹn**, không đọc đồng hồ. Bình thường hai thứ gần như bằng nhau. Nhưng khi tab chạy nền, trình duyệt làm thưa `setTimeout` (Chrome giới hạn các bộ hẹn giờ ở tab ẩn ở mức khoảng một lần mỗi giây, và chặt hơn nữa sau một lúc). Mỗi lần `tick` vẫn chỉ cộng 150 tới 500 ms, trong khi thời gian thật đã trôi qua một giây hay lâu hơn. Quay lại tab, thanh đứng thấp hơn so với thời gian đã chờ.

Đây không hẳn là lỗi: có thể lập luận rằng tiến độ giả nên "dừng" khi người dùng không nhìn. Nhưng việc thật vẫn chạy ở nền, nên khi quay lại thì thanh thấp mà việc lại sắp xong, cú nhảy cuối càng lớn. Bản viết lại cho chọn: `clock: 'scheduled'` giữ hành vi gốc, `clock: 'wall'` (mặc định) đọc `performance.now()`.

## Bên trong: ba chỗ gãy của formatFileSize

Chạy đúng thuật toán trên Node (bản chép trong `formatFileSizeLegacy`):

| Đầu vào | Kết quả | Vì sao |
|---|---|---|
| `0.5` | `TypeError` | `log(0.5) < 0`, `b = −1`, `LABELS[-1]` là `undefined`, gọi nó thì ném |
| `1024 ** 7` | `TypeError` | `b = 7`, mảng chỉ tới chỉ số 6 (EB) |
| `1023.999 * 1024` | `"1024 KB"` | chọn đơn vị trước, làm tròn sau; `1023.999` làm tròn hai chữ số thành `1024` |
| `-2048` | `"-2 KB"` | đúng, nhờ `Math.abs` |

Hai lỗi đầu khó gặp với kích thước tệp thật, vì số byte là số nguyên và một exabyte là quá lớn. Nhưng hàm nhận `number`, và chỉ cần ai đó truyền kích thước đã chia sẵn (`size / 1024`), hay một giá trị trung bình, là có số lẻ dưới 1. Lỗi thứ ba thì xảy ra với số bình thường: mọi kích thước trong khoảng hẹp ngay dưới 1 MB in ra "1024 KB".

Thêm một chi tiết: số được ghép vào chuỗi bằng cách mặc định của JavaScript, luôn dùng dấu chấm thập phân. Người dùng tiếng Việt quen đọc "1,5 MB". Nhãn được dịch, con số thì không.

## Viết lại

::: spoiler `src/lib/fakeProgress.ts`: tiến độ giả có hoàn tất, trộn với bước thật, định dạng dung lượng

```ts
/**
 * Thanh tiến trình "giả" cho việc không báo được phần trăm, và định dạng dung lượng tệp.
 *
 * Viết lại từ ý tưởng của fakeProgress và formatFileSize trong code Facebook.
 *
 * fakeProgress: cứ 150 tới 500 ms (ngẫu nhiên) lại tính
 *   p = 0.98 * (1 - exp(-t / (2 * T)))
 * với T là thời gian dự kiến (giây). Thanh chạy nhanh lúc đầu, chậm dần, không bao
 * giờ chạm 98%. Khi việc thật xong, người gọi tự nhảy lên 100%.
 */

export const CAP = 0.98;

/** Tiến độ giả tại thời điểm elapsedMs, với thời gian dự kiến expectedSec. */
export function fakeProgressAt(elapsedMs: number, expectedSec: number, cap = CAP): number {
  if (expectedSec <= 0) return cap;
  return cap * (1 - Math.exp(-elapsedMs / (2 * expectedSec * 1000)));
}

/** Thời điểm (ms) đường cong đạt mức p; Infinity nếu p >= cap. */
export function timeToReach(p: number, expectedSec: number, cap = CAP): number {
  if (p >= cap) return Infinity;
  return -2 * expectedSec * 1000 * Math.log(1 - p / cap);
}

/**
 * Trộn một giai đoạn không đo được với các bước đếm được, như AdsDraftPublishUIStore:
 * giai đoạn khởi tạo (tiến độ giả, 0 tới 1) được tính là một phần trong total + 1 phần,
 * mỗi mục đã xong là một phần. Thanh không đứng im lúc đầu, cũng không chạy vượt việc thật.
 */
export function blendProgress(phase: number, done: number, total: number): number {
  if (total < 0) return 0;
  return Math.min(1, (Math.min(Math.max(phase, 0), 1) + Math.min(Math.max(done, 0), total)) / (total + 1));
}

export interface FakeProgressOptions {
  expectedSec: number;
  onProgress: (p: number, elapsedMs: number) => void;
  /**
   * 'scheduled' giống bản gốc: thời gian là tổng các khoảng đã hẹn, nên tab chạy nền
   * (setTimeout bị bóp xuống 1 lần/giây hoặc thưa hơn) thì thanh chạy chậm hơn thật.
   * 'wall' đọc đồng hồ, nên quay lại tab thấy thanh nhảy đúng chỗ.
   */
  clock?: 'scheduled' | 'wall';
  minStepMs?: number;
  maxStepMs?: number;
  random?: () => number;
  now?: () => number;
}

export interface FakeProgressHandle {
  stop(): void;
  /** Việc thật xong: báo 1 một lần rồi dừng. Bản gốc không có, người gọi tự lo. */
  complete(): void;
}

export function startFakeProgress(o: FakeProgressOptions): FakeProgressHandle {
  const min = o.minStepMs ?? 150;
  const max = o.maxStepMs ?? 500;
  const random = o.random ?? Math.random;
  const now = o.now ?? (() => performance.now());
  const clock = o.clock ?? 'wall';
  const t0 = now();
  let scheduled = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;

  const tick = () => {
    const elapsed = clock === 'wall' ? now() - t0 : scheduled;
    o.onProgress(fakeProgressAt(elapsed, o.expectedSec), elapsed);
    schedule();
  };
  const schedule = () => {
    if (done) return;
    const step = random() * (max - min) + min;
    scheduled += step;
    timer = setTimeout(tick, step);
  };
  schedule();

  return {
    stop() {
      done = true;
      clearTimeout(timer);
    },
    complete() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      o.onProgress(1, clock === 'wall' ? now() - t0 : scheduled);
    },
  };
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB'] as const;

/**
 * Chép đúng thuật toán bản gốc (bỏ phần dịch fbt) để demo thấy chỗ gãy:
 * - 0 < |n| < 1: log âm, chỉ số -1, gọi hàm undefined nên ném TypeError;
 * - n >= 1024^7: chỉ số 7, vượt mảng, cũng ném;
 * - làm tròn sau khi chia nên 1023.999 KB ra "1024 KB" thay vì "1 MB".
 */
export function formatFileSizeLegacy(n: number | null | undefined): string | null {
  if (n == undefined) return null;
  const fns = UNITS.map((u) => (v: number) => `${v} ${u}`);
  if (n === 0) return fns[0](0);
  const b = Math.floor(Math.log(Math.abs(n)) / Math.log(1024));
  const v = Math.round((n / Math.pow(1024, b)) * 100) / 100;
  return fns[b](v);
}

export interface FileSizeOptions {
  locale?: string;
  maximumFractionDigits?: number;
  /** 1024 (KiB kiểu Windows, như bản gốc) hoặc 1000 (kB kiểu macOS, chuẩn SI). */
  base?: 1024 | 1000;
}

/** Bản sửa: kẹp chỉ số, làm tròn trước rồi mới chọn đơn vị, số theo locale. */
export function formatFileSize(n: number, opts: FileSizeOptions = {}): string {
  const base = opts.base ?? 1024;
  const digits = opts.maximumFractionDigits ?? 2;
  const nf = new Intl.NumberFormat(opts.locale, { maximumFractionDigits: digits });
  if (!Number.isFinite(n)) return '?';
  const abs = Math.abs(n);
  if (abs < base) return `${nf.format(Math.round(n))} B`;
  let i = Math.min(Math.floor(Math.log(abs) / Math.log(base)), UNITS.length - 1);
  const scale = 10 ** digits;
  let v = Math.round((n / base ** i) * scale) / scale;
  // 1023.999 KB làm tròn thành 1024 KB: đẩy lên đơn vị kế tiếp.
  if (Math.abs(v) >= base && i < UNITS.length - 1) {
    i++;
    v = Math.round((n / base ** i) * scale) / scale;
  }
  return `${nf.format(v)} ${UNITS[i]}`;
}
```

:::

## Đi qua code

- **`fakeProgressAt(ms, T)`** là công thức, tách để vẽ đường cong và test. **`timeToReach(p, T)`** là hàm ngược: thanh cần bao lâu để tới mức `p`. Với `T = 10` giây, tới 90% mất khoảng 50 giây; tới 98% thì không bao giờ.
- **`startFakeProgress(opts)`** giữ nhịp ngẫu nhiên của bản gốc, cho tiêm `random` và `now` để test. `complete()` báo `1` một lần rồi dừng, để người gọi không phải tự nhớ đặt 100%. Gọi `stop()` hay `complete()` lần hai không làm gì.
- **`blendProgress(phase, done, total)`** là công thức của `AdsDraftPublishUIStore`, có kẹp giá trị đầu vào.
- **`formatFileSizeLegacy`** chép thuật toán gốc (bỏ phần dịch) để demo hiện đúng chỗ gãy.
- **`formatFileSize(n, opts)`**:
  - dưới một đơn vị thì in số byte làm tròn, không tính logarit;
  - kẹp chỉ số đơn vị ở EB;
  - làm tròn xong mà chạm `base` thì đẩy lên đơn vị kế tiếp;
  - dùng `Intl.NumberFormat` cho phần số, nên `vi` in ra "1,5 KB";
  - `base: 1000` cho cách tính SI.

## Tại sao không làm cách khác?

**Không hiện tiến độ, chỉ vòng xoay.** Đúng nhất về mặt trung thực, và hợp với việc dưới hai giây. Với việc dài hơn, vòng xoay không nói gì về thời gian còn lại, còn một thanh đang chuyển động ít nhất cho thấy trang chưa treo và việc đang tiến tới.

**Thanh tuyến tính theo thời gian dự kiến.** Dễ hiểu, nhưng việc chậm hơn dự kiến thì thanh chạm đích rồi đứng im, đúng điều cần tránh. Muốn tuyến tính thì phải có trần và có đoạn chậm dần ở cuối, và lúc đó đã gần thành hàm mũ.

**Hoạt ảnh CSS `transition: width 30s ease-out`.** Không cần JavaScript: đặt `width: 90%` và để trình duyệt chạy. Mất khả năng đổi tốc độ giữa chừng và khó trộn với tiến độ thật như `blendProgress`. Thanh tải trang kiểu NProgress dùng cách lai: JavaScript tăng dần với bước nhỏ dần, CSS làm mượt.

**`Intl.NumberFormat` với `style: 'unit'`.** `new Intl.NumberFormat('vi', { style: 'unit', unit: 'megabyte' })` in ra số và đơn vị theo locale. Nhưng chỉ có các đơn vị SI (kilobyte, megabyte, gigabyte, terabyte, petabyte, bit, byte), không có kibibyte, và tên viết tắt tuỳ locale. Hợp khi muốn theo chuẩn SI hoàn toàn.

## Edge case và cạm bẫy

- **Dự kiến sai nhiều.** Đặt `T` quá nhỏ thì thanh chạy tới 90% trong vài giây rồi bò. Đặt quá lớn thì thanh gần như đứng im và cú nhảy cuối rất lớn. Lấy `T` từ số liệu thật, ví dụ trung vị thời gian của việc đó trong log.
- **Quên dừng.** `setTimeout` lặp mãi nếu không gọi `stop()`. Trong React, dừng ở hàm dọn dẹp của `useEffect`; trong store như bản gốc, lưu `{ stop }` vào state và gọi trước khi đặt `null`.
- **Thông báo cho trình đọc màn hình.** `role="progressbar"` với `aria-valuenow` cập nhật liên tục có thể làm trình đọc màn hình đọc liên tục. Cập nhật `aria-valuenow` theo bước lớn (mỗi 10%) hoặc dùng `aria-busy` cho vùng đang tải.
- **KB hay KiB.** Windows hiển thị kích thước theo cơ số 1024 với nhãn "KB"; macOS từ bản 10.6 dùng cơ số 1000. Cùng một tệp có thể hiện "1,5 MB" ở nơi này và "1,57 MB" ở nơi kia. Chọn một cách và giữ nhất quán với nơi người dùng sẽ so.
- **Độ dài chuỗi không phải số byte.** `PEAppLogger` đo `JSON.stringify(d).length`, là số đơn vị UTF-16, rồi in ra như số byte. Với chữ không phải ASCII, số byte khi gửi qua mạng (UTF-8) lớn hơn. `new TextEncoder().encode(s).length` cho số byte UTF-8.
- **Số âm và không hữu hạn.** Bản viết lại in `?` cho `NaN` và `Infinity` thay vì ném lỗi; số âm giữ dấu.

## Dùng trong dự án

```tsx
import { useEffect, useState } from 'react';
import { blendProgress, formatFileSize, startFakeProgress } from './fakeProgress';

function PublishProgress({ total, done, initializing }: { total: number; done: number; initializing: boolean }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!initializing) {
      setPhase(1);
      return;
    }
    const h = startFakeProgress({ expectedSec: 0.75, onProgress: setPhase });
    return () => h.stop();
  }, [initializing]);
  const p = blendProgress(phase, done, total);
  return <progress value={p} max={1} aria-label={`Đã đăng ${done} trên ${total} mục`} />;
}

const label = formatFileSize(file.size, { locale: navigator.language }); // "1,5 MB" với vi
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { blendProgress, fakeProgressAt, formatFileSize, formatFileSizeLegacy, startFakeProgress } from './fakeProgress';

describe('fakeProgressAt', () => {
  it('tại t = T khoảng 38,6% và không bao giờ vượt trần', () => {
    expect(fakeProgressAt(10_000, 10)).toBeCloseTo(0.3856, 3);
    expect(fakeProgressAt(1e9, 10)).toBeLessThanOrEqual(0.98);
  });
});

describe('startFakeProgress', () => {
  it('complete báo 1 một lần rồi dừng', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const h = startFakeProgress({ expectedSec: 1, onProgress: (p) => seen.push(p), random: () => 0, clock: 'scheduled' });
    vi.advanceTimersByTime(450); // ba bước 150 ms
    h.complete();
    h.complete();
    vi.advanceTimersByTime(1000);
    expect(seen.length).toBe(4);
    expect(seen.at(-1)).toBe(1);
    vi.useRealTimers();
  });
});

describe('blendProgress', () => {
  it('giai đoạn khởi tạo là một phần trong total + 1', () => {
    expect(blendProgress(0.5, 0, 4)).toBe(0.1);
    expect(blendProgress(1, 4, 4)).toBe(1);
  });
});

describe('formatFileSize', () => {
  it('bản gốc gãy ở ba chỗ', () => {
    expect(() => formatFileSizeLegacy(0.5)).toThrow(TypeError);
    expect(() => formatFileSizeLegacy(1024 ** 7)).toThrow(TypeError);
    expect(formatFileSizeLegacy(1023.999 * 1024)).toBe('1024 KB');
  });
  it('bản sửa', () => {
    expect(formatFileSize(0.5)).toBe('1 B');
    expect(formatFileSize(1023.999 * 1024)).toBe('1 MB');
    expect(formatFileSize(1536, { locale: 'vi' })).toBe('1,5 KB');
    expect(formatFileSize(1024 ** 7)).toBe('1,024 EB');
  });
});
```

:::

## So với thư viện và chuẩn web

- **`<progress>`** không có `value` thì là thanh "không xác định" (hoạt ảnh chạy qua lại), có `value` thì là thanh xác định. Thanh giả là cách biến loại thứ nhất thành loại thứ hai.
- **NProgress** (npm) là thanh tải trang mỏng ở mép trên, tăng dần với bước nhỏ dần và dừng trước 100% cho tới khi gọi `done()`, cùng tinh thần với `fakeProgress`.
- **`pretty-bytes`** và **`filesize`** (npm) định dạng dung lượng, có tuỳ chọn SI hay nhị phân, có locale. `filesize` hỗ trợ cả nhãn KiB, MiB.
- **IEC 80000-13** định nghĩa KiB, MiB (cơ số 1024) để tách khỏi kB, MB (cơ số 1000).
- Trong series: [#62](/blogs/facebook-resumable-upload) (tải lên tiếp tục được), [#104](/blogs/facebook-locale-validation-bugs) (lỗi kiểm tra theo locale), [#124](/blogs/facebook-compact-number) (số rút gọn kiểu 1,2K).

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
- **#144 Thanh tiến trình giả và dung lượng tệp** (bài này)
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




