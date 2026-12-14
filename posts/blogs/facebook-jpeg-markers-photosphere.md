---
title: 'Học từ Facebook #182: Đọc marker JPEG lấy kích thước, EXIF, XMP và đoán ảnh 360 trước khi tải lên'
description: 'Trước khi tải một ảnh lên, Facebook đọc thẳng các marker của file JPEG trong trình duyệt: nhảy từ khối này sang khối khác theo độ dài ghi trong header, lấy kích thước ở SOF, EXIF và XMP ở APP1, dừng ở SOS. Từ đó SphericalImageUtils đoán ảnh có thể là ảnh 360 hay không (GPano trong XMP, cạnh dài từ 2048px, tỉ lệ 2:1, có hãng và đời máy) rồi mới hỏi máy chủ. Bài này đọc hai module đó và viết lại không cần thư viện EXIF.'
date: '2026-12-14T07:00'
series: facebook
seriesOrder: 182
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-jpeg-markers-photosphere.png
tags: ['facebook', 'jpeg', 'exif', 'binary', 'upload']
---

Bạn chọn một ảnh để đăng. Trước khi byte nào được gửi đi, trang đã cần biết vài điều về ảnh: kích thước thật, ảnh chụp bằng máy gì, và nhất là ảnh này có phải ảnh 360 độ (photosphere) để hiển thị bằng trình xem xoay được hay không. Giải nén cả ảnh để lấy mấy thông tin đó thì tốn bộ nhớ và chậm, nhất là với ảnh 30 megapixel.

Facebook không giải nén. `ImageMetadata` đọc file như một dãy byte, đi qua các **marker** của định dạng JPEG, lấy đúng mấy khối chứa metadata rồi dừng trước phần dữ liệu ảnh nén. `SphericalImageUtils` dùng kết quả đó cho một phép đoán rẻ: chỉ những ảnh có khả năng là ảnh 360 mới được gửi metadata lên máy chủ để kiểm tra kỹ. Bài này đọc hai module đó trong `177.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), rồi viết lại thành một bộ đọc header JPEG nhỏ có kèm phần đọc EXIF tối thiểu.

> [!TIP]
> **Tóm tắt**
> - File JPEG là một chuỗi khối, mỗi khối bắt đầu bằng `0xFF` và một byte tên marker. Bộ đọc tìm `0xFF` theo sau bởi byte **khác** `0x00` (byte đệm) và khác `0xFF` (byte lấp).
> - SOI, EOI, RST0–7 không có độ dài; DRI dài cố định; các khối khác có 2 byte độ dài big-endian ngay sau marker, tính cả chính 2 byte đó.
> - SOF0–15 (trừ DHT, JPG, DAC) chứa chiều cao và chiều rộng. APP1 chứa EXIF nếu mở đầu bằng `Exif\0\0`, chứa XMP nếu mở đầu bằng namespace `http://ns.adobe.com/xap/1.0/\0`.
> - Gặp SOS (Start Of Scan) thì dừng: sau đó là dữ liệu nén, metadata đã nằm hết phía trước.
> - Ảnh đáng hỏi máy chủ khi: XMP có `GPano:`; hoặc cạnh dài ≥ 2048px, một chiều gấp ít nhất 2 lần chiều kia, và có XMP hoặc EXIF có đủ `Make` và `Model`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/jpeg-metadata" title="Demo jpeg-metadata" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/jpeg-metadata" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/jpegMetadata.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/jpegMetadata.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có bốn "ảnh" mẫu chỉ gồm phần header, dựng bằng code: một ảnh từ camera 360, một ảnh nhỏ nhưng XMP có `GPano`, một ảnh điện thoại tỉ lệ 4:3, và một ảnh ghép rất rộng nhưng không có thông tin máy. Mỗi mẫu cho thấy danh sách khối mà bộ đọc đi qua, vị trí và độ dài của từng khối, và kết luận có nên hỏi máy chủ hay không. Nút "File của bạn" đọc 256KB đầu của một file JPEG thật trên máy bạn; file không được gửi đi đâu.

## Facebook làm thế nào?

### Bảng marker

Module mở đầu bằng một bảng tra từ byte marker sang tên và độ dài. Phần lớn chỉ có tên; vài marker có độ dài ghi sẵn:

