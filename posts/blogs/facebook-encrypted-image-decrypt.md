---
title: 'Học từ Facebook #197: Ảnh mã hoá trên CDN, khoá đi trong URL nhưng không bao giờ tới CDN, giải mã AES-GCM ngay trong trình duyệt'
description: 'Một số ảnh trên facebook.com có URL kèm tham số ek. Thay vì gắn thẳng vào <img>, EncryptedImg cắt ek ra, tải phần còn lại dưới dạng ArrayBuffer, bỏ 2 byte đầu, lấy 12 byte làm IV và giải mã AES-GCM bằng Web Crypto, rồi gắn kết quả thành data URL. CDN chỉ giữ bản mã. Bài này đọc EncryptedImg, EncryptedImgUtils và các component dùng chúng, chỉ ra vài chỗ dễ vấp, và viết lại.'
date: '2026-12-14T09:30'
series: facebook
seriesOrder: 197
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-encrypted-image-decrypt.png
tags: ['facebook', 'web-crypto', 'images', 'security', 'javascript']
---

Ảnh trên CDN thường là công khai với ai có URL. URL lọt ra (qua log, qua tab Network, qua một bộ nhớ đệm ở giữa) là ảnh lọt ra. Với hầu hết ảnh, điều đó chấp nhận được. Với một số ảnh thì không.

