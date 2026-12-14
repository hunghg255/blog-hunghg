---
title: 'Học từ Facebook #128: Lấy ảnh thu nhỏ từ video ngay trên trình duyệt, chọn khung nhiều chi tiết nhất'
description: 'Khi bạn chọn một video để đăng quảng cáo, Facebook tạo ảnh thu nhỏ trước khi upload xong: tua video tới vài mốc, vẽ khung lên canvas, mã hoá JPEG và chọn khung có data URL dài nhất, vì màn đen nén rất nhỏ. Bài này đi qua generateVideoThumbnails, mẹo đổi dấu tỉ lệ khung để làm cover bằng code của contain, và một lỗi khiến ảnh đầu tiên mang hình của ảnh thứ hai.'
date: '2026-12-13T22:00'
series: facebook
seriesOrder: 128
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-video-thumbnails.png
tags: ['facebook', 'video', 'canvas', 'thumbnail', 'upload']
---

Người dùng chọn một file video 200 MB. Upload sẽ mất cả phút, nhưng giao diện muốn hiện ngay một ảnh đại diện cho video đó: trong danh sách video của tài khoản quảng cáo, hay trong khung "đang đăng" của composer. Server chưa có file thì chưa thể cắt ảnh.

Trình duyệt thì đã có file. Một thẻ `<video>` trỏ vào file, một `<canvas>` và vài dòng `drawImage` là đủ để lấy khung hình. Câu hỏi thật sự là **lấy khung nào**: khung ở giây 0 của rất nhiều video là màn đen, logo mờ dần, hoặc người quay đang loay hoay chỉnh máy.

Facebook trả lời bằng một mẹo rẻ: lấy vài khung đều nhau, mã hoá từng khung thành JPEG và chọn khung có **chuỗi JPEG dài nhất**. JPEG nén mạnh vùng phẳng, nên màn đen chỉ còn vài trăm byte, còn khung nhiều chi tiết thì to hơn hẳn.

> [!TIP]
> **Tóm tắt**
> - **Tua, chờ `seeked`, vẽ, mã hoá.** Các mốc là `start + i × (duration − start) / count`, không bao giờ chạm cuối video.
> - **Chọn khung có data URL dài nhất**: kích thước JPEG là thước đo độ chi tiết miễn phí, loại được khung đen mà không cần phân tích pixel.
> - **Cover bằng code của contain**: đổi dấu cả hai tỉ lệ khung rồi dùng lại phép so sánh. Kích thước ra âm, nhưng `drawImage` chuẩn hoá hình chữ nhật âm nên ảnh vẫn nằm giữa.
> - **Video 360 độ**: chỉ cắt nửa trái (stereo trái-phải), nửa trên (trên-dưới) hoặc một ô của cubemap.
> - **Một lỗi**: mọi ảnh dùng chung một canvas và URL chỉ được mã hoá lần đầu ai đó hỏi. Ảnh đầu tiên bị mã hoá lần đầu ở vòng thứ hai, nên mang hình của khung thứ hai.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/video-thumbnails" title="Demo video-thumbnails" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/video-thumbnails" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/videoThumbnails.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/videoThumbnails.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Có ba module nhỏ trong `125.js` và `95.js`:

- `generateVideoThumbnails`: vòng lặp tua và chọn khung.
- `VideoFrameBuffer`: vẽ khung hiện tại của video lên canvas theo `contain` hoặc `cover`.
- `CanvasVideoThumbnail`: một ảnh thu nhỏ, giữ canvas, thời điểm, và mã hoá JPEG khi được hỏi.

Trước đó, `VideoThumbnailUtils.createVideoElementForComputation` tạo một thẻ `<video>` không gắn vào trang, gán `src` là URL của file người dùng chọn, rồi chờ `loadedmetadata` để biết kích thước và thời lượng.

Vòng lặp chính, viết lại cho dễ đọc (bản gốc dùng các biến một chữ cái và callback lồng nhau):