```js
// (rút gọn)
var g = [];
g[216] = { name: "SOI", length: 0 };   // 0xD8
g[192] = { name: "SOF0" };             // 0xC0
g[196] = { name: "DHT" };
g[221] = { name: "DRI", length: 2 };
g[218] = { name: "SOS" };
g[208] = { name: "RST0", length: 0 };  // ... tới RST7
g[225] = { name: "APP1" };             // 0xE1
g[217] = { name: "EOI", length: 0 };
```

`length: 0` nghĩa là marker đứng một mình, không có phần thân. Không có `length` nghĩa là đọc độ dài từ file.

### Vòng lặp đi qua các khối

Hàm khởi tạo nhận một `ArrayBuffer`, bọc trong `Uint8Array` và chạy vòng lặp:

```js
// (rút gọn)
var a = 0;
while (a < bytes.length) {
  a = findMarker(a);                 // vị trí 0xFF tiếp theo
  if (a === -1) return;
  var info = g[bytes[a + 1]];
  if (!info) return;                 // marker không có trong bảng: dừng
  var len = info.length;
  len === undefined && (len = bytes[a + 2] * 256 + bytes[a + 3]);
  handle(a, len, info);
  if (info.name === "SOS") return;
  a += 2 + len;
}
```

Hàm tìm marker bỏ qua hai trường hợp đặc biệt của JPEG: `0xFF 0x00` là byte đệm (stuffing) trong dữ liệu nén, `0xFF 0xFF` là byte lấp được phép đặt giữa các khối.

```js
// (rút gọn)
for (; a + 1 < bytes.length; ++a)
  if (bytes[a] === 255 && bytes[a + 1] !== 0 && bytes[a + 1] !== 255) return a;
return -1;
```

Độ dài trong header **đã gồm 2 byte độ dài**, nên bước nhảy là `2 + len`: 2 byte của marker cộng phần còn lại.

### Lấy kích thước từ SOF

Với các marker SOF, phần thân bắt đầu ở `a + 4` (sau `FF xx` và 2 byte độ dài). Byte đầu tiên là độ chính xác (thường là 8 bit), rồi 2 byte chiều cao, 2 byte chiều rộng:

```js
// (rút gọn)
readSize(a) {             // a = vị trí đầu phần thân
  var w = bytes[a + 3] * 256 + bytes[a + 4];
  var h = bytes[a + 1] * 256 + bytes[a + 2];
  w > 0 && h > 0 && (this.size = { x: w, y: h });
}
```

Điều kiện `> 0` không thừa: chuẩn JPEG cho phép chiều cao 0 trong SOF, với chiều cao thật đặt ở một khối DNL phía sau. Gặp trường hợp này thì module coi như không biết kích thước.

### APP1: EXIF hay XMP

Cùng một marker APP1 được dùng cho hai loại dữ liệu khác nhau, phân biệt bằng chuỗi mở đầu phần thân:

```js
// (rút gọn)
var EXIF = "Exif\0\0",
    XMP = "http://ns.adobe.com/xap/1.0/\0",
    XMP_EXT = "http://ns.adobe.com/xmp/extension/\0";

case "APP1":
  if (startsWith(a + 4, EXIF)) { this.app1 || (this.app1 = a); readExif(); }
  else if (startsWith(a + 4, XMP)) { this.app1 = a; readXmp(a + 4 + XMP.length, len - 2 - XMP.length); }
  else if (startsWith(a + 4, XMP_EXT)) { /* bỏ qua */ }
```

EXIF được giao cho `ImageExif`, một bản đóng gói của exif-js, nhận cả buffer. Các khoá và giá trị chuỗi được `trim()`, vì EXIF hay có khoảng trắng hoặc ký tự null ở cuối chuỗi tên hãng máy. XMP là văn bản XML, được giải mã UTF-8 bằng `StringEncoding.Decoder` ở chế độ `"truncate"`, và lỗi giải mã chỉ làm XMP rỗng chứ không làm hỏng cả quá trình.

Khối XMP mở rộng (dành cho XMP dài quá 64KB, giới hạn của một khối) được nhận ra nhưng bỏ qua.

### Đoán ảnh 360

`SphericalImageUtils.shouldCheckInServer` là một chuỗi điều kiện, rẻ nhất trước:

```js
// (rút gọn)
function shouldCheckInServer(m) {
  if ((!m.hasExif() && !m.hasXMP()) || !m.hasSize()) return false;
  var xmp = m.getXMPString();
  if (xmp !== "" && xmp.indexOf("GPano:") > -1) return true;
  var w = m.getSize().x, h = m.getSize().y;
  if (Math.max(w, h) < 2048 || (w / h < 2 && h / w < 2)) return false;
  var exif = m.hasExif() ? m.getExif() : {};
  return xmp === "" && (!exif.Make || !exif.Model) ? false : true;
}
```

`GPano` là namespace XMP mà Google định nghĩa cho ảnh toàn cảnh (Photo Sphere), các ứng dụng chụp 360 ghi `GPano:ProjectionType="equirectangular"` vào đó. Thấy chuỗi này là đủ. Không có thì dùng hình dạng: ảnh equirectangular của một quả cầu đầy đủ có tỉ lệ đúng 2:1, và camera 360 cho ra ảnh lớn. Điều kiện cuối loại các ảnh rộng nhưng không có dấu vết của máy chụp (ảnh ghép, ảnh chụp màn hình dài).

Qua được thì trang gửi `exif_string`, chiều rộng, chiều cao và nguyên văn XMP lên một endpoint riêng để máy chủ quyết định. Một chi tiết nhỏ: khi chuyển EXIF thành JSON, `FocalLength` (một số hữu tỉ có `numerator` và `denominator`) được viết thành chuỗi `"num/den"` để không mất độ chính xác.

## Bên trong: tại sao đọc marker là đủ

Một file JPEG theo chuẩn JFIF hay EXIF luôn đặt metadata **trước** dữ liệu ảnh. Thứ tự điển hình:

```text
FF D8                 SOI
FF E0 00 10 ...       APP0 (JFIF)
FF E1 xx xx Exif..    APP1 (EXIF, thường vài KB, có thể chứa ảnh thu nhỏ)
FF E1 xx xx http..    APP1 (XMP)
FF DB ...             DQT  (bảng lượng tử)
FF C0 00 11 08 HH HH WW WW ...   SOF0
FF C4 ...             DHT  (bảng Huffman)
FF DA ...             SOS, sau đó là dữ liệu nén tới FF D9
```

Mỗi khối tự khai độ dài, nên bộ đọc không cần hiểu nội dung của DQT hay DHT, chỉ cần nhảy qua. Toàn bộ chỗ phải đọc thường nằm trong vài chục KB đầu file, kể cả khi ảnh nặng hàng chục MB. Phần sau SOS là entropy-coded data, nơi `0xFF` có thể xuất hiện như một giá trị, và chuẩn chèn `0x00` sau nó để phân biệt với marker thật; đây là lý do hàm tìm marker loại `FF 00`.

Kích thước đọc từ SOF là kích thước **mã hoá**, chưa tính hướng xoay. Ảnh điện thoại chụp dọc thường được lưu ngang với thẻ EXIF `Orientation` = 6 hoặc 8. Với phép đoán 2:1 điều này không ảnh hưởng (phép so sánh đối xứng hai chiều), nhưng nếu bạn dùng kích thước để dựng khung hiển thị thì phải đổi chỗ rộng và cao.

## Viết lại

::: spoiler `src/lib/jpegMetadata.ts`: đọc marker, kích thước, EXIF tối thiểu, XMP, đoán ảnh 360, dựng JPEG giả