`EncryptedImg` và `EncryptedImgUtils` (file `109.js` và `15.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) cho thấy một cách khác: file trên CDN đã được mã hoá, khoá đi kèm trong URL mà trang nhận được, và trình duyệt tự giải mã. Code không nói loại ảnh nào được mã hoá; tôi chỉ mô tả cơ chế. Bài anh em trong series WhatsApp, [ảnh JPEG tải dần và HMAC](/blogs/whatsapp-progressive-jpeg-hmac), dùng AES-CBC kèm HMAC; ở đây là AES-GCM, gói cả hai việc vào một.

> [!TIP]
> **Tóm tắt**
> - URL được coi là mã hoá khi không phải `data:` và query có `ek=`. Khoá là chuỗi hex.
> - Trước khi tải, `ek` bị **xoá khỏi URL**, nên yêu cầu gửi tới CDN không chứa khoá.
> - Tải bằng XHR, `responseType = "arraybuffer"`. Bố cục: 2 byte đầu bỏ qua, 12 byte tiếp theo là IV, phần còn lại là bản mã kèm thẻ xác thực 128 bit.
> - `crypto.subtle.importKey("raw", key, AES-GCM)` rồi `decrypt`. Kết quả thành data URL; kiểu MIME lấy từ header `Content-Type`, mặc định `image/jpeg`.
> - Lỗi giải mã bị nuốt (`catch(function(){})`): ảnh cứ trống. `ImageCore.react` chỉ tải module giải mã khi gặp ảnh mã hoá.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/encrypted-image" title="Demo encrypted-image" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/encrypted-image" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/encryptedImage.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/encryptedImage.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo vẽ một ảnh bằng canvas, mã hoá với một khoá ngẫu nhiên và cất bản mã vào một "CDN" trong bộ nhớ. Bấm "Tải và giải mã": dòng log cho thấy yêu cầu GET không có `ek`, và ảnh hiện ra. "Dùng sai khoá" và "Sửa 1 byte trên đường truyền" đều thất bại, vì AES-GCM kiểm tra thẻ xác thực trước khi trả về bất cứ byte nào. Hàng giữa cho thấy bố cục khối byte.

## Facebook làm thế nào?

### Nhận diện và tách khoá

```js
// EncryptedImgUtils (rút gọn)
var KEY = "ek", DATA = /^data\:/, HAS_KEY = /\?(ek\=|.*&ek\=)/;

function extractKey(uri) {           // uri là đối tượng URI của Facebook
  var q = uri.getQueryData(), key = q[KEY];
  delete q[KEY];
  uri.setQueryData(q);              // sửa chính đối tượng URI
  return key;
}
function isEncrypted(url) { return !DATA.test(url) && HAS_KEY.test(url); }
```

`extractKey` trả khoá và **sửa** URI tại chỗ. Từ lúc đó, mọi thứ dùng URI này đều không thấy khoá.

### Tải và giải mã

```js
// EncryptedImg (rút gọn, đổi tên biến)
load(url, callback, asDataUrl = true) {
  var uri = new URI(url);
  var key = extractKey(uri);
  var onResponse = decryptAndDeliver.bind(null, key, callback, asDataUrl);
  onResponse.includeHeaders = true;
  new XHRRequest(uri.toString())
    .setTransportBuilder(getCrossOriginTransport)
    .setMethod("GET")
    .setResponseType("arraybuffer")
    .setResponseHandler(onResponse)
    .send();
}

function decryptAndDeliver(keyHex, callback, asDataUrl, buffer, headers) {
  if (!keyHex) { callback(toDataUrl(buffer, contentType(headers))); return; }
  var key = hexToBytes(keyHex);
  var bytes = new Uint8Array(buffer);
  var iv = bytes.subarray(2, 14), ciphertext = bytes.subarray(14);
  var alg = { name: "AES-GCM", iv: iv, tagLength: 128 };
  crypto.subtle.importKey("raw", key, alg, false, ["encrypt", "decrypt"])
    .then(k => crypto.subtle.decrypt(alg, k, ciphertext))
    .then(plain => asDataUrl ? callback(toDataUrl(plain, contentType(headers))) : callback(plain))
    .catch(function () {});
}
```

### Ba hàm phụ

```js
// EncryptedImg (rút gọn)
function hexToBytes(s) {
  var out = new Uint8Array(Math.floor(s.length / 2)), i = 0;
  s.replace(/(..)/g, pair => { out[i++] = parseInt(pair, 16); });
  return out;
}
function contentType(rawHeaders) {
  var m = rawHeaders.toLowerCase().match(/content-type:\s?([\w\/]*)\s/);
  return m && m.length > 1 ? m[1] : "image/jpeg";
}
function toDataUrl(buffer, type) {
  var bytes = new Uint8Array(buffer), s = "";
  for (var i = 0; i < bytes.byteLength; ++i) s += String.fromCharCode(bytes[i]);
  return "data:" + type + ";base64," + btoa(s);
}
```

`insertIntoDOM(url, img)` và `insertIntoStyleBackgroundImage(url, el)` là hai cách gắn kết quả: `src` hoặc `background-image: url('...')`. Có thêm `dataUrlPrefix`, cắt một data URL còn 32 ký tự đầu, tôi đoán để in vào log mà không làm log phình.

### Ai dùng

- `ImageCore.react` không phụ thuộc trực tiếp vào `EncryptedImg`. Nó dùng `ifRequired("EncryptedImg", ...)`: module đã tải thì dùng ngay, chưa thì `Bootloader.loadModules(["EncryptedImg"])`. Code giải mã chỉ tới trình duyệt khi trang thật sự có ảnh mã hoá. Component này cũng ghi `FBLogger("image").mustfix(...)` nếu ai đó đưa ảnh không mã hoá vào nhánh ảnh mã hoá.
- `CssBackgroundImage.react` gọi `EncryptedImg.load` trong `componentDidMount`/`componentDidUpdate`, bọc callback bằng `createCancelableFunction` để huỷ khi component bị gỡ.
- `getDOMImageSize` (đo kích thước ảnh bằng một `<img>` ẩn) cũng rẽ nhánh `isEncrypted ? insertIntoDOM : img.src = url`.

## Bên trong: khoá ở đâu, ai thấy gì

Có ba bên: trang HTML (hoặc phản hồi GraphQL) chứa URL đầy đủ, CDN chứa file, và trình duyệt.

- **CDN và mọi bộ nhớ đệm trên đường** chỉ thấy URL không có `ek` và một khối byte trông như nhiễu. Ai lấy được file từ CDN (log, cache, rò rỉ ổ đĩa) không xem được ảnh.
- **Trang** có khoá. Ai đọc được trang đã có quyền xem ảnh.
- **Trình duyệt** gửi yêu cầu không kèm khoá, nên khoá không vào log truy cập của CDN, không vào `Referer` của yêu cầu ảnh.

AES-GCM là mã hoá có xác thực: thẻ 128 bit ở cuối bản mã được kiểm tra trước khi giải mã xong. Sai khoá hay sửa một bit đều làm `decrypt` từ chối toàn bộ, không có chuyện trả về ảnh hỏng một nửa. Web Crypto nhận bản mã và thẻ dính liền, đúng như bố cục "phần còn lại" ở trên.

Hai byte đầu bị bỏ qua mà không kiểm tra. Code không nói chúng là gì; tôi đoán đó là phiên bản định dạng hoặc cờ, để máy chủ có thể đổi thuật toán sau mà không đổi URL.

IV 12 byte nằm ngay trong file, cạnh bản mã. Điều này an toàn với GCM miễn là mỗi IV chỉ dùng **một lần** với một khoá. Code client không kiểm soát được điều đó; đó là việc của phía mã hoá.

## Viết lại

::: spoiler `src/lib/encryptedImage.ts`: tách khoá, chia khối byte, giải mã, tải và tạo Blob URL

```ts /**
 * Viết lại ý tưởng của `EncryptedImg` + `EncryptedImgUtils` (facebook.com): ảnh trên CDN là khối byte
 * đã mã hoá AES-GCM, khoá đi kèm trong URL dưới tham số `ek` (hex). Trình duyệt:
 * - tách `ek` ra khỏi URL TRƯỚC khi tải, nên request tới CDN không mang khoá;
 * - tải dạng ArrayBuffer, bỏ 2 byte đầu, lấy 12 byte tiếp theo làm IV, phần còn lại là bản mã kèm thẻ
 *   xác thực 128 bit;
 * - giải mã bằng WebCrypto rồi gắn vào <img> hoặc background-image; kiểu ảnh lấy từ header Content-Type.
 * Khác bản gốc: báo lỗi thay vì nuốt (bản gốc `catch(function(){})`, ảnh cứ trống), dùng Blob URL thay vì
 * data URL dựng bằng nối từng ký tự, và có thể đọc khoá từ phần `#` (không bao giờ được gửi đi).
 */

export const KEY_PARAM = 'ek';
export const HEADER_BYTES = 2;
export const IV_BYTES = 12;
export const TAG_BITS = 128;

export function isEncrypted(url: string): boolean {
  if (/^data:/.test(url)) return false;
  return /\?(ek=|.*&ek=)/.test(url) || /#(.*&)?ek=/.test(url);
}

/** Tách khoá khỏi URL. Khoá ở query (như bản gốc) hoặc ở phần `#`. */
export function extractKey(url: string, base = 'https://example.invalid'): { url: string; keyHex: string | null; from: 'query' | 'hash' | null } {
  const u = new URL(url, base);
  let keyHex = u.searchParams.get(KEY_PARAM);
  let from: 'query' | 'hash' | null = keyHex ? 'query' : null;
  u.searchParams.delete(KEY_PARAM);
  if (!keyHex && u.hash) {
    const h = new URLSearchParams(u.hash.slice(1));
    keyHex = h.get(KEY_PARAM);
    if (keyHex) {
      from = 'hash';
      h.delete(KEY_PARAM);
      u.hash = h.toString();
    }
  }
  const out = url.startsWith('http') ? u.toString() : u.toString().replace(base, '');
  return { url: out, keyHex, from };
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error('Khoá không phải chuỗi hex hợp lệ');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Payload {
  header: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
}

/** Bố cục khối byte: [2 byte đầu][12 byte IV][bản mã + 16 byte thẻ]. */
export function splitPayload(buf: ArrayBuffer): Payload {
  const all = new Uint8Array(buf);
  if (all.length < HEADER_BYTES + IV_BYTES + TAG_BITS / 8) throw new Error('Khối byte quá ngắn để là ảnh đã mã hoá');
  return {
    header: all.slice(0, HEADER_BYTES),
    iv: all.slice(HEADER_BYTES, HEADER_BYTES + IV_BYTES),
    ciphertext: all.slice(HEADER_BYTES + IV_BYTES),
  };
}

/** Lấy kiểu ảnh từ header thô; bản gốc mặc định image/jpeg. */
export function contentTypeOf(headers: string | Headers | null | undefined): string {
  if (!headers) return 'image/jpeg';
  if (typeof headers !== 'string') return headers.get('content-type')?.split(';')[0].trim() || 'image/jpeg';
  const m = headers.toLowerCase().match(/content-type:\s?([\w/+.-]*)/);
  return m && m[1] ? m[1] : 'image/jpeg';
}

export async function decryptPayload(keyHex: string, buf: ArrayBuffer, subtle: SubtleCrypto = crypto.subtle): Promise<ArrayBuffer> {
  const { iv, ciphertext } = splitPayload(buf);
  const alg = { name: 'AES-GCM', iv, tagLength: TAG_BITS } as const;
  const key = await subtle.importKey('raw', hexToBytes(keyHex), alg, false, ['decrypt']);
  return subtle.decrypt(alg, key, ciphertext);
}

/** Phía "server" của demo và test: mã hoá ảnh theo cùng bố cục. */
export async function encryptForCdn(
  plain: Uint8Array<ArrayBuffer>,
  keyHex: string,
  options: { header?: Uint8Array<ArrayBuffer>; iv?: Uint8Array<ArrayBuffer>; subtle?: SubtleCrypto } = {},
): Promise<ArrayBuffer> {
  const subtle = options.subtle ?? crypto.subtle;
  const iv = options.iv ?? crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const header = options.header ?? new Uint8Array([1, 0]);
  const alg = { name: 'AES-GCM', iv, tagLength: TAG_BITS } as const;
  const key = await subtle.importKey('raw', hexToBytes(keyHex), alg, false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt(alg, key, plain));
  const out = new Uint8Array(header.length + iv.length + ct.length);
  out.set(header, 0);
  out.set(iv, header.length);
  out.set(ct, header.length + iv.length);
  return out.buffer;
}

export function randomKeyHex(bits: 128 | 256 = 128): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(bits / 8)));
}