```js
function generateVideoThumbnails(video, width, height, count, fit = 'contain', start = 0, spherical, ...) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const span = video.duration - start;
    const step = span / count;
    const frameBuffer = new VideoFrameBuffer(canvas, video, fit, ...);
    const thumbnails = [];
    let best = null;
    let i = 0;

    const capture = () => {
      frameBuffer.updateFrameBuffer();                     // vẽ khung hiện tại lên canvas
      const thumb = new CanvasVideoThumbnail(canvas, video, start + (i - 1) * step, ...);
      thumbnails.push(thumb);
      if (!best || thumb.getURL().length > best.getURL().length) best = thumb;
      next();
    };
    const onSeeked = () => {
      if (video.readyState >= HAVE_CURRENT_DATA) capture();
      else video.addEventListener('loadeddata', capture, { once: true });
    };
    const next = () => {
      if (i === 0) video.addEventListener('seeked', onSeeked);
      if (i < count) {
        video.currentTime = start + i * step;              // tua, chờ "seeked"
        i++;
      } else {
        video.removeEventListener('seeked', onSeeked);
        resolve({ thumbnails, selectedThumbnail: best });
      }
    };

    if (video.videoWidth === 0 || video.videoHeight === 0) return reject();
    next();
  });
}
```

Hai chỗ gọi cho thấy hai cách dùng khác nhau:

- **Thư viện video của tài khoản quảng cáo** (`AdsAccountVideoDataSourcePlugin`) xin **5** ảnh ở đúng độ phân giải gốc của video, rồi gửi `selectedThumbnail.getURL()` vào store làm ảnh tạm trong lúc upload.
- **Khung "đang đăng" của composer** (`ReactComposerOptimisticPostingStoryVideo`) xin **1** ảnh, cạnh dài 476 px, kiểu `cover`, lấy `thumbnails[0].getURL()` và chỉ dùng nếu chuỗi bắt đầu bằng `data:image/`.

Kiểm tra `data:image/` không thừa: `toDataURL` trả về `"data:,"` khi canvas có chiều rộng hoặc cao bằng 0, nên đây là cách rẻ để bắt trường hợp video chưa có kích thước.

## Bên trong: chờ đúng sự kiện sau khi tua

Gán `video.currentTime` không đổi khung ngay. Trình duyệt chạy thuật toán seek bất đồng bộ, rồi bắn `seeked` khi đã tới nơi. Gán cả khi giá trị không đổi (ví dụ tua tới 0 lúc đang ở 0) vẫn chạy seek và vẫn có `seeked`, nên vòng lặp không bị treo ở lần đầu.

Nhưng `seeked` chưa chắc có khung để vẽ. `readyState` có thể vẫn dưới `HAVE_CURRENT_DATA` (2): trình duyệt biết vị trí nhưng chưa giải mã khung tại đó. Vẽ lúc này cho ra canvas trống. Facebook kiểm tra `readyState` và nếu thiếu thì chờ thêm `loadeddata`.

Bản viết lại giữ hai bước chờ này, và thêm một thời hạn: file hỏng hoặc codec lạ có thể không bao giờ bắn `seeked`, và một promise không bao giờ xong thì giao diện cũng treo theo.

## Bên trong: kích thước JPEG làm thước đo chi tiết

Muốn tránh khung đen, cách "đúng" là đọc pixel bằng `getImageData`, tính độ sáng trung bình hay phương sai. Facebook không làm vậy. Nó cần mã hoá JPEG đằng nào cũng phải làm để hiển thị, nên dùng luôn độ dài chuỗi kết quả:

| Khung | Đặc điểm | Độ dài JPEG |
| --- | --- | --- |
| Màn đen ở giây 0 | toàn một màu | rất nhỏ |
| Logo trên nền phẳng | vài mảng màu lớn | nhỏ |
| Cảnh có người, cây, chữ | nhiều cạnh, nhiều màu | lớn |

JPEG chia ảnh thành khối 8×8, biến đổi DCT rồi lượng tử hoá. Khối phẳng chỉ còn một hệ số khác 0, nên nén gần như hết. Độ dài file vì vậy tỉ lệ khá sát với lượng chi tiết. Cái giá: khung nhiễu (quay đêm, hạt nhiều) cũng "nhiều chi tiết", và có thể được chọn thay cho một khung rõ nét nhưng ít họa tiết.

## Bên trong: cover bằng cách đổi dấu

