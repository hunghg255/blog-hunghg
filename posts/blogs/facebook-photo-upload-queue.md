---
title: 'Học từ Facebook #169: Hàng đợi tải ảnh có thu nhỏ, thử lại chen lên đầu, và ảnh đã huỷ vẫn lên máy chủ'
description: 'Người dùng kéo 40 ảnh vào khung đăng bài. Gửi cả 40 cùng lúc thì nghẽn mạng và tràn bộ nhớ khi giải mã; gửi lần lượt thì chậm. HTML5UploadAdapter của Facebook đặt hàng đợi có giới hạn song song, thu nhỏ JPEG trong pool worker có cùng kích thước, đưa lần thử lại lên đầu hàng sau một khoảng chờ tăng gấp đôi, và xử lý trường hợp người dùng đã bấm huỷ mà ảnh vẫn lên tới máy chủ. Bài này đọc nó. Rồi viết lại.'
date: '2026-12-14T04:50'
series: facebook
seriesOrder: 169
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-photo-upload-queue.png
tags: ['facebook', 'upload', 'queue', 'retry', 'images']
---

Một album 40 ảnh, mỗi ảnh 6 MB từ điện thoại. Gửi cả 40 request cùng lúc: trình duyệt chỉ mở vài kết nối tới một máy chủ HTTP/1.1, phần còn lại xếp hàng ở tầng mạng nơi ứng dụng không điều khiển được; với HTTP/2 thì 40 luồng chia băng thông và ảnh nào cũng xong muộn. Nếu còn thu nhỏ ảnh trước khi gửi, 40 lần giải mã JPEG 12 megapixel cùng lúc là vài GB bộ nhớ. Gửi lần lượt từng ảnh thì không tận dụng được đường truyền.

Bộ tải ảnh của khung đăng bài Facebook dùng `HTML5UploadAdapter` bọc quanh `AsyncUploadQueue`: một hàng đợi có giới hạn số tải song song, một bước tiền xử lý thu nhỏ JPEG, chính sách thử lại, và một sự kiện ít ai nghĩ tới: "thành công sau khi huỷ".

> [!TIP]
> **Tóm tắt**
> - Hàng đợi giới hạn số tải song song (`setLimit(maxParallel)`); pool worker thu nhỏ JPEG được tạo với **cùng** số đó, nên số ảnh đang giải mã không vượt số ảnh đang gửi.
> - Chỉ JPEG được thu nhỏ (mặc định vào khung 2048 × 2048). File thu nhỏ giữ lại `uploadID`, `name`, `lastModified` của file gốc, kèm `js_resized`, `original_width`, `original_height` để máy chủ biết.
> - Thất bại thì chờ `retryTimeout × 2^số_lần_đã_thử` (mặc định 250 ms, mặc định không thử lại) rồi **chèn lên đầu** hàng đợi, không xếp cuối.
> - Huỷ một ảnh đang gửi không chắc ảnh chưa tới máy chủ. Hàng đợi phát `success_after_abort`; bộ tải ảnh chuyển thành `canceled_photo_uploaded` kèm id ảnh phía máy chủ, để khung đăng bài xử lý ảnh mồ côi.
> - Lớp cơ sở `AsyncUploadBase` (nơi có vòng lặp hàng đợi và gọi tiền xử lý) không có trong bundle đã đọc; phần đó là suy luận từ cách các lớp khác gọi nó.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/photo-upload-queue" title="Demo photo-upload-queue" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/photo-upload-queue" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/photoUploadQueue.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/photoUploadQueue.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "Thêm 6 ảnh" (cứ ảnh thứ tư là PNG, không được thu nhỏ). Ô "việc nặng cùng lúc, cao nhất" không bao giờ vượt số "Song song" vì bước thu nhỏ chạy trong lượt của hàng đợi. Chọn "Máy chủ lỗi 50%" và "Thử lại tối đa 2" để thấy ảnh lỗi chờ rồi quay lại đầu hàng, trước các ảnh chưa bắt đầu. Phần thú vị nhất: máy chủ giả lưu ảnh khi nhận đủ byte, rồi 700 ms sau mới trả lời. Bấm huỷ đúng lúc thanh đã đầy ("máy chủ xử lý"). Với "Huỷ là cắt request ngay" bật, ảnh vẫn nằm trên máy chủ mà trình duyệt không bao giờ biết: ô "ảnh mồ côi" tăng. Tắt nó đi, request được chạy nốt, phản hồi về thì hàng đợi báo "đã huỷ nhưng đã lên", và demo xoá ảnh đó khỏi máy chủ.