/** Data URL kiểu bản gốc nhưng ghép theo khối, không nối từng ký tự. */
export function toDataUrl(buf: ArrayBuffer, type: string): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

export type LoadResult =
  | { ok: true; src: string; type: string; encrypted: boolean; requestedUrl: string; bytes: number }
  | { ok: false; error: string; requestedUrl: string };

/**
 * Tải và giải mã. `fetchImpl` nhận URL ĐÃ bỏ khoá. Mặc định trả Blob URL; nhớ `URL.revokeObjectURL`
 * khi ảnh không còn dùng.
 */
export async function loadEncryptedImage(
  url: string,
  options: { fetchImpl?: (u: string) => Promise<Response>; subtle?: SubtleCrypto; as?: 'blob' | 'data' } = {},
): Promise<LoadResult> {
  const { url: clean, keyHex } = extractKey(url);
  const fetchImpl = options.fetchImpl ?? ((u: string) => fetch(u));
  try {
    const res = await fetchImpl(clean);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, requestedUrl: clean };
    const buf = await res.arrayBuffer();
    const type = contentTypeOf(res.headers);
    const plain = keyHex ? await decryptPayload(keyHex, buf, options.subtle) : buf;
    const src = options.as === 'data' ? toDataUrl(plain, type) : URL.createObjectURL(new Blob([plain], { type }));
    return { ok: true, src, type, encrypted: !!keyHex, requestedUrl: clean, bytes: plain.byteLength };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // AES-GCM sai khoá hoặc dữ liệu bị sửa: WebCrypto ném OperationError
    return { ok: false, error: msg || 'Giải mã thất bại', requestedUrl: clean };
  }
}
```

:::

## Đi qua code

- **`isEncrypted`** giữ hai điều kiện của bản gốc và thêm trường hợp khoá nằm sau `#`.
- **`extractKey`** dùng `URL`/`URLSearchParams` chuẩn, trả `{ url, keyHex, from }` thay vì sửa đối tượng tại chỗ. Khoá ở phần `#` là tuỳ chọn tôi thêm: trình duyệt không bao giờ gửi phần `#` đi, kể cả khi ai đó quên gọi `extractKey`. Bản gốc giữ khoá trong query, nên an toàn phụ thuộc vào việc mọi đường tải đều đi qua `extractKey`.
- **`hexToBytes`** từ chối chuỗi lẻ độ dài hoặc có ký tự không phải hex. Bản gốc bỏ qua ký tự lẻ cuối và biến cặp không hợp lệ thành `NaN`, tức byte 0, rồi giải mã thất bại trong im lặng.
- **`splitPayload`** đặt tên cho ba phần và kiểm tra độ dài tối thiểu (2 + 12 + 16 byte).
- **`contentTypeOf`** nhận cả chuỗi header thô lẫn `Headers`. Biểu thức của tôi cho phép `+`, `.`, `-`: biểu thức gốc `[\w\/]*` cắt `image/svg+xml` thành `image/svg`, và còn đòi một khoảng trắng phía sau.
- **`decryptPayload`** nhập khoá chỉ với quyền `decrypt`. Bản gốc xin cả `encrypt` dù không dùng.
- **`loadEncryptedImage`** trả `LoadResult` có `ok` và `error` thay vì nuốt lỗi; mặc định tạo **Blob URL**. Bản gốc tạo data URL bằng cách nối từng ký tự, chậm và tốn bộ nhớ với ảnh lớn (chuỗi base64 dài hơn ảnh 33%, và nằm trong DOM). `toDataUrl` vẫn có cho trường hợp cần chuỗi, ghép theo khối 32 KB.
- **`encryptForCdn`** là phía máy chủ, cho demo và test: tạo IV ngẫu nhiên, ghép `[2 byte][IV][bản mã + thẻ]`.