`VideoFrameBuffer.updateFrameBuffer` tính hình chữ nhật để vẽ video vào canvas:

```js
let w = canvasW, h = canvasH;
let videoRatio = video.videoWidth / video.videoHeight;
let boxRatio = w / h;
if (fit === 'cover') { boxRatio *= -1; videoRatio *= -1; }
if (boxRatio > videoRatio) w = h * videoRatio;
else if (boxRatio < videoRatio) h = w / videoRatio;
ctx.drawImage(video, (canvasW - w) / 2, (canvasH - h) / 2, w, h);
```

Với `contain`, so sánh tỉ lệ quyết định cạnh nào phải co lại để video nằm gọn. Đổi dấu cả hai tỉ lệ đảo chiều phép so sánh, nên cạnh bị **giãn ra** thay vì co lại, đúng ý của `cover`. Nhưng phép nhân với tỉ lệ âm cho ra kích thước âm. Ví dụ canvas 160×90, video 4:3:

- `boxRatio = −1,78`, `videoRatio = −1,33`, nên nhánh `boxRatio < videoRatio` chạy: `h = 160 / −1,33 = −120`.
- Điểm vẽ: `y = (90 − (−120)) / 2 = 105`, kích thước `160 × −120`.

Chuẩn HTML định nghĩa hình chữ nhật đích của `drawImage` bằng bốn góc, và ghi rõ ảnh được xử lý theo chiều gốc dù kích thước âm. Hình chữ nhật từ y = 105 lùi lên 120 px là từ −15 tới 105: ảnh cao 120 px, nằm giữa canvas cao 90 px, cắt đều 15 px hai đầu. Không cần nhánh code riêng cho cover.

Đây là mẹo gọn, nhưng nó dựa vào một chi tiết của chuẩn mà ít người nhớ. Bản viết lại tính bản "thô" như Facebook để demo hiển thị, rồi chuẩn hoá về chiều dương trước khi vẽ.

## Bên trong: lỗi canvas dùng chung

Mọi `CanvasVideoThumbnail` trong một lần gọi giữ **cùng một canvas**. Mỗi vòng, `updateFrameBuffer` vẽ khung mới đè lên. Ảnh thu nhỏ chỉ mã hoá JPEG khi có người gọi `getURL()`, và nhớ kết quả:

```js
getURL() {
  if (!this.url) this.url = this.canvas.toDataURL('image/jpeg');
  return this.url;
}
```

Giờ đọc lại dòng chọn khung: `if (!best || thumb.getURL().length > best.getURL().length) best = thumb;`

1. Vòng 1: `best` là `null`, `!best` đúng, toán tử `||` ngắt mạch. `thumb1.getURL()` **không được gọi**. `best = thumb1`.
2. Vòng 2: canvas đang chứa khung 2. `thumb2.getURL()` mã hoá khung 2. Rồi `best.getURL()`, tức `thumb1.getURL()`, được gọi **lần đầu**, cũng mã hoá canvas, tức khung 2.
3. Hai chuỗi dài bằng nhau, `best` vẫn là `thumb1`, nhưng ảnh của nó giờ là khung 2 mãi mãi.

Kết quả: khung ở mốc đầu tiên không bao giờ được mã hoá. Ảnh #1 và #2 giống hệt nhau. Nếu không khung nào sau đó dài hơn, `selectedThumbnail` là ảnh #1 với `getTime()` là mốc đầu, nhưng hình là của mốc thứ hai.

Hậu quả thực tế nhỏ hơn mức nghe:

- Composer chỉ xin 1 ảnh, không có vòng 2, nên không dính.
- `getData()` (dùng khi cần blob thật để upload) tua lại đúng `getTime()` và vẽ lên canvas riêng, nên ảnh gửi lên server đúng.
- Chỉ ảnh xem trước của thư viện quảng cáo có thể lệch một khung. Và trớ trêu là lỗi này lại "giúp" né khung đen ở giây 0.

Bản viết lại mã hoá ngay sau mỗi lần vẽ, nên mỗi ảnh mang đúng khung của nó. Demo có công tắc mô phỏng lỗi để thấy ảnh nào đang mang hình của ảnh nào.

## Viết lại