## Facebook làm thế nào?

### Lắp ráp

Hàm khởi tạo của `HTML5UploadAdapter`:

- tạo `AsyncUploadQueue` với URL tải lên, cho phép gửi khác origin, `setLimit(maxParallel)`;
- nghe năm sự kiện của hàng đợi: `start`, `failure`, `success`, `progress`, `success_after_abort`;
- nếu trình duyệt hỗ trợ (`WebWorkerPool` và Emscripten, không bị cờ chặn), tạo `JpegResizer` với `maxParallel` làm kích thước pool worker, đặt chất lượng nén và mức "undershoot" từ cấu hình;
- gắn `_resizeUpload` làm hàm tiền xử lý của hàng đợi.

`JpegResizer` chính là pool worker chạy bộ giải mã và nén JPEG biên dịch bằng Emscripten mà [#33](/blogs/facebook-jpeg-resize-worker-pool) đã đọc. Khung mặc định 2048 × 2048, chế độ chất lượng thấp 960 × 960.

`AsyncUploadQueue` rất mỏng: `enqueue` đẩy vào cuối danh sách chờ, `prepend` chèn vào đầu, `dequeue` huỷ; mọi thứ khác (chạy hàng đợi, tạo request, gọi tiền xử lý, phát `success_after_abort`) nằm ở `AsyncUploadBase`, module không có trong bundle. Vì vậy câu hỏi "bước thu nhỏ có chiếm một lượt song song không" không trả lời được từ mã đọc được. Điều chắc chắn: pool worker có đúng `maxParallel` worker, nên dù tiền xử lý chạy ngoài lượt, số ảnh đang thu nhỏ cùng lúc vẫn bị chặn bởi cùng con số.

### Trước khi vào hàng: kiểm tra ảnh 360

`uploadFiles` không xếp hàng ngay. Với mỗi file, nó gọi `SphericalImage.createFromBlob` để đọc metadata xem có phải ảnh 360 độ không, ghi thời gian kiểm tra vào log, rồi mới `_enqueueUpload`. Kiểm tra lỗi thì vẫn xếp hàng như ảnh thường. Ảnh 360 sau đó được thu nhỏ theo luật riêng (giới hạn kích thước và dung lượng khác, nén lại nếu quá nặng).

### Thu nhỏ trong bước tiền xử lý

```js
_resizeUpload(upload, next) {
  const file = upload.getFile();
  if (!isJpeg(file.type)) return next(upload);
  const t0 = performanceNow();
  resizer.resizeBlob(file, (error, resized, skipped, w, h) => {
    skipped = error || skipped;
    inform('resize_done', { skippedResizing: +skipped, timeResizing: performanceNow() - t0, originalSize: file.size, resizedSize: resized?.size });
    if (!skipped) {
      resized.uploadID = file.uploadID;
      resized.name = file.name;
      resized.lastModified = file.lastModified;
      upload.setFile(resized);
      upload.getAdditionalData().set('js_resized', true).set('original_width', w).set('original_height', h);
    }
    next(upload);
  });
}
```

(rút gọn, bỏ nhánh ảnh 360). Ba điểm:

- **Lỗi thu nhỏ không làm hỏng việc tải.** Lỗi được ghi log rồi coi như "bỏ qua thu nhỏ": gửi file gốc.
- **File mới mang danh tính file cũ.** `uploadID` để giao diện khớp thanh tiến trình với ô ảnh; `name` và `lastModified` vì máy chủ và khung đăng bài dùng chúng (ví dụ sắp xếp theo thời gian chụp khi không có EXIF). Một Blob mới từ canvas hay worker không có những trường đó.
- **Máy chủ biết ảnh đã qua xử lý** qua `js_resized` và kích thước gốc. Nếu máy chủ tự thu nhỏ hoặc tính tỉ lệ khung, nó cần kích thước thật chứ không phải của bản đã nén.

Sự kiện `resize_done` mang thời gian thu nhỏ, dung lượng trước và sau, để đo xem bước này tiết kiệm được bao nhiêu băng thông so với thời gian CPU bỏ ra.

### Thử lại chen lên đầu

```js
_handleFailure(_, upload) {
  const factor = 2 ** upload.getFile()._retryCount;
  if (upload.getFile()._retryCount++ < config.maxRetries) {
    setTimeout(() => enqueueUpload(upload.getFile(), { ...postParams, retry: upload.getFile()._retryCount }), config.retryTimeout * factor);
  } else {
    inform('upload_failed', ...);
  }
}

_enqueueUpload(file, params) {
  file._retryCount ||= 0;
  return file._retryCount ? queue.prepend(file.fileName, file, params) : queue.enqueue(file.fileName, file, params);
}
```

(rút gọn). Khoảng chờ 250, 500, 1000 ms… (hệ số tính trước khi tăng bộ đếm). Số lần thử nằm ngay trên object file (`_retryCount`), và được gửi lên máy chủ trong tham số `retry`, để phía máy chủ phân biệt lần gửi đầu với lần gửi lại (có thể trùng nếu lần trước thực ra đã thành công).

Vì sao chèn lên đầu? Ảnh đã thất bại là ảnh đã đợi lâu nhất. Xếp nó xuống cuối hàng 40 ảnh nghĩa là người dùng nhìn một ô ảnh "lỗi, đang thử lại" suốt thời gian 39 ảnh khác tải. Chèn lên đầu cũng giữ thứ tự hoàn thành gần với thứ tự người dùng chọn.

Một chi tiết: file gửi lại là `upload.getFile()`, tức là file **đã** được thu nhỏ ở lần đầu (đã `setFile`). Nó vẫn là JPEG nên bước tiền xử lý chạy lại trên bản đã thu nhỏ; vì đã nằm trong khung, lần chạy này chủ yếu tốn thời gian giải mã. Bản viết lại chỉ thu nhỏ ở lần đầu.

### Huỷ mà ảnh vẫn lên

Người dùng bấm X trên một ảnh đang tải. Hàng đợi huỷ request. Nhưng huỷ request ở trình duyệt chỉ là ngừng chờ: nếu toàn bộ byte đã tới máy chủ, máy chủ có thể đã lưu ảnh và tạo id, và phản hồi chỉ là chưa kịp về. Từ phía trình duyệt, ảnh "đã huỷ"; từ phía máy chủ, có một ảnh không thuộc bài nào.

Hàng đợi của Facebook có sự kiện `success_after_abort`, và bộ tải ảnh chuyển nó thành `canceled_photo_uploaded` kèm `fbid` từ phản hồi. Muốn có phản hồi đó thì request không bị cắt hẳn: trình duyệt vẫn phải nhận được câu trả lời. Cách `AsyncUploadBase` làm điều này không có trong bundle; từ tên sự kiện, nó để request chạy nốt hoặc vẫn nghe phản hồi sau khi đánh dấu huỷ. Người nghe `canceled_photo_uploaded` có id để xoá ảnh hoặc ít nhất không gắn nó vào bài.

## Bên trong: cắt request hay để nó chạy nốt

Đây là một đánh đổi, và bản viết lại để nó thành tuỳ chọn `abortInFlight`:

- **Cắt ngay** (`AbortController.abort()`): giải phóng băng thông và lượt song song cho ảnh khác ngay lập tức. Nếu ảnh đã tới máy chủ, không ai biết; máy chủ phải tự dọn ảnh không thuộc bài nào sau một thời gian.
- **Để chạy nốt**: lượt song song bị giữ tới khi phản hồi về, nhưng biết chắc kết cục. Thành công thì có id để xoá.

Cách thứ hai đáng giá khi phần lớn thời gian nằm ở chỗ máy chủ xử lý sau khi nhận đủ byte (như ảnh: giải mã, tạo nhiều kích thước), vì lúc đó cắt request không tiết kiệm được gì. Cách thứ nhất hợp khi file lớn và người dùng huỷ lúc còn nhiều byte chưa gửi. Có thể kết hợp: cắt nếu tiến trình chưa tới 100%, để chạy nốt nếu đã gửi hết.

## Viết lại

::: spoiler `src/lib/photoUploadQueue.ts`: hàng đợi song song có giới hạn, thu nhỏ JPEG, thử lại lên đầu, huỷ an toàn

```ts
/**
 * Hàng đợi tải ảnh lên với số luồng song song có giới hạn:
 * - bước chuẩn bị (thu nhỏ JPEG) chạy ngay trong lượt của hàng đợi, nên cũng chịu giới hạn song song:
 *   không có chuyện 50 ảnh cùng giải mã một lúc;
 * - chỉ thu nhỏ JPEG; file sau khi thu nhỏ giữ lại id, tên và lastModified của file gốc,
 *   kèm kích thước gốc để máy chủ biết ảnh đã qua xử lý;
 * - lần thử lại chen lên đầu hàng thay vì xếp cuối, và chờ base × 2^(số lần đã thử) trước khi vào lại;
 * - huỷ một ảnh đang gửi không chắc ảnh chưa tới máy chủ: nếu phản hồi thành công vẫn về sau khi huỷ,
 *   phát sự kiện riêng kèm id phía máy chủ để ứng dụng xoá ảnh đó (tuỳ chọn abortInFlight).
 * Ý tưởng từ HTML5UploadAdapter, AsyncUploadQueue của Facebook (lớp cơ sở AsyncUploadBase không có
 * trong bundle đã đọc). Đây là bản viết lại, không phải mã của Meta.
 */

export interface UploadFile {
  id: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
  /** Dữ liệu thật (Blob trong trình duyệt). Hàng đợi không đọc tới. */
  data?: unknown;
}

export interface PreparedExtra {
  resized: boolean;
  originalWidth?: number;
  originalHeight?: number;
}

export type Prepare = (f: UploadFile) => Promise<{ file: UploadFile; width?: number; height?: number } | null>;

export interface SendResult {
  serverId: string;
}

export type Send = (
  f: UploadFile,
  params: { retry: number; extra: PreparedExtra },
  signal: AbortSignal,
  onProgress: (loaded: number) => void,
) => Promise<SendResult>;

export type UploadEvent =
  | { type: 'start'; id: string; retry: number; size: number }
  | { type: 'prepare-start'; id: string }
  | { type: 'prepare-done'; id: string; skipped: boolean; originalSize: number; preparedSize: number; ms: number }
  | { type: 'progress'; id: string; loaded: number }
  | { type: 'retry'; id: string; retry: number; delayMs: number; error: string }
  | { type: 'failed'; id: string; error: string }
  | { type: 'done'; id: string; serverId: string; retriesNeeded: number }
  | { type: 'canceled'; id: string }
  | { type: 'canceled-but-uploaded'; id: string; serverId: string };

export interface UploadQueueOptions {
  maxParallel: number;
  maxRetries?: number;
  retryBaseMs?: number;
  prepare?: Prepare;
  send: Send;
  onEvent?: (e: UploadEvent) => void;
  /**
   * true (mặc định): huỷ thì cắt request đang gửi. Nhanh, nhưng nếu máy chủ đã lưu ảnh
   * thì phía trình duyệt không bao giờ biết. false: để request chạy nốt, nếu thành công
   * thì phát canceled-but-uploaded để ứng dụng xoá.
   */
  abortInFlight?: boolean;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

interface Item {
  file: UploadFile;
  retry: number;
  extra: PreparedExtra;
  controller: AbortController | null;
  canceled: boolean;
}

export const isJpeg = (type: string) => /^image\/p?jpe?g$/i.test(type);

export function createUploadQueue(o: UploadQueueOptions) {
  const maxRetries = o.maxRetries ?? 0;
  const base = o.retryBaseMs ?? 250;
  const now = o.now ?? (() => performance.now());
  const setTimer = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const abortInFlight = o.abortInFlight ?? true;
  const emit = (e: UploadEvent) => o.onEvent?.(e);

  const waiting: Item[] = [];
  const running = new Set<Item>();
  const byId = new Map<string, Item>();

  function pump() {
    while (running.size < o.maxParallel && waiting.length > 0) {
      const item = waiting.shift()!;
      running.add(item);
      void run(item);
    }
  }

  async function run(item: Item) {
    const id = item.file.id;
    emit({ type: 'start', id, retry: item.retry, size: item.file.size });
    try {
      // chỉ chuẩn bị ở lần đầu; lần thử lại dùng lại file đã thu nhỏ
      if (item.retry === 0 && o.prepare && isJpeg(item.file.type)) {
        emit({ type: 'prepare-start', id });
        const t0 = now();
        const originalSize = item.file.size;
        let skipped = true;
        try {
          const out = await o.prepare(item.file);
          if (out && !item.canceled) {
            skipped = false;
            item.file = { ...out.file, id, name: item.file.name, lastModified: item.file.lastModified };
            item.extra = { resized: true, originalWidth: out.width, originalHeight: out.height };
          }
        } catch {
          // thu nhỏ lỗi thì gửi bản gốc, không bỏ ảnh
        }
        emit({ type: 'prepare-done', id, skipped, originalSize, preparedSize: item.file.size, ms: now() - t0 });
      }
      if (item.canceled) return;
      item.controller = new AbortController();
      const res = await o.send(item.file, { retry: item.retry, extra: item.extra }, item.controller.signal, (loaded) =>
        emit({ type: 'progress', id, loaded }),
      );
      if (item.canceled) emit({ type: 'canceled-but-uploaded', id, serverId: res.serverId });
      else {
        byId.delete(id);
        emit({ type: 'done', id, serverId: res.serverId, retriesNeeded: item.retry });
      }
    } catch (err) {
      if (item.canceled) return;
      const msg = err instanceof Error ? err.message : String(err);
      const delayMs = base * 2 ** item.retry;
      if (item.retry < maxRetries) {
        item.retry++;
        emit({ type: 'retry', id, retry: item.retry, delayMs, error: msg });
        setTimer(() => {
          if (item.canceled) return;
          waiting.unshift(item);
          pump();
        }, delayMs);
      } else {
        byId.delete(id);
        emit({ type: 'failed', id, error: msg });
      }
    } finally {
      running.delete(item);
      pump();
    }
  }

  return {
    enqueue(file: UploadFile) {
      if (byId.has(file.id)) throw new Error('Trùng id ' + file.id);
      const item: Item = { file, retry: 0, extra: { resized: false }, controller: null, canceled: false };
      byId.set(file.id, item);
      waiting.push(item);
      pump();
    },
    cancel(id: string): boolean {
      const item = byId.get(id);
      if (!item) return false;
      item.canceled = true;
      byId.delete(id);
      const i = waiting.indexOf(item);
      if (i >= 0) waiting.splice(i, 1);
      if (abortInFlight) item.controller?.abort();
      emit({ type: 'canceled', id });
      return true;
    },
    cancelAll() {
      for (const id of [...byId.keys()]) this.cancel(id);
    },
    counts: () => ({ waiting: waiting.length, running: running.size, tracked: byId.size }),
  };
}

/** Kích thước sau khi co ảnh vào khung tối đa, giữ tỉ lệ, không phóng to. */
export function fitWithin(w: number, h: number, maxW: number, maxH: number): { width: number; height: number } {
  const scale = Math.min(1, maxW / w, maxH / h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}
```

:::

## Đi qua code

- **`pump`** lấy việc từ đầu `waiting` khi còn lượt. Mọi đường kết thúc của `run` (`finally`) đều trả lượt và gọi `pump`.
- **`run`** làm cả thu nhỏ lẫn gửi trong cùng một lượt, nên `maxParallel` chặn luôn số ảnh đang giải mã mà không cần pool riêng. Thu nhỏ chỉ ở lần đầu (`retry === 0`) và chỉ JPEG (`isJpeg` nhận cả `image/pjpeg`, kiểu MIME cũ của JPEG progressive).
- **Danh tính file**: kết quả của `prepare` được ghi đè `id`, `name`, `lastModified` từ file gốc; `extra` mang `resized` và kích thước gốc, tương ứng `js_resized`, `original_width`, `original_height`.
- **Thử lại**: khoảng chờ `base × 2^retry` tính trước khi tăng, rồi `waiting.unshift`. Trong lúc chờ, ảnh không chiếm lượt; nếu bị huỷ trong lúc chờ, timer bỏ qua nó.
- **Huỷ**: xoá khỏi `waiting` nếu chưa chạy; nếu đang chạy thì đánh dấu, và chỉ `abort()` khi `abortInFlight`. Phản hồi thành công về sau khi đã đánh dấu thì phát `canceled-but-uploaded` với `serverId`.
- **`fitWithin`** tính kích thước khung, không bao giờ phóng to (ảnh nhỏ hơn khung giữ nguyên).

## Tại sao không làm cách khác?

- **`Promise.all` với thư viện giới hạn song song** (p-limit): đủ cho phần song song, nhưng không có chỗ cho thử lại lên đầu, và không phân biệt được huỷ trước, huỷ trong lúc gửi, huỷ sau khi máy chủ đã lưu.
- **Thu nhỏ hết rồi mới gửi**: ảnh đầu tiên phải chờ ảnh thứ 40 thu nhỏ xong, và 40 Blob đã nén nằm trong bộ nhớ cùng lúc. Thu nhỏ ngay trước khi gửi giữ bộ nhớ theo số lượt song song.
- **Thu nhỏ ở máy chủ**: tốn băng thông tải lên gấp nhiều lần (ảnh 12 MP so với 2048 px), đúng phần đắt nhất trên mạng di động. Đổi lại, client phải chịu CPU, nên bản gốc đo cả thời gian thu nhỏ lẫn dung lượng tiết kiệm.
- **Tải tiếp được từng phần** như video ở [#62](/blogs/facebook-resumable-upload): đáng công với file hàng trăm MB, thừa với ảnh vài trăm KB sau khi thu nhỏ; thử lại cả file rẻ hơn.

## Edge case và cạm bẫy

- **Thử lại tạo bản trùng.** Lỗi "timeout" có thể xảy ra sau khi máy chủ đã lưu. Gửi kèm số lần thử (như tham số `retry` của bản gốc) và một id ảnh phía client ổn định để máy chủ khử trùng.
- **EXIF và hướng ảnh.** Thu nhỏ bằng canvas làm mất EXIF, kể cả thẻ hướng (orientation). Phần lớn trình duyệt mới đã tự xoay theo EXIF khi giải mã ảnh để vẽ, nhưng ngày chụp và vị trí thì mất. Đó là một lý do giữ `lastModified` và, nếu cần, đọc EXIF trước khi thu nhỏ.
- **PNG và GIF không được thu nhỏ.** Ảnh chụp màn hình PNG 4K vẫn gửi nguyên. Thu nhỏ PNG mất độ trong suốt nếu xuất ra JPEG, và GIF động thì mất chuyển động; bỏ qua là lựa chọn an toàn.
- **Thu nhỏ làm file to hơn.** JPEG gốc đã nén mạnh và nhỏ hơn khung thì nén lại có thể lớn hơn. So dung lượng và giữ bản nhỏ hơn.
- **Huỷ trong lúc thu nhỏ.** Bản viết lại kiểm tra `canceled` sau `prepare`; công giải mã đã bỏ ra là mất, nhưng không có request nào được gửi.
- **Đóng trang khi còn ảnh trong hàng.** Không có gì lưu lại; khung đăng bài nên cảnh báo bằng `beforeunload` khi còn việc.

## Dùng trong dự án

```ts
import { createUploadQueue, fitWithin } from './photoUploadQueue';

const queue = createUploadQueue({
  maxParallel: 3,
  maxRetries: 2,
  abortInFlight: false,
  prepare: async (f) => {
    const bmp = await createImageBitmap(f.data as Blob);
    const { width, height } = fitWithin(bmp.width, bmp.height, 2048, 2048);
    if (width === bmp.width) return null; // đã nằm trong khung
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    return { file: { ...f, type: blob.type, size: blob.size, data: blob }, width: bmp.width, height: bmp.height };
  },
  send: async (f, { retry, extra }, signal) => {
    const body = new FormData();
    body.append('file', f.data as Blob, f.name);
    body.append('client_id', f.id);
    body.append('retry', String(retry));
    if (extra.resized) body.append('original_width', String(extra.originalWidth));
    const res = await fetch('/upload', { method: 'POST', body, signal });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  },
  onEvent: (e) => {
    if (e.type === 'canceled-but-uploaded') void fetch(`/upload/${e.serverId}`, { method: 'DELETE' });
  },
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createUploadQueue } from './photoUploadQueue';

const file = (id: string, type = 'image/jpeg') => ({ id, name: id, type, size: 100, lastModified: 1 });
const flush = () => new Promise((r) => setTimeout(r, 0));

test('thử lại chen lên đầu hàng', async () => {
  const order: string[] = [];
  let failA = true;
  let releaseB!: () => void;
  const timers: Array<() => void> = [];
  const q = createUploadQueue({
    maxParallel: 1,
    maxRetries: 1,
    setTimer: (fn) => timers.push(fn),
    send: async (f) => {
      order.push(f.id);
      if (f.id === 'a' && failA) { failA = false; throw new Error('500'); }
      if (f.id === 'b') await new Promise<void>((r) => (releaseB = r));
      return { serverId: 's-' + f.id };
    },
  });
  q.enqueue(file('a'));
  q.enqueue(file('b'));
  q.enqueue(file('c'));
  await flush(); // a lỗi, b đang gửi, c đang chờ
  timers.shift()!(); // hết khoảng chờ: a vào lại hàng, trước c
  releaseB();
  for (let i = 0; i < 5; i++) await flush();
  expect(order).toEqual(['a', 'b', 'a', 'c']);
});

test('huỷ khi request đang chạy, không cắt: báo đã lên', async () => {
  const events: string[] = [];
  let resolve!: (v: { serverId: string }) => void;
  const q = createUploadQueue({
    maxParallel: 1,
    abortInFlight: false,
    send: () => new Promise((r) => (resolve = r)),
    onEvent: (e) => events.push(e.type),
  });
  q.enqueue(file('a', 'image/png'));
  await flush();
  q.cancel('a');
  resolve({ serverId: 's1' });
  await flush();
  expect(events).toContain('canceled-but-uploaded');
});
```

:::

## So với thư viện và chuẩn web

- **Uppy** và **FilePond** có hàng đợi tải lên với giới hạn song song, thử lại và plugin thu nhỏ ảnh phía client; Uppy có `limit` cho số tải cùng lúc.
- **`OffscreenCanvas.convertToBlob`** và **`createImageBitmap`** cho phép thu nhỏ trong Web Worker mà không cần bộ giải mã biên dịch riêng như thời Facebook viết `JpegResizer`.
- **`AbortController`** là cách chuẩn để huỷ `fetch`; nó không cho biết máy chủ đã nhận bao nhiêu, nên vẫn cần cơ chế như "đã huỷ nhưng đã lên" hoặc dọn ảnh mồ côi phía máy chủ.
- **Background Fetch API** (Chromium) cho phép tải lên/tải xuống tiếp tục khi trang đóng, có giao diện tiến trình của hệ thống; hỗ trợ còn hạn chế.
- Trong series: [#33](/blogs/facebook-jpeg-resize-worker-pool) (thu nhỏ JPEG trong pool worker), [#62](/blogs/facebook-resumable-upload) (tải video tiếp tục được), [#144](/blogs/facebook-fake-progress-file-size) (thanh tiến trình giả và định dạng dung lượng), [#86](/blogs/facebook-retry-backoff-schedules) (lịch thử lại và backoff).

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
- **#169 Hàng đợi tải ảnh có thu nhỏ và thử lại** (bài này)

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




