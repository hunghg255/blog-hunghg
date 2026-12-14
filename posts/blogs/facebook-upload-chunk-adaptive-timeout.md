---
title: 'Học từ Facebook #250: Timeout theo tốc độ đo được khi gửi video từng phần, và chia đôi phần khi chậm'
description: 'Gửi một phần 4 MB của video qua mạng nhanh mất vài giây, qua mạng yếu mất vài phút. Một con số timeout cố định sẽ hoặc huỷ oan request trên mạng yếu, hoặc chờ quá lâu khi mạng đã chết. VideoUploadReceiveRequestManager tính timeout từ tốc độ đo được ở phần trước, chỉ đo khi server nhận đủ, và khi timeout thì cắt phần còn một nửa rồi gửi lại. Bài này đọc phép tính, ba bộ đếm thử lại, một mức sàn đáng ngờ, và viết lại có test.'
date: '2026-12-17T15:20'
series: facebook
seriesOrder: 250
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-upload-chunk-adaptive-timeout.png
tags: ['facebook', 'upload', 'network', 'retry', 'video']
---

[#62](/blogs/facebook-resumable-upload) đã đọc cách Facebook gửi video theo từng phần với giao thức offset: server trả "đã nhận tới đâu", client gửi tiếp từ đó, rớt mạng thì nối lại. Bài này đi vào một câu hỏi mà bài đó lướt qua: chờ mỗi phần bao lâu thì coi là hỏng?

Câu hỏi khó vì không có con số nào đúng cho mọi người. Cùng một phần 4 MB, cáp quang gửi xong trong 2 giây, 3G gửi trong gần 2 phút, sóng yếu trong thang máy có thể mất 10 phút. Đặt timeout 30 giây thì người dùng 3G không bao giờ gửi xong phần nào. Đặt 10 phút thì người dùng cáp quang có kết nối treo phải chờ 10 phút mới được thử lại.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `VideoUploadReceiveRequestManager` là lớp gửi từng request của một lần tải video lên. Nó trả lời câu hỏi trên bằng cách đo.

> [!TIP]
> **Tóm tắt**
> - Tốc độ là `floor(byte của phần / ms đã chờ)`, chỉ đo khi server báo offset kế tiếp đúng bằng điểm cuối của phần vừa gửi. Nhận thiếu hay lỗi thì xoá tốc độ.
> - Timeout của phần kế = byte / tốc độ × hệ số phần trăm / 100, không dưới 30 giây. Chưa có tốc độ thì giả định 10 byte/ms (khoảng 10 KB/s), nên lượt đầu và lượt sau lỗi được chờ rất lâu.
> - Timeout thì huỷ request, xoá tốc độ, cắt phần còn một nửa rồi gửi lại từ cùng offset. Hết lượt thì báo lỗi 1006 "trình duyệt có vẻ đang mất mạng", loại lỗi tạm thời.
> - Ba bộ đếm thử lại riêng: đường truyền, server, timeout, mỗi loại reset theo luật riêng. Chờ giữa hai lượt là `base^n` giây, chế độ resumable có trần 8 giây.
> - Mức sàn khi chia đôi là cỡ phần của request đầu tiên. Chia đôi vì thế không bao giờ làm phần nhỏ hơn phần đầu; tôi đoán đây là chỗ đáng xem lại.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/chunk-timeout" title="Demo timeout theo tốc độ khi gửi từng phần" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/chunk-timeout" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/chunkTimeout.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/chunkTimeout.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo gửi một file 24 MB theo phần 4 MB, đồng hồ ảo. Chọn "Mạng nhanh" rồi bấm "Gửi một phần": phần đầu được chờ tới gần 14 phút (vì chưa có tốc độ), gửi xong trong 2 giây, và ô "Timeout kế" tụt xuống mức sàn 30 giây. Chuyển sang "Mạng rất chậm" rồi bấm "Gửi một phần" lần nữa: phần này không xong trong 30 giây, nhật ký ghi timeout, ô "Phần kế" chỉ còn 2 MB, tốc độ bị xoá nên "Timeout kế" nhảy lên vài phút. Bấm tiếp thì phần 2 MB đi qua. "Gửi tới hết" chạy liên tục tới khi xong hoặc hết lượt; ô "Bộ đếm (đường truyền/server/timeout)" cho thấy bộ đếm timeout tăng và về 0 khi có một phần thành công. "Có mạng lại" xoá bộ đếm đường truyền và timeout. Ô dưới cùng so thời gian chờ giữa các lượt thử có trần và không có trần.

## Facebook làm thế nào?

Đo tốc độ khi server trả lời thành công:

```js
// VideoUploadReceiveRequestManager.handleSuccess (rút gọn)
let elapsed = Date.now() - this.requestStartedAt;
if (elapsed === 0) elapsed = 1;
if (payload.start_offset === chunk.getEndOffset()) {
  this.speed = Math.floor((chunk.getEndOffset() - chunk.getStartOffset()) / elapsed);
} else this.speed = null;
// ...
chunk.setStartOffset(payload.start_offset);
let end = payload.end_offset;
if (chunk.getClientChunkSize())
  end = payload.start_offset + Math.min(chunk.getPartitionEndOffset() - payload.start_offset,
                                        chunk.getClientChunkSize());
chunk.setEndOffset(end);
this.transportRetries = 0; this.serverRetries = 0; this.timeoutRetries = 0;
```

Tính timeout trước khi gửi, chỉ khi cờ timeout thích ứng được bật:

```js
timeoutFor(bytes, speed) {
  if (!(speed > 0)) speed = 10;
  return Math.max(Math.floor(bytes / speed * this.timeoutPercent / 100), 30000);
}
// lúc gửi:
if (this.adaptiveTimeout)
  xhr.setTimeoutHandler(this.timeoutFor(end - start, this.speed), this.handleTimeout);
```

Khi hết giờ:

```js
handleTimeout() {
  this.xhr.abort();
  this.speed = null;
  const resend = () => {
    let size = Math.max(Math.floor((chunk.getEndOffset() - chunk.getStartOffset()) / 2),
                        this.firstChunkSize);
    chunk.setEndOffset(Math.min(chunk.getEndOffset(), chunk.getStartOffset() + size));
    this.send(TIMEOUT_RETRY);
  };
  const giveUp = () => this.fail({ error_code: 1006, error_is_transient: true,
    error_description: 'Your browser appears to be offline. ...' });
  ++this.timeoutRetries <= this.maxTimeoutRetries ? resend() : giveUp();
}
```

`firstChunkSize` được gán một lần, lúc bắt đầu tải: `end - start` của request đầu tiên. Ba con số `adaptiveTimeout`, `maxTimeoutRetries`, `timeoutPercent` là tham số của constructor; bundle không cho thấy nơi gọi truyền giá trị gì.

Lỗi đường truyền và lỗi server có bộ đếm riêng:

```js
// lỗi server: retry nếu lỗi tạm thời và còn lượt
this.transportRetries = 0; this.timeoutRetries = 0; this.serverRetries++;
// lỗi đường truyền (không tới được server):
this.timeoutRetries = 0; this.transportRetries++;     // còn lượt thì chờ backoff rồi gửi lại
// sự kiện "online" của trình duyệt:
this.transportRetries = 0; this.timeoutRetries = 0; resetDelay(); /* có lượt đang chờ thì gửi ngay */

backoff(base, n) {
  let d = this.resumable ? Math.min(base ** n, 8) * 1000 : base ** n * 1000;
  if (this.maxDelay > 0) d = Math.min(d, this.maxDelay);
  return d;
}
```

Mỗi request mang một lý do: `initial`, `next chunk`, `invalid offset retry`, `server failure retry`, `transport failure retry`, `timeout retry`, `back online`. Lý do đi vào log của từng request nên nhìn log biết request đó sinh ra vì sao.

## Bên trong: đo cái gì, khi nào

**Chỉ đo khi nhận đủ.** Server có thể nhận một phần của phần vừa gửi (ví dụ kết nối bị cắt giữa chừng nhưng phần đã tới vẫn được ghi). Lúc đó `start_offset` server trả về nhỏ hơn điểm cuối client gửi. Chia số byte client nghĩ đã gửi cho thời gian chờ sẽ cho tốc độ ảo. Bản gốc chọn cách an toàn: không chắc thì không đo, và xoá tốc độ cũ luôn.

**Không có tốc độ nghĩa là chậm.** Tốc độ giả định 10 byte/ms là rất thấp. Một phần 4 MB với hệ số 200% được chờ hơn 13 phút. Điều này có chủ ý: lượt đầu và lượt ngay sau timeout là lúc client biết ít nhất về mạng, nên nó cho mạng nhiều thời gian nhất. Ngược lại, khi đã đo được tốc độ cao, timeout co về mức sàn 30 giây và kết nối treo bị phát hiện nhanh.

**Tốc độ là của phần trước.** Timeout của phần kế dùng tốc độ đo ở phần vừa xong. Mạng chậm đi đột ngột (rời wifi, vào thang máy) thì phần kế gần như chắc chắn timeout. Đó là cái giá của việc dùng số đo cũ, và chia đôi là cách bù: phần nhỏ hơn cộng timeout giả định rộng hơn cho mạng mới cơ hội.

**Hệ số phần trăm.** `timeoutPercent` ở trên 100 nghĩa là cho phép chậm hơn tốc độ vừa đo. Tôi đoán giá trị thật nằm trong khoảng 150 đến 300, vì dưới 100 thì gần như mọi phần dao động một chút sẽ timeout, nhưng tôi không thấy nơi truyền giá trị.

**Mức sàn khi chia đôi.** Phần sau khi chia đôi không nhỏ hơn `firstChunkSize`. Nếu phần đầu là 4 MB và mọi phần sau cũng 4 MB thì chia đôi tính ra 2 MB, gặp sàn 4 MB, giữ nguyên 4 MB, rồi `min` với điểm cuối cũ vẫn là 4 MB. Phần không nhỏ đi. Chia đôi chỉ có tác dụng khi server nới rộng phần (trả `end_offset` xa hơn phần đầu) và client không tự đặt cỡ phần. Có thể đó là ý định: client không bao giờ gửi phần nhỏ hơn cỡ server chọn ban đầu. Nhưng tên lý do trong log là "resending after timeout with chunksize" cho thấy người viết muốn phần thật sự nhỏ đi, nên tôi suy luận đây là chỗ dễ sai. Bản viết lại cho chọn sàn riêng (`minChunk`).

**Ba bộ đếm.** Mỗi bộ đếm đo một kiểu hỏng khác nhau, và luật reset nói lên quan hệ giữa chúng. Lỗi server xoá bộ đếm đường truyền: server trả lời được thì đường truyền đang thông. Lỗi đường truyền xoá bộ đếm timeout: request không tới được server thì chưa nói gì về tốc độ. Sự kiện `online` xoá cả hai: mạng vừa thay đổi, số lần hỏng trước không còn đúng. Thành công xoá cả ba. [#86](/blogs/facebook-retry-backoff-schedules) đọc các lịch backoff khác trong codebase; ở đây trần 8 giây chỉ áp cho chế độ resumable, vì lượt thử lại chỉ gửi phần còn thiếu nên thử dày cũng rẻ.

## Viết lại

::: spoiler `src/lib/chunkTimeout.ts`: timeout theo tốc độ, chia đôi, ba bộ đếm, bộ mô phỏng
```ts /**
 * Gửi video theo từng phần (chunk) với timeout tính theo tốc độ đo được, và chia đôi phần khi bị
 * timeout.
 *
 * - Tốc độ (byte/ms) chỉ đo khi server báo offset kế tiếp đúng bằng điểm cuối phần vừa gửi, tức là
 *   nhận đủ. Nhận thiếu, lỗi, timeout thì xoá tốc độ: lượt sau dùng tốc độ giả định thấp.
 * - Timeout của một phần = số byte / tốc độ × `timeoutPercent` / 100, không dưới 30 giây. Chưa có tốc
 *   độ thì giả định 10 byte/ms (khoảng 10 KB/s), nên phần đầu tiên được chờ rất lâu.
 * - Timeout thì huỷ request, cắt phần còn một nửa (không dưới `minChunk`) rồi gửi lại từ cùng offset.
 *   Hết lượt thử thì báo lỗi "mất mạng", loại lỗi tạm thời.
 * - Ba bộ đếm thử lại tách riêng: lỗi đường truyền, lỗi server, timeout. Thành công thì về 0 cả ba;
 *   lỗi đường truyền xoá bộ đếm timeout; có mạng lại thì xoá bộ đếm đường truyền và timeout.
 * - Server có thể trả offset khác điều client nghĩ (đã nhận nhiều hơn, hoặc ít hơn): client tin server,
 *   đặt lại khoảng rồi gửi tiếp.
 * - Chờ giữa hai lượt thử: base^n giây, chế độ resumable thì trần 8 giây.
 *
 * Ý tưởng từ VideoUploadReceiveRequestManager của Facebook. Đây là bản viết lại. Ở bản gốc, mức sàn
 * khi chia đôi là cỡ phần của request đầu tiên, nên chia đôi chỉ thu nhỏ được phần mà server đã nới
 * rộng; bản này cho chọn sàn riêng.
 */

export const MIN_TIMEOUT_MS = 30_000;
export const ASSUMED_SPEED = 10; // byte/ms khi chưa đo được

export function chunkTimeout(bytes: number, speed: number | null, timeoutPercent: number): number {
  const s = speed != null && speed > 0 ? speed : ASSUMED_SPEED;
  return Math.max(Math.floor(((bytes / s) * timeoutPercent) / 100), MIN_TIMEOUT_MS);
}

/** Tốc độ của phần vừa gửi, hoặc null nếu server không nhận đủ phần đó. */
export function measureSpeed(start: number, end: number, elapsedMs: number, serverNextStart: number): number | null {
  if (serverNextStart !== end) return null;
  return Math.floor((end - start) / Math.max(1, elapsedMs));
}

/** Cắt phần còn một nửa, không dưới minChunk và không vượt điểm cuối cũ. */
export function shrinkOnTimeout(start: number, end: number, minChunk: number): number {
  const size = Math.max(Math.floor((end - start) / 2), minChunk);
  return Math.min(end, start + size);
}

/** Khoảng kế tiếp theo phản hồi của server; client tự đặt cỡ phần thì không vượt cỡ đó. */
export function nextRange(
  serverStart: number,
  serverEnd: number,
  clientChunk: number | null,
  partitionEnd: number,
): { start: number; end: number } {
  const end = clientChunk ? serverStart + Math.min(partitionEnd - serverStart, clientChunk) : serverEnd;
  return { start: serverStart, end };
}

export function backoffMs(base: number, attempt: number, resumable: boolean, capMs = 0): number {
  let d = resumable ? Math.min(base ** attempt, 8) * 1000 : base ** attempt * 1000;
  if (capMs > 0) d = Math.min(d, capMs);
  return d;
}

export interface RetryCounters {
  transport: number;
  server: number;
  timeout: number;
}

export type Outcome = 'success' | 'transport' | 'server' | 'timeout' | 'online';

/** Cập nhật ba bộ đếm theo kết quả một lượt, như bản gốc. */
export function updateCounters(c: RetryCounters, o: Outcome): RetryCounters {
  switch (o) {
    case 'success':
      return { transport: 0, server: 0, timeout: 0 };
    case 'transport':
      return { ...c, transport: c.transport + 1, timeout: 0 };
    case 'server':
      return { transport: 0, server: c.server + 1, timeout: 0 };
    case 'timeout':
      return { ...c, timeout: c.timeout + 1 };
    case 'online':
      return { ...c, transport: 0, timeout: 0 };
  }
}

export interface UploaderOptions {
  fileSize: number;
  chunk: number;
  minChunk: number;
  timeoutPercent?: number;
  maxTimeoutRetries?: number;
}

export interface StepLog {
  kind: 'sent' | 'timeout' | 'failed' | 'done';
  start: number;
  end: number;
  timeoutMs: number;
  tookMs: number;
  speed: number | null;
}

/**
 * Bộ mô phỏng dùng đồng hồ ảo: mỗi `step(networkSpeed)` gửi một phần với tốc độ mạng cho trước (byte/ms)
 * và trả điều đã xảy ra. Server luôn nhận đủ nếu không timeout.
 */
export class ChunkUploader {
  start = 0;
  end: number;
  speed: number | null = null;
  counters: RetryCounters = { transport: 0, server: 0, timeout: 0 };
  clock = 0;
  finished = false;
  failed = false;
  private readonly o: Required<UploaderOptions>;

  constructor(o: UploaderOptions) {
    this.o = { timeoutPercent: 200, maxTimeoutRetries: 4, ...o };
    this.end = Math.min(o.chunk, o.fileSize);
  }

  get progress(): number {
    return this.start / this.o.fileSize;
  }

  step(networkSpeed: number): StepLog {
    const { start, end } = this;
    if (this.finished || this.failed) return { kind: 'done', start, end, timeoutMs: 0, tookMs: 0, speed: this.speed };
    const timeoutMs = chunkTimeout(end - start, this.speed, this.o.timeoutPercent);
    const need = (end - start) / Math.max(networkSpeed, 1e-9);
    if (need > timeoutMs) {
      this.clock += timeoutMs;
      this.speed = null;
      this.counters = updateCounters(this.counters, 'timeout');
      if (this.counters.timeout > this.o.maxTimeoutRetries) {
        this.failed = true;
        return { kind: 'failed', start, end, timeoutMs, tookMs: timeoutMs, speed: null };
      }
      this.end = shrinkOnTimeout(start, end, this.o.minChunk);
      return { kind: 'timeout', start, end, timeoutMs, tookMs: timeoutMs, speed: null };
    }
    const took = Math.ceil(need);
    this.clock += took;
    this.speed = measureSpeed(start, end, took, end);
    this.counters = updateCounters(this.counters, 'success');
    const next = nextRange(end, end, this.o.chunk, this.o.fileSize);
    this.start = next.start;
    this.end = next.end;
    if (this.start >= this.o.fileSize) this.finished = true;
    return { kind: 'sent', start, end, timeoutMs, tookMs: took, speed: this.speed };
  }

  /** Mạng trở lại: xoá bộ đếm đường truyền và timeout. */
  online(): void {
    this.counters = updateCounters(this.counters, 'online');
  }
}
```
:::

## Đi qua code

Năm hàm thuần làm hết phần tính toán. `chunkTimeout` là công thức của bản gốc, có hằng `MIN_TIMEOUT_MS` và `ASSUMED_SPEED`. `measureSpeed` nhận thêm `serverNextStart` và trả `null` khi nó khác điểm cuối. `shrinkOnTimeout` chia đôi, lấy `max` với `minChunk` rồi `min` với điểm cuối cũ, nên kết quả không bao giờ vượt phần đang có. `nextRange` là bước "tin server, client giới hạn cỡ phần". `backoffMs` giữ trần 8 giây cho chế độ resumable và trần tuỳ chọn.

`updateCounters` gom luật reset của ba bộ đếm vào một `switch`, trả object mới. Viết riêng ra như vậy để test được từng luật, thay vì rải phép gán qua các nhánh xử lý như bản gốc.

`ChunkUploader` là bộ mô phỏng cho demo và test, không phải bộ tải thật. Mỗi `step(networkSpeed)` tính timeout từ tốc độ đã đo, tính thời gian cần ở tốc độ mạng cho trước, rồi chọn một trong hai nhánh. Cần lâu hơn timeout thì cộng timeout vào đồng hồ, xoá tốc độ, tăng bộ đếm timeout, chia đôi phần (hoặc báo lỗi khi hết lượt). Không thì cộng thời gian cần, đo tốc độ, reset bộ đếm, chuyển sang phần kế. Bộ tải thật sẽ thay phép tính "thời gian cần" bằng `AbortController` và `setTimeout`.

## Tại sao không làm cách khác?

**Timeout cố định thật lớn.** Đơn giản và không huỷ oan ai, nhưng kết nối treo (gói tin rơi mà TCP chưa báo lỗi) giữ người dùng chờ tới hết hạn. Trên di động chuyện treo kiểu này xảy ra thường xuyên khi đổi trạm phát.

**Theo dõi tiến độ gửi thay vì đo cả phần.** `xhr.upload.onprogress` báo byte đã gửi đi, nên có thể huỷ khi tiến độ đứng yên quá N giây. [#62](/blogs/facebook-resumable-upload) có đoạn phát hiện đứng yên 2 giây theo cách đó. Hai cách bổ sung nhau: tiến độ bắt được kết nối chết sớm, timeout theo tốc độ bắt được kết nối sống nhưng quá chậm. Lưu ý tiến độ phía client là byte đã vào bộ đệm hệ điều hành, chưa chắc đã tới server.

**Dùng Network Information API.** `navigator.connection.downlink` cho ước lượng băng thông, nhưng là ước lượng chiều tải xuống, không có trên mọi trình duyệt, và không phản ánh tình trạng của chính kết nối đang gửi. Số đo từ chính các phần vừa gửi đáng tin hơn.

**Trung bình trượt nhiều phần.** Làm mượt tốc độ (ví dụ trung bình mũ) giảm timeout oan khi một phần chậm bất thường. Bản gốc dùng đúng một phần, phản ứng nhanh hơn nhưng giật hơn.

## Edge case và cạm bẫy

- **`elapsed` bằng 0.** Đồng hồ ms có thể cho 0 khi phần nhỏ và mạng nhanh. Bản gốc đổi thành 1 để tránh chia cho 0; tốc độ lúc đó bằng số byte, rất lớn, timeout về sàn 30 giây.
- **`Date.now()` nhảy.** Đổi giờ máy giữa chừng làm tốc độ sai, có thể âm. `Math.floor` của số âm vẫn âm, và hàm timeout coi tốc độ không dương là "chưa có". Đo bằng `performance.now()` thì tránh được.
- **Phần cuối nhỏ.** Phần cuối file có thể chỉ vài KB. Timeout của nó tính từ tốc độ của phần trước, chạm sàn 30 giây: vẫn an toàn.
- **Server nới phần.** Không đặt `clientChunkSize` thì client theo `end_offset` của server. Server có thể tăng cỡ phần khi thấy mạng tốt, và timeout tự giãn theo số byte.
- **Hết lượt timeout.** Lỗi 1006 được đánh dấu tạm thời, nên tầng trên có thể đợi rồi tải tiếp từ offset đã lưu thay vì bắt người dùng chọn lại file.
- **Huỷ request đúng cách.** Hết giờ phải `abort()` request cũ trước khi gửi lại; nếu không, hai request cùng offset có thể tới server và cái tới sau bị báo offset sai.

## Dùng trong dự án

Công thức này dùng được cho bất kỳ việc gửi dữ liệu lớn theo phần: tải file lên S3 theo multipart, đồng bộ dữ liệu offline, gửi bản ghi log lô lớn.

```ts
let speed: number | null = null;
for (let { start, end } = { start: 0, end: CHUNK }; start < file.size; ) {
  const timeout = chunkTimeout(end - start, speed, 200);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const t0 = performance.now();
  try {
    const res = await fetch(url, { method: 'PUT', body: file.slice(start, end), signal: ctrl.signal,
      headers: { 'Content-Range': `bytes ${start}-${end - 1}/${file.size}` } });
    const { nextStart } = await res.json();
    speed = measureSpeed(start, end, performance.now() - t0, nextStart);
    ({ start, end } = nextRange(nextStart, nextStart, CHUNK, file.size));
  } catch {
    speed = null;
    end = shrinkOnTimeout(start, end, 256 * 1024);
  } finally {
    clearTimeout(timer);
  }
}
```

Đoạn trên lược phần đếm lượt và backoff; thực tế nên ghép với `updateCounters` và `backoffMs`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, test } from 'vitest';
import { ChunkUploader, backoffMs, chunkTimeout, measureSpeed, nextRange, shrinkOnTimeout, updateCounters } from './chunkTimeout';

describe('chunkTimeout', () => {
  test('timeout theo tốc độ, sàn 30 giây, chưa đo thì giả định 10 B/ms', () => {
    expect(chunkTimeout(4_000_000, 2000, 200)).toBe(30_000);
    expect(chunkTimeout(4_000_000, 40, 200)).toBe(200_000);
    expect(chunkTimeout(4_000_000, null, 200)).toBe(800_000);
  });

  test('chỉ đo tốc độ khi server nhận đủ phần', () => {
    expect(measureSpeed(0, 1000, 10, 1000)).toBe(100);
    expect(measureSpeed(0, 1000, 10, 600)).toBeNull();
    expect(measureSpeed(0, 1000, 0, 1000)).toBe(1000);
  });

  test('chia đôi có sàn và không vượt điểm cuối cũ', () => {
    expect(shrinkOnTimeout(100, 1100, 64)).toBe(600);
    expect(shrinkOnTimeout(100, 200, 64)).toBe(164);
    expect(shrinkOnTimeout(100, 150, 64)).toBe(150);
  });

  test('khoảng kế tiếp tin server, client giới hạn cỡ phần', () => {
    expect(nextRange(500, 9000, 1000, 10_000)).toEqual({ start: 500, end: 1500 });
    expect(nextRange(9500, 9999, 1000, 10_000)).toEqual({ start: 9500, end: 10_000 });
    expect(nextRange(500, 9000, null, 10_000)).toEqual({ start: 500, end: 9000 });
  });

  test('backoff có trần 8 giây ở chế độ resumable', () => {
    expect([1, 2, 3, 4].map((n) => backoffMs(2, n, true))).toEqual([2000, 4000, 8000, 8000]);
    expect(backoffMs(2, 4, false)).toBe(16_000);
    expect(backoffMs(2, 4, false, 5000)).toBe(5000);
  });

  test('ba bộ đếm reset theo luật riêng', () => {
    let c = { transport: 0, server: 0, timeout: 0 };
    c = updateCounters(c, 'timeout');
    c = updateCounters(c, 'transport');
    expect(c).toEqual({ transport: 1, server: 0, timeout: 0 });
    c = updateCounters(c, 'server');
    expect(c).toEqual({ transport: 0, server: 1, timeout: 0 });
  });

  test('mạng chậm đi giữa chừng: timeout, chia đôi rồi đi tiếp', () => {
    const MB = 1024 * 1024;
    const u = new ChunkUploader({ fileSize: 12 * MB, chunk: 4 * MB, minChunk: 256 * 1024 });
    expect(u.step(2000).kind).toBe('sent');
    const r = u.step(40);
    expect(r.kind).toBe('timeout');
    expect(u.end - u.start).toBe(2 * MB);
    expect(u.step(40).kind).toBe('sent');
    expect(u.speed).toBeGreaterThanOrEqual(39); // làm tròn xuống theo ms
  });
});
```
:::

## So với thư viện và chuẩn web

- **tus** (giao thức tải lên nối lại được) dùng `HEAD` để hỏi offset và `PATCH` để gửi tiếp; thư viện `tus-js-client` có `retryDelays` cố định nhưng không có timeout theo tốc độ.
- **Uppy** và **Fine Uploader** chia file theo cỡ cố định; Uppy có `limit` số request song song, không tự điều chỉnh cỡ phần.
- **AWS SDK multipart upload** cho đặt `partSize` và số lần thử lại, timeout là con số cố định cho mỗi request.
- **`AbortSignal.timeout(ms)`** tạo signal tự huỷ sau ms, gọn hơn cặp `AbortController` cộng `setTimeout`. **`xhr.upload.onprogress`** cho tiến độ phía gửi.
- **TCP** tự có cơ chế tương tự ở tầng thấp: thời gian chờ xác nhận (RTO) tính từ RTT đo được và nhân đôi khi hết giờ.
- Trong series: [#62 upload video tiếp tục được khi rớt mạng](/blogs/facebook-resumable-upload), [#86 lịch retry và backoff có trần](/blogs/facebook-retry-backoff-schedules), [#239 chính sách thử lại Graph API](/blogs/facebook-graph-api-retry-policy), [#5 đừng tin navigator.onLine](/blogs/facebook-network-status-heartbeat).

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
- **#250 Timeout theo tốc độ khi gửi từng phần** (bài này)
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