```ts
/**
 * Viết lại ý tưởng của `ImageMetadata` và `SphericalImageUtils` (facebook.com, tải ảnh 360):
 * - đọc thẳng các marker của file JPEG (0xFF + một byte), không giải nén ảnh;
 * - marker không có độ dài (SOI, EOI, RST0–7) nhảy 2 byte, DRI có độ dài cố định, còn lại đọc 2 byte độ dài;
 * - SOFn cho kích thước thật của ảnh, APP1 chứa EXIF ("Exif\0\0") hoặc XMP (namespace của Adobe);
 * - dừng ở SOS: phần sau là dữ liệu ảnh nén, không còn metadata;
 * - từ kích thước, XMP và vài khoá EXIF, đoán ảnh có thể là ảnh 360 để mới hỏi máy chủ.
 * Khác bản gốc: gặp marker lạ vẫn đọc tiếp nhờ độ dài (bản gốc dừng hẳn), không có thư viện EXIF:
 * chỉ đọc Make và Model trong IFD0, đủ cho phép đoán.
 */

export interface JpegSegment {
  marker: number;
  name: string;
  offset: number;
  /** Độ dài theo header, đã gồm 2 byte độ dài; 0 với marker đứng một mình. */
  length: number;
}

export interface JpegMetadata {
  segments: JpegSegment[];
  size: { width: number; height: number } | null;
  exif: Record<string, string> | null;
  xmp: string;
  /** Có APP1 kiểu XMP mở rộng (ảnh 360 lớn hay để phần GPano ở đây). */
  hasExtendedXmp: boolean;
  /** Dừng vì gặp SOS (đọc hết metadata) hay vì hết dữ liệu / hỏng. */
  stoppedAt: 'SOS' | 'EOI' | 'end' | 'corrupt';
}

const EXIF_PREFIX = 'Exif\0\0';
const XMP_PREFIX = 'http://ns.adobe.com/xap/1.0/\0';
const XMP_EXT_PREFIX = 'http://ns.adobe.com/xmp/extension/\0';

/** 0xC0–0xCF trừ DHT (C4), JPG (C8), DAC (CC): các marker Start Of Frame. */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export function markerName(m: number): string {
  if (m === 0xd8) return 'SOI';
  if (m === 0xd9) return 'EOI';
  if (m === 0xda) return 'SOS';
  if (m === 0xc4) return 'DHT';
  if (m === 0xdb) return 'DQT';
  if (m === 0xdd) return 'DRI';
  if (m === 0xfe) return 'COM';
  if (m >= 0xd0 && m <= 0xd7) return `RST${m - 0xd0}`;
  if (m >= 0xe0 && m <= 0xef) return `APP${m - 0xe0}`;
  if (SOF.has(m)) return `SOF${m - 0xc0}`;
  return `0x${m.toString(16).toUpperCase()}`;
}

function standalone(m: number): boolean {
  return m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7) || m === 0x01;
}

function startsWith(b: Uint8Array, at: number, ascii: string): boolean {
  if (at + ascii.length > b.length) return false;
  for (let i = 0; i < ascii.length; i++) if (b[at + i] !== ascii.charCodeAt(i)) return false;
  return true;
}

/** Tìm 0xFF theo sau bởi byte khác 0x00 (byte đệm) và khác 0xFF (byte lấp). */
function nextMarker(b: Uint8Array, from: number): number {
  for (let i = from; i + 1 < b.length; i++) {
    if (b[i] === 0xff && b[i + 1] !== 0x00 && b[i + 1] !== 0xff) return i;
  }
  return -1;
}

export function readJpegMetadata(input: ArrayBuffer | Uint8Array): JpegMetadata {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const out: JpegMetadata = { segments: [], size: null, exif: null, xmp: '', hasExtendedXmp: false, stoppedAt: 'end' };
  if (b[0] !== 0xff || b[1] !== 0xd8) {
    out.stoppedAt = 'corrupt';
    return out;
  }
  let at = 0;
  while (at < b.length) {
    const pos = nextMarker(b, at);
    if (pos === -1) break;
    const m = b[pos + 1]!;
    const name = markerName(m);
    if (standalone(m)) {
      out.segments.push({ marker: m, name, offset: pos, length: 0 });
      if (m === 0xd9) {
        out.stoppedAt = 'EOI';
        return out;
      }
      at = pos + 2;
      continue;
    }
    if (pos + 3 >= b.length) {
      out.stoppedAt = 'corrupt';
      return out;
    }
    const length = (b[pos + 2]! << 8) | b[pos + 3]!;
    if (length < 2 || pos + 2 + length > b.length) {
      out.stoppedAt = 'corrupt';
      return out;
    }
    out.segments.push({ marker: m, name, offset: pos, length });
    const body = pos + 4;
    const bodyLen = length - 2;
    if (m === 0xe1) readApp1(b, body, bodyLen, out);
    else if (SOF.has(m) && bodyLen >= 5) {
      // body[0] = độ chính xác (bit), [1..2] = cao, [3..4] = rộng, big-endian
      const height = (b[body + 1]! << 8) | b[body + 2]!;
      const width = (b[body + 3]! << 8) | b[body + 4]!;
      if (width > 0 && height > 0) out.size = { width, height };
    }
    if (m === 0xda) {
      out.stoppedAt = 'SOS';
      return out;
    }
    at = pos + 2 + length;
  }
  return out;
}

function readApp1(b: Uint8Array, body: number, len: number, out: JpegMetadata): void {
  if (startsWith(b, body, EXIF_PREFIX)) {
    out.exif ??= readExifStrings(b.subarray(body + EXIF_PREFIX.length, body + len));
  } else if (startsWith(b, body, XMP_PREFIX)) {
    const from = body + XMP_PREFIX.length;
    // fatal: false → byte hỏng thành U+FFFD thay vì ném lỗi
    out.xmp = new TextDecoder('utf-8', { fatal: false }).decode(b.subarray(from, body + len));
  } else if (startsWith(b, body, XMP_EXT_PREFIX)) {
    out.hasExtendedXmp = true;
  }
}

const EXIF_TAGS: Record<number, string> = { 0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software' };

/** Đọc các thẻ ASCII trong IFD0 của khối TIFF (đủ cho Make/Model). */
export function readExifStrings(tiff: Uint8Array): Record<string, string> {
  const res: Record<string, string> = {};
  if (tiff.length < 8) return res;
  const le = tiff[0] === 0x49 && tiff[1] === 0x49; // "II" little-endian, "MM" big-endian
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (o: number) => view.getUint16(o, le);
  const u32 = (o: number) => view.getUint32(o, le);
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return res;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > tiff.length) break;
    const tag = u16(e);
    const type = u16(e + 2);
    const n = u32(e + 4);
    const key = EXIF_TAGS[tag];
    if (!key || type !== 2) continue; // 2 = ASCII
    const start = n <= 4 ? e + 8 : u32(e + 8);
    if (start + n > tiff.length) continue;
    let s = '';
    for (let k = 0; k < n; k++) {
      const c = tiff[start + k]!;
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    res[key] = s.trim();
  }
  return res;
}

export const PANORAMA_MIN_SIDE = 2048;

export type SphereVerdict =
  | { check: true; reason: 'gpano-in-xmp' | 'shape-and-camera' }
  | { check: false; reason: 'no-metadata' | 'no-size' | 'too-small' | 'not-wide' | 'no-camera' };

/** Có đáng gửi metadata lên máy chủ để hỏi "đây có phải ảnh 360" không. */
export function mayBeSpherical(meta: Pick<JpegMetadata, 'size' | 'exif' | 'xmp'>): SphereVerdict {
  if (!meta.exif && !meta.xmp) return { check: false, reason: 'no-metadata' };
  if (!meta.size) return { check: false, reason: 'no-size' };
  if (meta.xmp.includes('GPano:')) return { check: true, reason: 'gpano-in-xmp' };
  const { width: w, height: h } = meta.size;
  if (Math.max(w, h) < PANORAMA_MIN_SIDE) return { check: false, reason: 'too-small' };
  if (w / h < 2 && h / w < 2) return { check: false, reason: 'not-wide' };
  const exif = meta.exif ?? {};
  if (meta.xmp === '' && (!exif.Make || !exif.Model)) return { check: false, reason: 'no-camera' };
  return { check: true, reason: 'shape-and-camera' };
}

// ---- Dựng một JPEG giả (chỉ phần header) để demo và test ----

export interface FakeJpegOptions {
  width: number;
  height: number;
  make?: string;
  model?: string;
  xmp?: string;
  /** Chèn một khối COM trước SOF, để thấy bộ đọc nhảy qua. */
  comment?: string;
  /** Chèn vài byte 0xFF lấp giữa hai marker (chuẩn cho phép). */
  fillBytes?: number;
}

function segment(marker: number, body: number[]): number[] {
  const len = body.length + 2;
  return [0xff, marker, len >> 8, len & 0xff, ...body];
}

function ascii(s: string): number[] {
  return Array.from(s, (c) => c.charCodeAt(0) & 0xff);
}

function tiffWithStrings(tags: [number, string][]): number[] {
  // big-endian "MM", IFD0 ở offset 8, giá trị chuỗi xếp sau bảng IFD
  const head = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8];
  const tableLen = 2 + tags.length * 12 + 4;
  let dataAt = 8 + tableLen;
  const table: number[] = [tags.length >> 8, tags.length & 0xff];
  const data: number[] = [];
  for (const [tag, value] of tags) {
    const bytes = [...ascii(value), 0];
    table.push(tag >> 8, tag & 0xff, 0, 2);
    const n = bytes.length;
    table.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    if (n <= 4) {
      const pad = [...bytes, 0, 0, 0, 0].slice(0, 4);
      table.push(...pad);
    } else {
      table.push((dataAt >>> 24) & 0xff, (dataAt >>> 16) & 0xff, (dataAt >>> 8) & 0xff, dataAt & 0xff);
      data.push(...bytes);
      dataAt += n;
    }
  }
  table.push(0, 0, 0, 0);
  return [...head, ...table, ...data];
}

export function buildFakeJpeg(o: FakeJpegOptions): Uint8Array {
  const parts: number[] = [0xff, 0xd8];
  parts.push(...segment(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]));
  const tags: [number, string][] = [];
  if (o.make) tags.push([0x010f, o.make]);
  if (o.model) tags.push([0x0110, o.model]);
  if (tags.length) parts.push(...segment(0xe1, [...ascii(EXIF_PREFIX), ...tiffWithStrings(tags)]));
  if (o.xmp) parts.push(...segment(0xe1, [...ascii(XMP_PREFIX), ...new TextEncoder().encode(o.xmp)]));
  if (o.comment) parts.push(...segment(0xfe, ascii(o.comment)));
  for (let i = 0; i < (o.fillBytes ?? 0); i++) parts.push(0xff);
  parts.push(...segment(0xdb, new Array(65).fill(1)));
  parts.push(...segment(0xc0, [8, o.height >> 8, o.height & 0xff, o.width >> 8, o.width & 0xff, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]));
  parts.push(...segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]));
  // vài byte "dữ liệu nén", có 0xFF 0x00 (byte đệm) để chắc bộ đọc đã dừng trước đó
  parts.push(0x12, 0xff, 0x00, 0x34, 0xff, 0xd9);
  return new Uint8Array(parts);
}
```

