---
title: 'Học từ Facebook #107: Nén log trước khi gửi, Snappy viết bằng JS và CompressionStream'
description: 'Facebook nén từng lô log bằng deflate qua CompressionStream, không có thì dùng Snappy viết bằng JavaScript, chỉ giữ bản nén khi nó nhỏ hơn, gửi nhị phân thành phần riêng của FormData. Trace hiệu năng ghi thời gian dạng delta. Và một hàm nén âm thầm trả null khi gặp ký tự ngoài ASCII.'
date: '2026-12-13T09:02'
series: facebook
seriesOrder: 107
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-snappy.png
tags: ['facebook', 'compression', 'logging', 'performance', 'web-api']
---

Bài [#7 Banzai](/blogs/facebook-batch-logger) nói về việc gom log thành lô rồi gửi bằng `sendBeacon`, và chỉ nhắc chuyện nén trong một câu. Bài này đi vào câu đó. Log hành vi (impression, click, thời gian xem) là JSON lặp đi lặp lại: cùng tên field, cùng tên trang, cùng tiền tố id. Một lô 500 event nặng khoảng 47 KB; nén xong còn 4 đến 7 KB. Trên mạng di động, đó là khác biệt giữa một request nhỏ và một request bị cắt khi người dùng đóng tab.

Facebook có hai đường nén: **deflate** của trình duyệt qua `CompressionStream` khi có, và **Snappy viết bằng JavaScript thuần** khi không có. Bài này đọc cả hai, viết lại một bản Snappy nhỏ để hiểu nó làm gì, và chỉ ra một lỗi im lặng: hàm nén trace hiệu năng bỏ cuộc (trả `null`) khi chuỗi có bất kỳ ký tự nào ngoài ASCII, và trace đó bị đánh dấu "xong" mà không được gửi.

> [!TIP]
> **Tóm tắt**
> - Có `CompressionStream('deflate')` thì nén bất đồng bộ bằng nó (kiểm tra hỗ trợ một lần, có `try/catch` vì constructor ném lỗi với định dạng lạ). Không có thì nén đồng bộ bằng **Snappy** viết bằng JS. Lỗi gì cũng gửi bản gốc, không làm mất log.
> - Chỉ dùng bản nén khi nó **nhỏ hơn** bản gốc. Bản nén là nhị phân, nên được tách thành một **phần Blob riêng** trong `FormData` (`post_0`, `post_1`…), trong JSON chỉ giữ tên phần. Không base64, không mất thêm 33%.
> - Snappy chỉ có hai lệnh: chép nguyên (literal) và lấy lại đoạn đã gặp (copy). Nén kém deflate (khoảng 14% so với 9% ở thử nghiệm của mình) nhưng mã ngắn và nhanh, viết bằng JS được.
> - Trace hiệu năng ghi thời gian là **delta micro giây so với event trước**: số ngắn hơn, lặp nhiều hơn, nén tốt hơn. Nhưng hàm nén trace đổi chuỗi sang byte bằng `charCodeAt` và trả `null` nếu gặp mã > 127. Một annotation tiếng Việt là đủ để trace bị bỏ.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/log-compression-snappy" title="Demo log-compression-snappy" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/log-compression-snappy" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/logCompression.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/logCompression.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### `BanzaiCompressionUtils` (bundle `4_css_colors.js`)

Banzai gom log thành các "wad" (một lô cho một route). Wad nào được đánh dấu `needs_compression` thì đi qua module này. Kiểm tra hỗ trợ được bọc trong `once()`, chỉ chạy một lần:

```js
const canDeflate = once(() => {
  if (window.CompressionStream == null || window.Response == null) return false;
  try { new CompressionStream('deflate'); } catch { return false; }
  return true;
});
```

Đường bất đồng bộ, `compressWadAsync(wad, 'deflate')` (đã đọc lại cho dễ hiểu):

```js
if (!canDeflate()) return compressWadAsync(wad, 'snappy');   // rơi về Snappy đồng bộ
const json = JSON.stringify(wad.posts);
const body = new Response(json).body.pipeThrough(new CompressionStream('deflate'));
return new Response(body).arrayBuffer().then((buf) => {
  if (buf.byteLength < json.length) {
    wad.posts = new Uint8Array(buf);
    wad.compression = 'deflate';
    wad.snappy_ms = Math.ceil(performance.now() - t0);   // tên field cũ, đo cả deflate
  } else wad.compression = '';
}).catch(() => { wad.compression = ''; });
```

Mấy điểm đáng học:

- **`new Response(string).body`** là cách ngắn nhất để biến một chuỗi thành `ReadableStream` byte UTF-8; `new Response(stream).arrayBuffer()` là cách ngắn nhất để gom stream lại. Không cần tự viết reader.
- **So kích thước trước khi nhận.** Lô quá nhỏ hoặc toàn dữ liệu ngẫu nhiên có thể nén ra to hơn. (Phép so dùng `json.length`, tức số code unit UTF-16, chứ không phải số byte UTF-8. Với log tiếng Việt, số byte lớn hơn số ký tự, nên đôi khi một bản nén có lợi vẫn bị từ chối. Lỗi nhỏ, bản viết lại so byte với byte.)
- **Thời gian nén được gửi kèm** (`snappy_ms`) để server theo dõi chi phí trên máy người dùng.
- Đường **đồng bộ** `compressWad(wad, 'deflate')` không dùng được stream, nên tự đổi sang Snappy.

Khi gửi, `outOfBandsPosts(wads)` duyệt các wad đã nén: mỗi wad thành một `Blob` kiểu `application/octet-stream` với tên `post_0`, `post_1`…, và field `posts` của wad được thay bằng chỉ số. JSON điều khiển và các Blob đi chung một `FormData`.

### `SnappyCompress` và `SnappyCompressUtil` (cùng bundle)

`SnappyCompress` là một bản cài đặt định dạng Snappy của Google bằng JS thuần: chia đầu vào thành khối 64 KB, băm 4 byte bằng phép nhân với hằng số `0x1E35A7BD`, bảng băm `Uint16Array` được **cache theo kích thước** (tối đa 2¹⁴ ô) để không cấp phát lại mỗi lần nén, và một mẹo "bỏ qua": sau mỗi 32 lần dò không khớp thì bước nhảy tăng thêm 1 byte, để dữ liệu không nén được không tốn thời gian.

`SnappyCompressUtil` có hai cửa vào. `compressStringToSnappyBinary` dùng `TextEncoder` (đúng với mọi ký tự) và trả `Uint8Array`. `compressStringToSnappy` thì làm thế này:

```js
compressStringToSnappy(s) {
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 127) return null;          // không phải ASCII: bỏ cuộc
    bytes[i] = c;
  }
  return btoa(binaryString(SnappyCompress.compress(bytes)));
}
```

Có lẽ hàm này có từ trước khi `TextEncoder` phổ biến. Nó vẫn được dùng ở một chỗ quan trọng.

### `FBLoomSerializer` (bundle `26.js`) và `FBLoom` (bundle `3.js`)

FBLoom là bộ ghi trace hiệu năng: trong lúc một tương tác được đo (QPL marker, ví dụ "mở bảng tin"), nó gom event từ nhiều nguồn: QPL start/point/end, Resource Timing, interaction trace, tiến độ visual completion, độ dài hàng đợi của scheduler. Khi trace kết thúc, serializer ghi:

```text
{header JSON: start_time_us, end_time_us, start_uri, client_rev…}
{}
{dữ liệu JS Self-Profiling hoặc null}
[1765600000123456,"QPL_START",25952257,0]
[1520,"RESOURCE_TIMING_START","script",17,"https://…/app.js",…]
[87,"QPL_POINT",25952257,0,"render"]
```

Mỗi dòng sau phần đầu là một mảng `[delta, type, ...field]`, với `delta` là **micro giây kể từ event trước** (event đầu tiên tính từ 0, tức là thời điểm tuyệt đối). Event nằm ngoài khoảng `[start, end]` của trace bị bỏ, mẫu của profiler cũng được lọc theo khoảng đó. Field của mỗi loại event được ghi theo thứ tự cố định, không có tên field: rẻ hơn object rất nhiều.

Rồi dòng cuối cùng của serializer:

```js
return SnappyCompressUtil.compressStringToSnappy(text);
```

Và phía `FBLoom`:

```js
const trace = FBLoomSerializer.serialize(header, buffer, profilerData);
if (trace != null) {
  Banzai.post('loom_trace', { trace, ... }, { compress: false, callback: () => setStatus('COMPLETE') });
  setStatus('UPLOAD_PENDING');
} else {
  setStatus('COMPLETE');               // null: coi như xong, không gửi, không log
}
```

`compress: false` vì dữ liệu đã nén rồi. Nhưng nếu chuỗi trace có **một** ký tự ngoài ASCII ở bất kỳ đâu (giá trị của một QPL annotation, tên hàm hay URL chưa mã hoá trong dữ liệu profiler), `compressStringToSnappy` trả `null`, và trace bị đánh dấu `COMPLETE` mà không được gửi. Không có cảnh báo, không có bộ đếm. Từ phía server, nó trông như phiên đó không được lấy mẫu. Trace của người dùng có giao diện không phải tiếng Anh dễ bị rơi hơn, tức là dữ liệu hiệu năng lệch về một nhóm người dùng mà không ai nhận ra. Sửa chỉ cần đổi sang `compressStringToSnappyBinary` (đã có sẵn, dùng `TextEncoder`).

```mermaid
flowchart TD
  A[lô log JSON] --> B{CompressionStream deflate?}
  B -- có --> C[nén bất đồng bộ]
  B -- không --> D[Snappy JS, đồng bộ]
  C --> E{nhỏ hơn bản gốc?}
  D --> E
  E -- có --> F[Blob post_N trong FormData]
  E -- không --> G[gửi JSON gốc]
  C -- lỗi --> G
  T[trace NDJSON, thời gian delta] --> U{toàn ASCII?}
  U -- có --> V[Snappy + base64, gửi]
  U -- không --> W[trả null: đánh dấu xong, không gửi]
```

## Bên trong: Snappy làm gì

Snappy (Google, 2011) thuộc họ LZ77 như deflate, nhưng bỏ hẳn bước mã hoá entropy (Huffman). Đầu ra là độ dài gốc (varint) rồi một chuỗi lệnh, mỗi lệnh bắt đầu bằng một byte tag, 2 bit thấp cho biết loại:

- `00` **literal**: 6 bit còn lại là `độ dài − 1` (đến 60); dài hơn thì 1 đến 4 byte độ dài theo sau. Rồi tới chính các byte đó.
- `01` **copy, offset 1 byte**: độ dài 4 đến 11, offset 11 bit (đến 2047).
- `10` **copy, offset 2 byte**: độ dài 1 đến 64, offset đến 65535.
- `11` copy, offset 4 byte (không cần khi nén theo khối 64 KB).

Nén là tìm đoạn 4 byte đã gặp bằng bảng băm (không tìm đoạn dài nhất như deflate, chỉ lấy ứng viên duy nhất trong ô băm), mở rộng đoạn khớp hết mức, ghi literal cho phần chưa khớp và copy cho phần khớp. Giải nén là đọc tag và chép byte, đơn giản đến mức chạy gần tốc độ `memcpy`. Một copy có `offset < length` chép lại chính phần nó vừa chép, nên `"abc"` lặp 9 lần chỉ còn một literal 3 byte và một copy 24 byte (demo phần 2 tô màu từng lệnh).

Vì không có Huffman, Snappy nén kém hơn: thử với 500 event log (47.221 byte), bản Snappy viết lại ra 6.701 byte, deflate của zlib ra 4.071 byte. Đổi lại, nó chạy nhanh, mã nén chỉ vài trăm dòng, và tốc độ ổn định với mọi loại dữ liệu nhờ mẹo bỏ qua.

**Thời gian delta** giúp nén vì hai lý do. Số ngắn hơn: `1765600000123456` (16 chữ số) so với `1520`. Và lặp lại nhiều hơn: các event cách nhau đều đặn cho cùng chuỗi delta, mà thuật toán LZ chỉ thấy được chuỗi lặp nguyên văn. Thử 2.000 event cách nhau ngẫu nhiên đến 20 ms: dạng tuyệt đối 91 KB (Snappy 27 KB, deflate 16 KB), dạng delta 68 KB (Snappy 22 KB, deflate 12,5 KB).

## Viết lại

`src/lib/logCompression.ts` gồm ba phần: Snappy (nén và giải nén có ghi lại lệnh để demo vẽ), chọn cách nén cho một lô, và trace NDJSON.

Vòng lặp chính của Snappy cho một khối:

```ts title=src/lib/logCompression.ts
const hash = (v: number, shift: number) => Math.imul(v, 0x1e35a7bd) >>> shift;

function compressBlock(src: Uint8Array, start: number, end: number, out: Uint8Array, op: number) {
  const len = end - start;
  let bits = 8;
  while (1 << bits < len && bits < MAX_HASH_BITS) bits++;
  const table = (tables[bits] ??= new Uint16Array(1 << bits));
  table.fill(0);
  const shift = 32 - bits;

  let ip = start;
  let nextEmit = start;
  const ipLimit = end - 15; // chừa lề để load32 không đọc quá cuối
  if (len >= 15) {
    ip++;
    let skip = 32;
    while (ip < ipLimit) {
      const h = hash(load32(src, ip), shift);
      const candidate = start + table[h];
      table[h] = ip - start;
      if (candidate < ip && eq4(src, candidate, ip)) {
        op = emitLiteral(src, nextEmit, ip - nextEmit, out, op);
        let m = 4;
        while (ip + m < end && src[ip + m] === src[candidate + m]) m++;
        op = emitCopy(out, op, ip - candidate, m);
        ip += m;
        nextEmit = ip;
        skip = 32;
        if (ip < ipLimit) table[hash(load32(src, ip - 1), shift)] = ip - 1 - start;
        continue;
      }
      // không khớp: bước nhảy tăng dần sau mỗi 32 lần trượt
      ip += skip >>> 5;
      skip++;
    }
  }
  if (nextEmit < end) op = emitLiteral(src, nextEmit, end - nextEmit, out, op);
  return op;
}
```

::: spoiler Ghi lệnh literal và copy

```ts title=src/lib/logCompression.ts
function emitLiteral(src: Uint8Array, from: number, len: number, out: Uint8Array, op: number) {
  if (len === 0) return op; // khớp ngay sau một lệnh copy: không có literal xen giữa
  const n = len - 1;
  if (n < 60) {
    out[op++] = n << 2;
  } else if (n < 256) {
    out[op++] = 60 << 2;
    out[op++] = n;
  } else {
    out[op++] = 61 << 2;
    out[op++] = n & 0xff;
    out[op++] = n >>> 8;
  }
  out.set(src.subarray(from, from + len), op);
  return op + len;
}

function emitCopyOnce(out: Uint8Array, op: number, offset: number, len: number) {
  if (len < 12 && offset < 2048) {
    out[op++] = 1 | ((len - 4) << 2) | ((offset >>> 8) << 5);
    out[op++] = offset & 0xff;
  } else {
    out[op++] = 2 | ((len - 1) << 2);
    out[op++] = offset & 0xff;
    out[op++] = offset >>> 8;
  }
  return op;
}

function emitCopy(out: Uint8Array, op: number, offset: number, len: number) {
  // mỗi lệnh copy dài tối đa 64; tách sao cho phần cuối còn ≥ 4 byte
  while (len >= 68) {
    op = emitCopyOnce(out, op, offset, 64);
    len -= 64;
  }
  if (len > 64) {
    op = emitCopyOnce(out, op, offset, 60);
    len -= 60;
  }
  return emitCopyOnce(out, op, offset, len);
}
```

:::

Chọn cách nén cho một lô, và gói thành `FormData`:

```ts title=src/lib/logCompression.ts
export async function packBatch(posts: unknown, prefer: 'deflate' | 'snappy' = 'deflate'): Promise<Packed> {
  const t0 = performance.now();
  const raw = new TextEncoder().encode(JSON.stringify(posts));
  let body: Uint8Array = raw;
  let encoding: Encoding = '';
  try {
    if (prefer === 'deflate' && supportsCompressionStream('deflate')) {
      const z = await streamCompress(raw, 'deflate');
      if (z.length < raw.length) [body, encoding] = [z, 'deflate'];
    } else {
      const s = snappyCompress(raw);
      if (s.length < raw.length) [body, encoding] = [s, 'snappy'];
    }
  } catch {
    // nén lỗi thì gửi bản gốc, không làm mất log
  }
  return { encoding, body, rawBytes: raw.length, ms: performance.now() - t0 };
}

export function toFormData(batches: Packed[]): FormData {
  const fd = new FormData();
  const meta = batches.map((b, i) => {
    if (b.encoding === '') return { compression: '', posts: new TextDecoder().decode(b.body) };
    fd.append(`post_${i}`, new Blob([b.body as BlobPart], { type: 'application/octet-stream' }));
    return { compression: b.encoding, posts: `post_${i}` };
  });
  fd.append('q', JSON.stringify(meta));
  return fd;
}
```

Trace với thời gian delta:

```ts title=src/lib/logCompression.ts
export function encodeTrace(header: { start: number; end: number } & Record<string, unknown>, events: TraceEvent[], delta = true): string {
  const startUs = Math.round(header.start * 1000);
  const endUs = Math.round(header.end * 1000);
  let out = JSON.stringify({ ...header, start_time_us: startUs, end_time_us: endUs }) + '\n';
  let prev = 0;
  for (const e of events) {
    const us = Math.round(e.t * 1000);
    if (us < startUs || us > endUs) continue;
    const time = delta ? us - prev : us;
    prev = us;
    out += JSON.stringify([time, e.type, ...e.args]) + '\n';
  }
  return out;
}
```

## Đi qua code

- `tables[bits] ??= new Uint16Array(...)`: cache bảng băm theo kích thước như bản gốc, chỉ cần `fill(0)` mỗi lần. Giá trị trong bảng là vị trí **tương đối trong khối**, vừa 16 bit vì khối tối đa 64 KB.
- `ipLimit = end − 15`: chừa lề cuối để `load32` không đọc quá mảng; 15 byte cuối luôn thành literal.
- `if (len === 0) return op` trong `emitLiteral`: khi một đoạn khớp nối ngay sau đoạn khớp trước, không có literal xen giữa. Thiếu dòng này thì ghi ra một tag literal độ dài 0 không hợp lệ (mình mắc lỗi này ở bản đầu; bộ giải nén của chính Facebook cũng từ chối đầu ra đó).
- `snappyUncompress(src, tokens?)` kiểm tra từng lệnh (offset 0, offset vượt quá phần đã giải, độ dài vượt biên) và ném lỗi thay vì đọc rác. Tham số `tokens` chỉ để demo vẽ.
- `packBatch` so **byte với byte** và bọc mọi thứ trong `try`: nén là tối ưu, không bao giờ được làm mất log.
- `encodeTrace` lọc event theo khoảng của trace **trước** khi tính delta, nên delta luôn so với event được ghi ngay trước.

**Khác bản gốc:** bản gốc đọc chuỗi bằng `charCodeAt` ở hàm nén trace; bản viết lại luôn dùng `TextEncoder`. `fbCompressStringToSnappyBase64` giữ lại hành vi cũ chỉ để demo so sánh.

## Tại sao không làm cách khác?

- **Chỉ dùng `CompressionStream`.** Hiện nay mọi trình duyệt chính đều có (Safari từ 16.4, Firefox từ 113), nhưng một phần người dùng chưa cập nhật, và đường đồng bộ (gửi lúc đóng trang, `sendBeacon` trong `pagehide`) không đợi được Promise. Snappy JS là phương án chạy được mọi nơi, đồng bộ.
- **Nén bằng thư viện deflate JS (pako, fflate).** Nén tốt hơn Snappy nhưng mã to hơn nhiều và chậm hơn. Với log, tốc độ và kích thước bundle quan trọng hơn vài KB.
- **Base64 rồi nhét vào JSON.** Đơn giản nhưng mất 33%, xoá gần hết lợi ích của Snappy với lô nhỏ. Tách Blob trong `FormData` giữ nguyên byte.
- **Để HTTP nén.** `Content-Encoding` chỉ nén **phản hồi** từ server; trình duyệt không tự nén thân request.

## Edge case và cạm bẫy

- **`new CompressionStream('deflate')` ném lỗi** với định dạng trình duyệt không hỗ trợ (ví dụ `deflate-raw` ở trình duyệt cũ, hay một định dạng chưa có trong chuẩn). Luôn kiểm tra trong `try`.
- **`'deflate'` là zlib** (có header 2 byte và Adler-32 ở cuối), không phải deflate thô. Server phải giải đúng loại; Python `zlib.decompress`, Node `zlib.inflateSync` mặc định là zlib.
- **Lô nhỏ:** dưới vài trăm byte, bản nén thường to hơn. Nhánh "chỉ nhận khi nhỏ hơn" xử lý việc này, nhưng vẫn tốn thời gian nén; có thể bỏ qua nén khi lô dưới một ngưỡng.
- **Nén đồng bộ trên main thread:** Snappy nhanh nhưng 1 MB vẫn tốn vài ms. Giữ lô nhỏ, hoặc nén trong worker.
- **`String.fromCharCode(...bytes)`** với mảng lớn tràn stack; `toBase64` trong bản viết lại chia khúc 32 KB.
- **Đừng đổi chuỗi sang byte bằng `charCodeAt`.** Mọi chỗ cần byte, dùng `TextEncoder`.

## Dùng trong dự án

Gom log rồi gửi khi rời trang:

```ts
const queue: unknown[] = [];
export const log = (e: unknown) => queue.push(e);

async function flush() {
  if (!queue.length) return;
  const batch = await packBatch(queue.splice(0));
  await fetch('/log', { method: 'POST', body: toFormData([batch]), keepalive: true });
}

// đường đồng bộ khi đóng trang: Snappy, sendBeacon
addEventListener('pagehide', () => {
  if (!queue.length) return;
  const raw = new TextEncoder().encode(JSON.stringify(queue.splice(0)));
  const s = snappyCompress(raw);
  navigator.sendBeacon('/log?enc=snappy', s.length < raw.length ? s : raw);
});
```

Phía server: Node có thể giải Snappy bằng package `snappy`, Go có `github.com/golang/snappy`, Python có `python-snappy` (định dạng khối, không phải định dạng "framed").

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeTrace, encodeTrace, fbCompressStringToSnappyBase64, packBatch, snappyCompress, snappyUncompress, type SnappyToken } from './logCompression';