## Tại sao không làm cách khác?

**URL ký tên có hạn dùng (signed URL).** Cách phổ biến để "ảnh riêng tư": CDN kiểm tra chữ ký và thời hạn. URL lọt ra trong thời hạn vẫn xem được, và CDN vẫn giữ ảnh rõ. Mã hoá ngăn cả hai, đổi lại phải tải toàn bộ file trước khi hiện (không có ảnh tải dần) và tốn CPU giải mã.

**Cookie hoặc header xác thực cho CDN.** Cần CDN biết người dùng là ai, tức là thêm một bước kiểm tra mỗi yêu cầu, và ảnh vẫn nằm rõ trên ổ đĩa của CDN.

**Mã hoá toàn bộ đầu cuối như WhatsApp.** Khoá không bao giờ đi qua máy chủ. Ở đây khoá nằm trong URL do máy chủ của Facebook gửi xuống, nên máy chủ vẫn có khoá; mục tiêu hẹp hơn: CDN và đường truyền phía sau không thấy ảnh.

**AES-CBC + HMAC.** Cần hai khoá, hai bước, và phải làm đúng thứ tự "kiểm tra HMAC rồi mới giải mã". GCM gói cả hai và Web Crypto hỗ trợ sẵn.

## Edge case và cạm bẫy