::: spoiler `src/lib/videoThumbnails.ts`: fitRect, sampleTimes, generateThumbnails, fromVideoElement

```ts
/**
 * Lấy ảnh thu nhỏ từ video ngay trên trình duyệt, chọn khung "đẹp nhất"
 * theo kích thước JPEG (khung đen nén rất nhỏ).
 *
 * Viết lại từ ý tưởng của generateVideoThumbnails + VideoFrameBuffer trong
 * code Facebook, nhưng sửa lỗi cache URL dùng chung canvas.
 */

export type FitMode = 'contain' | 'cover';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Tính hình chữ nhật vẽ video vào canvas theo contain/cover.
 *
 * Mẹo của Facebook: với cover, đổi dấu cả hai tỉ lệ khung rồi dùng lại đúng
 * nhánh so sánh của contain. Kết quả có thể là chiều rộng hoặc chiều cao âm;
 * drawImage chuẩn hoá hình chữ nhật âm nên ảnh vẫn nằm giữa, không bị lật.
 * Hàm này trả cả bản "thô" (có thể âm) lẫn bản đã chuẩn hoá.
 */
export function fitRect(boxW: number, boxH: number, videoW: number, videoH: number, mode: FitMode): { raw: Rect; normalized: Rect } {
  let w = boxW;
  let h = boxH;
  let boxRatio = boxW / boxH;
  let videoRatio = videoW / videoH;
  if (mode === 'cover') {
    boxRatio = -boxRatio;
    videoRatio = -videoRatio;
  }
  if (boxRatio > videoRatio) w = h * videoRatio;
  else if (boxRatio < videoRatio) h = w / videoRatio;
  const raw = { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
  return { raw, normalized: normalizeRect(raw) };
}

export function normalizeRect(r: Rect): Rect {
  return {
    x: r.w < 0 ? r.x + r.w : r.x,
    y: r.h < 0 ? r.y + r.h : r.y,
    w: Math.abs(r.w),
    h: Math.abs(r.h),
  };
}

/**
 * Các mốc thời gian cần tua tới: start, start + step, ... (không bao giờ chạm
 * cuối video, vì khung cuối thường là màn đen hoặc logo kết).
 */
export function sampleTimes(duration: number, count: number, startOffset = 0, maxSpan: number | null = null): number[] {
  if (!(duration > 0) || count <= 0) return [];
  let span = Math.max(0, duration - startOffset);
  if (maxSpan != null) span = Math.min(span, maxSpan);
  const step = span / count;
  return Array.from({ length: count }, (_, i) => startOffset + i * step);
}

/** Vùng cắt cho video 360: stereo trái-phải lấy nửa trái, cubemap lấy 1 ô. */
export interface SphericalInfo {
  spherical: boolean;
  stereoMode?: 'left-right' | 'top-bottom' | 'mono';
  projectionType?: 'equirectangular' | 'cubemap';
}

export function sphericalCrop(info: SphericalInfo | null, videoW: number, videoH: number): Rect | null {
  if (!info?.spherical) return null;
  let w = videoW;
  let h = videoH;
  let x = 0;
  let y = 0;
  if (info.projectionType === 'cubemap') {
    // lưới 3×2, lấy ô giữa hàng dưới như FB (sx = w/3, sy = h/2)
    w = videoW / 3;
    h = videoH / 2;
    x = videoW / 3;
    y = videoH / 2;
  } else if (info.stereoMode === 'left-right') {
    w = videoW / 2;
  } else if (info.stereoMode === 'top-bottom') {
    h = videoH / 2;
  } else {
    return null;
  }
  return { x, y, w, h };
}

/** Nguồn khung hình trừu tượng, để chạy được cả với <video> lẫn nguồn giả. */
export interface FrameSource {
  duration: number;
  width: number;
  height: number;
  seek(time: number): Promise<void>;
  draw(ctx: CanvasRenderingContext2D, dest: Rect, crop: Rect | null): void;
}

export interface Thumbnail {
  index: number;
  time: number;
  url: string;
  /** độ dài data URL, dùng làm điểm "nhiều chi tiết" */
  score: number;
}

export interface ThumbnailOptions {
  count: number;
  width?: number;
  height?: number;
  mode?: FitMode;
  startOffset?: number;
  maxSpan?: number | null;
  crop?: Rect | null;
  quality?: number;
  createCanvas?: () => HTMLCanvasElement;
  signal?: AbortSignal;
}

export function pickBest<T extends { score: number }>(items: T[]): T | null {
  let best: T | null = null;
  for (const it of items) if (!best || it.score > best.score) best = it;
  return best;
}

/**
 * Lấy `count` ảnh thu nhỏ. Khác bản gốc: mã hoá JPEG ngay sau mỗi lần vẽ,
 * nên mỗi ảnh mang đúng khung của nó.
 */
export async function generateThumbnails(src: FrameSource, opts: ThumbnailOptions): Promise<{ thumbnails: Thumbnail[]; selected: Thumbnail | null }> {
  if (!src.width || !src.height) throw new Error('video chưa có kích thước (videoWidth = 0)');
  const width = opts.width ?? opts.crop?.w ?? src.width;
  const height = opts.height ?? opts.crop?.h ?? src.height;
  const canvas = (opts.createCanvas ?? (() => document.createElement('canvas')))();
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('không lấy được context 2d');

  const times = sampleTimes(src.duration, opts.count, opts.startOffset ?? 0, opts.maxSpan ?? null);
  const thumbnails: Thumbnail[] = [];
  for (let i = 0; i < times.length; i++) {
    if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    await src.seek(times[i]);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const dest = opts.crop ? { x: 0, y: 0, w: canvas.width, h: canvas.height } : fitRect(canvas.width, canvas.height, src.width, src.height, opts.mode ?? 'contain').normalized;
    src.draw(ctx, dest, opts.crop ?? null);
    const url = canvas.toDataURL('image/jpeg', opts.quality ?? 0.8);
    thumbnails.push({ index: i, time: times[i], url, score: url.length });
  }
  return { thumbnails, selected: pickBest(thumbnails) };
}

/** Bọc <video> thành FrameSource: chờ "seeked", rồi chờ có dữ liệu khung. */
export function fromVideoElement(video: HTMLVideoElement, timeoutMs = 5000): FrameSource {
  const HAVE_CURRENT_DATA = 2;
  const waitFor = (type: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        video.removeEventListener(type, done);
        reject(new Error(`hết giờ chờ "${type}"`));
      }, timeoutMs);
      function done() {
        clearTimeout(timer);
        resolve();
      }
      video.addEventListener(type, done, { once: true });
    });
  return {
    get duration() {
      return video.duration;
    },
    get width() {
      return video.videoWidth;
    },
    get height() {
      return video.videoHeight;
    },
    async seek(time: number) {
      const seeked = waitFor('seeked');
      // gán currentTime luôn chạy thuật toán seek, kể cả khi giá trị không đổi
      video.currentTime = time;
      await seeked;
      if (video.readyState < HAVE_CURRENT_DATA) await waitFor('loadeddata');
    },
    draw(ctx, dest, crop) {
      if (crop) ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, dest.x, dest.y, dest.w, dest.h);
      else ctx.drawImage(video, dest.x, dest.y, dest.w, dest.h);
    },
  };
}

/**
 * Mô phỏng lỗi của bản gốc: mọi thumbnail dùng chung một canvas, URL chỉ được
 * mã hoá lần đầu gọi getURL(). Vòng chọn "tốt nhất" bỏ qua getURL() của
 * thumbnail đầu (vì `!best ||` ngắt mạch), nên lần đầu nó bị mã hoá là ở vòng 2,
 * khi canvas đã vẽ khung 2.
 *
 * Đầu vào: điểm (độ dài JPEG) của từng khung thật. Đầu ra: mỗi thumbnail
 * cuối cùng mang ảnh của khung nào, và thumbnail nào được chọn.
 */
export function simulateSharedCanvasBug(frameScores: number[]): { imageOf: number[]; selected: number } {
  const n = frameScores.length;
  const cached: (number | null)[] = Array(n).fill(null);
  let canvasFrame = -1;
  const getURL = (i: number) => {
    if (cached[i] == null) cached[i] = canvasFrame;
    return frameScores[cached[i] as number];
  };
  let best = -1;
  for (let i = 0; i < n; i++) {
    canvasFrame = i; // updateFrameBuffer vẽ khung i lên canvas dùng chung
    if (best < 0 || getURL(i) > getURL(best)) best = i;
  }
  // ai gọi getURL() sau vòng lặp sẽ nhận khung cuối nếu chưa có cache
  const imageOf = cached.map((c) => (c == null ? n - 1 : c));
  return { imageOf, selected: best };
}
```