:::

## Đi qua code

- `nextMarker` giống bản gốc: tìm `0xFF` theo sau bởi byte khác `0x00` và khác `0xFF`.
- `standalone` thay cho các mục `length: 0` của bảng: SOI, EOI, RST0–7 và TEM (`0x01`). Mọi marker còn lại đọc độ dài từ file, kể cả DRI. Bản gốc ghi sẵn `length: 2` cho DRI nên chỉ nhảy 4 byte, rơi vào giữa khối (khối DRI thật là `FF DD 00 04` cộng 2 byte, dài 6); nó vẫn chạy đúng vì hàm tìm marker quét tiếp tới `0xFF` kế tiếp.
- Khác bản gốc ở chỗ quan trọng nhất: marker không có trong bảng vẫn được đọc tiếp nhờ độ dài. Bản gốc thiếu DAC (`0xCC`), các marker JPEG-LS (`0xF7`…), DNL (`0xDC`), DHP, EXP; gặp chúng là `if (!info) return` và mọi khối phía sau, kể cả SOF, bị bỏ lỡ. Tôi đoán trường hợp này hiếm với ảnh từ điện thoại và máy ảnh phổ thông, nhưng một file APP-marker lạ từ phần mềm chỉnh ảnh là đủ.
- Kiểm tra độ dài: `length < 2` hoặc khối vượt quá cuối buffer thì dừng với `corrupt`. Bản gốc không kiểm tra, nên một file cắt cụt chỉ làm vòng lặp đọc `undefined` và thoát; không nguy hiểm trong JS, nhưng `stoppedAt` cho bạn biết tại sao không có kích thước.
- `readExifStrings` thay cho cả thư viện EXIF: đọc header TIFF ("II" hay "MM" cho thứ tự byte), đi qua IFD0 và lấy các thẻ kiểu ASCII mình cần (`Make`, `Model`, `Software`). Giá trị dài từ 4 byte trở xuống nằm ngay trong mục, dài hơn thì mục chứa offset.
- `out.exif ??=` giữ khối EXIF đầu tiên, như `this.app1 || (...)` của bản gốc.
- `mayBeSpherical` giữ đúng thứ tự điều kiện của bản gốc nhưng trả về lý do, để demo và log biết vì sao một ảnh bị bỏ qua.
- `buildFakeJpeg` dựng một file chỉ có header (và vài byte dữ liệu nén giả có `FF 00`) để demo và test không phụ thuộc file ảnh thật.