- **Lỗi bị nuốt.** Sai khoá, mạng lỗi, trình duyệt không có `crypto.subtle` (trang không phải HTTPS): ảnh trống mãi, không log. Luôn báo lỗi và có ảnh thay thế.
- **`crypto.subtle` chỉ có trong secure context.** HTTP thường thì `crypto.subtle` là `undefined`.
- **Khoá trong query.** Mọi đường tải phải qua `extractKey`. Một chỗ quên (ví dụ prefetch bằng `<link rel=preload>` với URL gốc) là gửi khoá cho CDN. Phần `#` an toàn hơn.
- **Blob URL phải thu hồi.** `URL.revokeObjectURL` khi ảnh không dùng nữa, nếu không bộ nhớ giữ mãi tới khi đóng trang. Demo thu hồi trước mỗi lần tải mới.
- **CORS.** XHR tới CDN khác miền cần `Access-Control-Allow-Origin`; `<img src>` thì không. Bản gốc dùng `getCrossOriginTransport`.
- **Ảnh lớn.** Không tải dần, không giải mã theo luồng được với `subtle.decrypt` một lần. Ảnh vài MB sẽ hiện chậm hơn ảnh thường.
- **Kiểu MIME.** Nếu CDN trả `application/octet-stream` cho bản mã (hợp lý, vì nó là nhiễu), ảnh sẽ được đánh dấu sai kiểu. Trình duyệt thường vẫn đoán đúng ảnh, nhưng đừng dựa vào đó cho SVG.

## Dùng trong dự án

Hợp với ứng dụng muốn lưu file người dùng trên một bucket hay CDN mà không tin hoàn toàn: ảnh hồ sơ y tế, hoá đơn, tài liệu nội bộ. Máy chủ mã hoá khi tải lên, lưu khoá trong cơ sở dữ liệu, và chỉ đưa khoá cho người có quyền.