:::

## Đi qua code

- **`FrameSource`** tách phần "tua và vẽ" ra khỏi vòng lặp. `fromVideoElement` bọc `<video>` thật; demo dùng một nguồn giả vẽ bằng canvas để chạy được mà không cần file mẫu. Nhờ vậy vòng lặp test được trong Node bằng canvas giả.
- **`sampleTimes`** trả về các mốc `start + i × step`. `maxSpan` giới hạn đoạn được lấy mẫu (Facebook có tham số này cho video rất dài: không cần rải 5 ảnh trên 2 giờ).
- **`fitRect`** trả cả `raw` (có thể âm, đúng như Facebook tính) và `normalized`. Chỉ bản chuẩn hoá được dùng để vẽ.
- **`generateThumbnails`** vẽ, gọi `toDataURL` ngay, lưu `score = url.length`. `pickBest` chọn điểm cao nhất; hoà thì giữ ảnh đến trước.
- **`sphericalCrop`** cắt theo video gốc. Bản gốc tính vùng cắt từ kích thước ảnh **đích** (`width / 2`, `width / 3`), chỉ đúng khi ảnh đích có cùng kích thước video, như ở thư viện quảng cáo.
- **`simulateSharedCanvasBug`** chỉ để demo: nhận điểm của từng khung thật, chạy đúng logic cache lười của bản gốc, trả về ảnh nào mang khung nào.