## Tại sao không làm cách khác?

**Dùng `<img>` rồi đọc `naturalWidth`.** Cho kích thước, nhưng phải giải mã ảnh (tốn bộ nhớ bằng rộng × cao × 4 byte), và không cho EXIF hay XMP. Với ảnh 360 thường từ 6000×3000 trở lên, đó là hơn 70MB RAM chỉ để biết hai con số.

**`createImageBitmap`.** Nhanh hơn và chạy được trong worker, nhưng vẫn giải mã, vẫn không có metadata.

**Thư viện EXIF đầy đủ.** Đúng cho ứng dụng chỉnh ảnh. Cho một phép đoán cần hai chuỗi, vài chục dòng đọc IFD0 là đủ, và tránh được phần đọc ảnh thu nhỏ, MakerNote, GPS mà bạn không cần (và có lẽ không nên đọc).

**Gửi cả file lên máy chủ để kiểm tra.** Máy chủ sẽ phải nhận cả file trước khi biết cách hiển thị. Gửi vài trăm byte metadata trước cho phép giao diện chuẩn bị trình xem 360 trong lúc ảnh còn đang tải lên.

## Edge case và cạm bẫy

- **Ảnh không phải JPEG.** HEIC, PNG, WebP đều có metadata nhưng cấu trúc khác hẳn. Bản viết lại kiểm tra `FF D8` ở đầu và trả về `corrupt` nếu không thấy. Bản gốc không kiểm tra; nó tìm `0xFF` đầu tiên ở bất kỳ đâu.
- **Ảnh thu nhỏ trong EXIF.** Khối APP1 EXIF có thể chứa cả một JPEG thu nhỏ, với SOI, SOF, EOI riêng. Vì bộ đọc nhảy qua cả khối APP1 theo độ dài, SOF của ảnh thu nhỏ không bao giờ bị nhầm với SOF của ảnh chính. Một bộ đọc "tìm chuỗi `FF C0` đầu tiên" sẽ trả về kích thước của ảnh thu nhỏ.
- **Chỉ đọc một phần file.** Đọc 64KB hay 256KB đầu là đủ cho gần như mọi ảnh, nhưng EXIF có ảnh thu nhỏ lớn có thể đẩy SOF ra xa hơn. Bộ đọc trả `corrupt` khi khối vượt cuối buffer; khi đó đọc thêm rồi thử lại.
- **XMP mở rộng.** Ảnh 360 từ vài ứng dụng đặt dữ liệu GPano chi tiết trong khối XMP mở rộng, chỉ để lại tham chiếu trong khối XMP chính. Phép đoán bằng `GPano:` vẫn chạy nếu khối chính có tên namespace, nhưng nếu không có thì rơi về phép đoán theo hình dạng.
- **Ảnh 360 không đủ 2:1.** Ảnh toàn cảnh một phần (chỉ 180 độ, hoặc thiếu đỉnh và đáy) không có tỉ lệ 2:1. Không có `GPano` thì chúng bị bỏ qua; đó là đánh đổi cố ý để ít hỏi máy chủ.
- **Dữ liệu riêng tư.** EXIF có thể chứa toạ độ GPS và số serial máy. Bản gốc gửi toàn bộ EXIF đã đọc (dạng JSON) lên endpoint kiểm tra ảnh 360. Nếu bạn làm tương tự, chỉ gửi các khoá cần cho việc phân loại.