```tsx
import { useEffect, useState } from 'react';
import { loadEncryptedImage } from './encryptedImage';

export function PrivateImage({ url, alt }: { url: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    loadEncryptedImage(url).then((r) => {
      if (!alive) return r.ok && URL.revokeObjectURL(r.src);
      if (r.ok) setSrc((objectUrl = r.src));
      else setError(true);
    });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  if (error) return <span role='img' aria-label={alt}>Không mở được ảnh</span>;
  return src ? <img src={src} alt={alt} /> : <span aria-busy='true'>Đang giải mã…</span>;
}
```

Phía máy chủ (Node), dùng chính `encryptForCdn` vì Node có `globalThis.crypto.subtle`. Đặt URL dạng `https://cdn.example/f/abc.jpg#ek=<hex>` nếu được, vì trình duyệt không bao giờ gửi phần sau `#` trong yêu cầu HTTP, kể cả khi code quên gỡ khoá.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { contentTypeOf, decryptPayload, encryptForCdn, extractKey, isEncrypted, loadEncryptedImage, randomKeyHex } from './encryptedImage';

const enc = new TextEncoder();

describe('encryptedImage', () => {
  it('nhận diện URL có khoá', () => {
    expect(isEncrypted('/a.jpg?ek=00')).toBe(true);
    expect(isEncrypted('/a.jpg?x=1&ek=00')).toBe(true);
    expect(isEncrypted('/a.jpg#ek=00')).toBe(true);
    expect(isEncrypted('data:image/png;ek=00')).toBe(false);
    expect(isEncrypted('/a.jpg?seek=1')).toBe(false);
  });

  it('tách khoá khỏi query và hash', () => {
    expect(extractKey('https://cdn.example/p.jpg?oh=1&ek=ab12&oe=2')).toEqual({ url: 'https://cdn.example/p.jpg?oh=1&oe=2', keyHex: 'ab12', from: 'query' });
    expect(extractKey('/p.jpg#ek=ab12')).toEqual({ url: '/p.jpg', keyHex: 'ab12', from: 'hash' });
  });

  it('giải mã đúng, sai khoá hay sửa một byte thì từ chối', async () => {
    const key = randomKeyHex();
    const buf = await encryptForCdn(enc.encode('ảnh'), key);
    expect(new TextDecoder().decode(await decryptPayload(key, buf))).toBe('ảnh');
    await expect(decryptPayload(randomKeyHex(), buf)).rejects.toThrow();
    const bad = new Uint8Array(buf.slice(0));
    bad[bad.length - 1] ^= 1;
    await expect(decryptPayload(key, bad.buffer)).rejects.toThrow();
  });

  it('yêu cầu tải không mang khoá', async () => {
    const key = randomKeyHex();
    const buf = await encryptForCdn(enc.encode('PNG'), key);
    const seen: string[] = [];
    const r = await loadEncryptedImage(`/p.png?ek=${key}`, {
      as: 'data',
      fetchImpl: async (u) => (seen.push(u), new Response(buf, { headers: { 'content-type': 'image/png' } })),
    });
    expect(seen).toEqual(['/p.png']);
    expect(r).toMatchObject({ ok: true, type: 'image/png', src: 'data:image/png;base64,UE5H' });
  });

  it('kiểu MIME có dấu +', () => {
    expect(contentTypeOf('Content-Type: image/svg+xml\r\n')).toBe('image/svg+xml');
    expect(contentTypeOf(null)).toBe('image/jpeg');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Web Crypto (`SubtleCrypto`).** `importKey`, `encrypt`, `decrypt` với AES-GCM là chuẩn ở mọi trình duyệt hiện đại, chỉ trong secure context.
- **Signed URL của S3, CloudFront, GCS.** Kiểm soát ai tải được, không che nội dung khỏi nhà cung cấp lưu trữ.
- **Encrypted Content-Encoding (RFC 8188, `aes128gcm`).** Chuẩn mã hoá nội dung HTTP theo bản ghi, dùng trong Web Push. Định dạng có header và chia khối nên giải mã theo luồng được.
- **age, libsodium `secretstream`.** Các định dạng mã hoá file chia khối, hợp với file lớn hơn ảnh.
- Trong series: [#80 DPR vào cookie và che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction), [#82 cắt ảnh và xoay bằng ma trận](/blogs/facebook-image-crop-rotation-geometry); series WhatsApp: [ảnh JPEG tải dần và HMAC](/blogs/whatsapp-progressive-jpeg-hmac).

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
- **#197 Giải mã ảnh mã hoá trong trình duyệt** (bài này)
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