## Tại sao không làm cách khác?

**Phân tích pixel để tránh khung đen.** Chính xác hơn, nhưng phải gọi `getImageData` (đọc ngược từ GPU về CPU, chậm) rồi duyệt hàng triệu pixel ở độ phân giải gốc. Độ dài JPEG có sẵn sau bước mã hoá vốn phải làm.

**Lấy khung ở 10% thời lượng, bỏ qua lựa chọn.** Nhiều sản phẩm làm vậy và đủ dùng. Nhưng một mốc cố định vẫn có thể rơi vào cảnh chuyển, và người dùng không được chọn. Lấy 5 khung cho phép vừa tự chọn vừa cho người dùng đổi.

**`requestVideoFrameCallback`.** API này báo khi một khung thật sự đã được đưa lên màn hình, chính xác hơn `seeked`. Nhưng nó chạy theo nhịp phát, hợp cho video đang chạy hơn là tua nhảy cóc. Safari và Chromium có, Firefox mới có gần đây; với tua rời rạc, `seeked` cộng kiểm tra `readyState` vẫn là cách phổ biến nhất.

**WebCodecs (`VideoDecoder`).** Giải mã đúng khung mình muốn mà không cần thẻ `<video>`, nhưng phải tự tách container (MP4, WebM) bằng thư viện như mp4box.js. Đáng làm khi cần hàng trăm khung (thanh tua có ảnh xem trước), quá nặng cho 5 ảnh.

## Edge case và cạm bẫy

- **Canvas bị "nhiễm bẩn".** Video từ domain khác không có CORS làm canvas tainted, `toDataURL` ném `SecurityError`. File người dùng chọn qua `URL.createObjectURL` cùng origin nên không gặp.
- **Bộ nhớ.** Thư viện quảng cáo lấy 5 ảnh ở độ phân giải gốc. Với video 4K, mỗi data URL có thể vài MB, nằm trong state dưới dạng chuỗi base64 (to hơn nhị phân khoảng 33%). Ảnh thu nhỏ nên được thu về kích thước hiển thị trước khi mã hoá.
- **Video dọc và ảnh ngang.** `contain` để lại hai dải đen; khi chấm điểm, dải đen làm điểm của mọi khung giảm đều nên thứ tự không đổi, nhưng ảnh trông kém. `cover` thường hợp hơn cho ảnh đại diện.
- **iOS và thẻ `<video>` không gắn vào trang.** Một số phiên bản Safari không tải dữ liệu cho video chưa từng được phát hay chưa gắn vào DOM. Nếu `seeked` không tới, thêm `muted`, `playsInline` và gắn thẻ vào trang (ẩn đi) là cách thường gặp.
- **`duration` là `Infinity` hoặc `NaN`.** Một số file WebM ghi từ `MediaRecorder` không có thời lượng trong header. `sampleTimes` trả mảng rỗng khi `duration` không hợp lệ thay vì tua tới `NaN`.
- **Mốc đầu tiên.** Mốc đầu là `start` (thường 0), đúng chỗ dễ là màn đen nhất. Nếu không cần cho người dùng chọn, đặt `startOffset` khoảng 1 giây là cách rẻ nhất để có ảnh đẹp hơn.