## Dùng trong dự án

```ts
import { mayBeSpherical, readJpegMetadata } from './jpegMetadata';

async function inspect(file: File) {
  if (file.type !== 'image/jpeg') return null;
  // header gần như luôn nằm trong 256KB đầu
  let meta = readJpegMetadata(await file.slice(0, 256 * 1024).arrayBuffer());
  if (meta.stoppedAt === 'corrupt' && file.size > 256 * 1024) {
    meta = readJpegMetadata(await file.slice(0, 2 * 1024 * 1024).arrayBuffer());
  }
  const verdict = mayBeSpherical(meta);
  return {
    width: meta.size?.width,
    height: meta.size?.height,
    camera: meta.exif ? `${meta.exif.Make ?? ''} ${meta.exif.Model ?? ''}`.trim() : null,
    maybe360: verdict.check,
    reason: verdict.reason,
  };
}

input.addEventListener('change', async () => {
  const f = input.files?.[0];
  if (!f) return;
  const info = await inspect(f);
  if (info?.maybe360) preparePanoramaViewer(info);
  startUpload(f);
});
```

Đọc phần đầu file bằng `Blob.slice` thay vì `FileReader.readAsArrayBuffer(file)` như bản gốc: với ảnh 30MB, đọc cả file vào bộ nhớ chỉ để xem vài KB đầu là phí.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { buildFakeJpeg, mayBeSpherical, readJpegMetadata } from './jpegMetadata';