const enc = new TextEncoder();

describe('snappy', () => {
  it('nén rồi giải nén ra đúng dữ liệu, kể cả dữ liệu ngẫu nhiên', () => {
    for (const n of [0, 1, 14, 15, 100, 70_000, 200_000]) {
      const a = new Uint8Array(n).map((_, i) => (i % 7 === 0 ? Math.random() * 256 : i % 13));
      expect(snappyUncompress(snappyCompress(a))).toEqual(a);
    }
  });

  it('chuỗi lặp thành literal + copy chồng lấn', () => {
    const tokens: SnappyToken[] = [];
    snappyUncompress(snappyCompress(enc.encode('abc'.repeat(9))), tokens);
    expect(tokens).toEqual([
      { type: 'literal', length: 3, start: 0 },
      { type: 'copy', length: 24, offset: 3, start: 3 },
    ]);
  });

  it('hành vi cũ: ký tự ngoài ASCII trả null', () => {
    expect(fbCompressStringToSnappyBase64('xin chào')).toBeNull();
    expect(fbCompressStringToSnappyBase64('xin chao')).not.toBeNull();
  });
});

describe('packBatch và trace', () => {
  it('deflate giải được bằng zlib', async () => {
    const posts = Array.from({ length: 200 }, (_, i) => ({ event: 'click', page: '/feed', i }));
    const p = await packBatch(posts);
    expect(p.encoding).toBe('deflate');
    expect(JSON.parse(inflateSync(p.body).toString())).toEqual(posts);
  });

  it('delta giải lại đúng thời điểm, bỏ event ngoài khoảng', () => {
    const text = encodeTrace({ start: 10, end: 20 }, [
      { t: 5, type: 'early', args: [] },
      { t: 10.5, type: 'a', args: [1] },
      { t: 12.25, type: 'b', args: [] },
    ]);
    expect(decodeTrace(text).events.map((e) => e.us)).toEqual([10500, 12250]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Compression Streams API** (`CompressionStream`, `DecompressionStream`): hỗ trợ `gzip`, `deflate`, `deflate-raw`.
- **`snappyjs`** (npm): Snappy thuần JS, cả nén và giải nén, cùng định dạng khối.
- **`fflate`, `pako`**: deflate/gzip bằng JS khi không có `CompressionStream`, `fflate` nhỏ và nhanh hơn.
- **`navigator.sendBeacon`** nhận `Blob`, `ArrayBuffer`, `FormData`; giới hạn khoảng 64 KB tổng cho các request đang treo, nên nén giúp vừa giới hạn.
- **OpenTelemetry JS**: exporter OTLP/HTTP có tuỳ chọn `compression: 'gzip'` để nén thân request ở client.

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
- **#107 Nén log: Snappy bằng JS, CompressionStream, trace delta** (bài này)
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