## Dùng trong dự án

```tsx
async function onPickVideo(file: File) {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));

  const { thumbnails, selected } = await generateThumbnails(fromVideoElement(video), {
    count: 5,
    width: 320,
    height: 180,
    mode: 'cover',
    startOffset: Math.min(1, video.duration / 10),
  });
  setPreview(selected?.url ?? null);
  setChoices(thumbnails);       // cho người dùng đổi ảnh
  URL.revokeObjectURL(url);
}
```

Khi cần blob để upload thay vì data URL, đổi `toDataURL` thành `canvas.toBlob(cb, 'image/jpeg', 0.8)`: vẫn lấy được `blob.size` làm điểm, và không phải giữ chuỗi base64 trong bộ nhớ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { fitRect, generateThumbnails, sampleTimes, simulateSharedCanvasBug } from './videoThumbnails';

describe('video thumbnails', () => {
  it('cover bằng cách đổi dấu cho kích thước âm, chuẩn hoá thì nằm giữa', () => {
    const { raw, normalized } = fitRect(160, 90, 640, 480, 'cover');
    expect(raw).toEqual({ x: 0, y: 105, w: 160, h: -120 });
    expect(normalized).toEqual({ x: 0, y: -15, w: 160, h: 120 });
  });

  it('các mốc đều nhau và không chạm cuối', () => {
    expect(sampleTimes(10, 5)).toEqual([0, 2, 4, 6, 8]);
    expect(sampleTimes(NaN, 3)).toEqual([]);
  });

  it('chọn khung có JPEG dài nhất', async () => {
    let t = 0;
    const src = { duration: 10, width: 64, height: 36, seek: async (x: number) => void (t = x), draw() {} };
    const canvas = () => ({ width: 0, height: 0, getContext: () => ({ clearRect() {} }), toDataURL: () => 'x'.repeat(t === 4 ? 50 : 10) }) as unknown as HTMLCanvasElement;
    const res = await generateThumbnails(src, { count: 5, createCanvas: canvas });
    expect(res.selected?.time).toBe(4);
  });

  it('mô phỏng lỗi: ảnh đầu mang hình của khung thứ hai', () => {
    expect(simulateSharedCanvasBug([100, 900, 500])).toEqual({ imageOf: [1, 1, 2], selected: 0 });
  });
});
```

:::

## So với thư viện và chuẩn web

- **`<video>` + canvas** là cách mọi thư viện thumbnail phía client dùng (ví dụ `video-thumbnail-generator` trên npm). Phần khác nhau nằm ở chọn khung, và hiếm thư viện nào chấm điểm.
- **`HTMLVideoElement.requestVideoFrameCallback()`**: báo thời điểm trình bày chính xác của từng khung khi video đang phát.
- **WebCodecs `VideoDecoder` + `VideoFrame`**: giải mã từng khung không cần thẻ video, vẽ thẳng lên canvas hay `OffscreenCanvas` trong worker.
- **FFmpeg** phía server có bộ lọc `thumbnail` chọn khung "đại diện nhất" trong một nhóm khung bằng histogram màu. Ý tưởng cùng họ với chấm điểm theo kích thước JPEG, chỉ là đo bằng thống kê màu.
- **`object-fit: cover`** trong CSS làm đúng việc của nhánh cover, cho ảnh và video hiển thị. Canvas không có thuộc tính đó, nên phải tự tính như trên.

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

- **#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất** (bài này)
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