describe('readJpegMetadata', () => {
  it('đọc kích thước, EXIF và dừng ở SOS', () => {
    const m = readJpegMetadata(buildFakeJpeg({ width: 6000, height: 3000, make: 'RICOH', model: 'THETA S', comment: 'x', fillBytes: 2 }));
    expect(m.size).toEqual({ width: 6000, height: 3000 });
    expect(m.exif).toEqual({ Make: 'RICOH', Model: 'THETA S' });
    expect(m.stoppedAt).toBe('SOS');
    expect(m.segments.map((s) => s.name)).toEqual(['SOI', 'APP0', 'APP1', 'COM', 'DQT', 'SOF0', 'SOS']);
  });

  it('báo corrupt khi không phải JPEG hoặc bị cắt cụt', () => {
    expect(readJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47])).stoppedAt).toBe('corrupt');
    const cut = buildFakeJpeg({ width: 10, height: 10, make: 'A', model: 'B' }).slice(0, 30);
    expect(readJpegMetadata(cut).stoppedAt).toBe('corrupt');
  });

  it('đọc XMP', () => {
    const m = readJpegMetadata(buildFakeJpeg({ width: 100, height: 50, xmp: '<x GPano:ProjectionType="equirectangular"/>' }));
    expect(m.xmp).toContain('GPano:');
  });
});

describe('mayBeSpherical', () => {
  const v = (o: Parameters<typeof buildFakeJpeg>[0]) => mayBeSpherical(readJpegMetadata(buildFakeJpeg(o))).reason;

  it('GPano thắng mọi điều kiện khác', () => {
    expect(v({ width: 1200, height: 600, xmp: '<x GPano:a="1"/>' })).toBe('gpano-in-xmp');
  });

  it('loại ảnh nhỏ, ảnh không đủ rộng và ảnh không rõ máy', () => {
    expect(v({ width: 1800, height: 900, make: 'A', model: 'B' })).toBe('too-small');
    expect(v({ width: 4000, height: 3000, make: 'A', model: 'B' })).toBe('not-wide');
    expect(v({ width: 6000, height: 3000, make: 'A' })).toBe('no-camera');
    expect(v({ width: 6000, height: 3000 })).toBe('no-metadata');
  });

  it('nhận ảnh dọc gấp đôi chiều ngang', () => {
    expect(v({ width: 3000, height: 6000, make: 'A', model: 'B' })).toBe('shape-and-camera');
  });
});
```

:::

## So với thư viện và chuẩn web

- **exifr, exif-js, piexifjs**: đọc EXIF đầy đủ (GPS, MakerNote, ảnh thu nhỏ). exifr có chế độ chỉ đọc phần đầu file và hỗ trợ cả HEIC, TIFF. Dùng chúng khi cần nhiều hơn hai chuỗi.
- **`ImageDecoder` (WebCodecs)**: giải mã ảnh trong trình duyệt, cho số khung và kích thước, nhưng không cho metadata dạng EXIF/XMP.
- **CSS `image-orientation: from-image`**: trình duyệt hiện đại đã tự xoay ảnh theo thẻ EXIF khi hiển thị, nên bạn không cần tự đọc `Orientation` chỉ để vẽ ảnh đúng chiều.
- **Đặc tả GPano của Google** (Photo Sphere XMP metadata) định nghĩa các trường như `ProjectionType`, `FullPanoWidthPixels`, `CroppedAreaTopPixels`; trình xem 360 dùng chúng để dựng hình cầu.
- Trong series: [#61 Đọc metadata MP4 ngay trên client](/blogs/facebook-mp4-metadata-client), [#92 Đọc cue WebM bằng EBML](/blogs/facebook-webm-ebml-cues), [#33 Resize JPEG bằng pool worker](/blogs/facebook-jpeg-resize-worker-pool), [#153 Video 360 có đường dẫn hướng nhìn](/blogs/facebook-360-video-guide-path), [#169 Hàng đợi tải ảnh lên](/blogs/facebook-photo-upload-queue).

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

- **#182 Đọc marker JPEG và đoán ảnh 360** (bài này)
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




