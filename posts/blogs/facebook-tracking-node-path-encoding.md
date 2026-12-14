---
title: 'Học từ Facebook #194: Mã đường dẫn theo dõi, ghi "bấm vào ảnh thứ 3 của bài con thứ 42" bằng 9 ký tự'
description: 'Mỗi cú bấm trong bảng tin cũ của facebook.com mang theo một chuỗi tn ngắn kiểu "E2]-y#41;". Đó là đường đi từ chỗ bấm lên tới bài viết, mỗi tầng một mã 1 đến 4 ký tự, không cần dấu phân cách. TrackingNodes và encodeTrackingNode chọn bốn dải ký tự ASCII không chồng nhau để chuỗi tự tách được. Bài này đọc bảng mã, cách giải, cách gắn vào data-ft, và viết lại.'
date: '2026-12-14T09:00'
series: facebook
seriesOrder: 194
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-tracking-node-path-encoding.png
tags: ['facebook', 'logging', 'encoding', 'analytics', 'javascript']
---

Một trang bảng tin có hàng chục chỗ bấm được trên mỗi bài: tên người đăng, ảnh đại diện, từng ảnh, nút Thích, từng bình luận. Đội phân tích muốn biết người dùng bấm vào **cái gì**, ở **đâu** trong bài. Cách dễ nhất là ghi một đối tượng JSON cho mỗi cú bấm. Nhân với vài tỉ cú bấm mỗi ngày, từng byte đều tính tiền.

Bài [#174 gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context) đã thấy khoá `tn` được nối từ chỗ bấm lên gốc mà không có dấu phân cách, và tôi đã đoán đó là đường đi qua các "tracking node". Ba module `TrackingNodeConstants`, `encodeTrackingNode`, `TrackingNodes` (file `25.js` và `all.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) xác nhận điều đó và cho thấy cách mã hoá. Tên tham số URL đi kèm là `__tn__`, chính là tham số mà bài [#53 cache theo đường dẫn](/blogs/facebook-route-cache-prefetch) phải bỏ ra khỏi khoá cache.

> [!TIP]
> **Tóm tắt**
> - Có khoảng 340 loại nút (`HEADLINE: 1`, `PHOTO: 12`, `UFI: 36`, `ATTACHED_STORY: 340`...). Loại 1..69 viết bằng **một** ký tự ASCII trong dải 58..126 (`:` tới `~`). Loại lớn hơn thêm một ký tự **tiền tố** trong dải 42..47 (`*` tới `/`). Tối đa 69 × 7 = 483 loại.
> - Sau mã có thể có **thứ tự** (ảnh thứ mấy, bình luận thứ mấy): 1..10 là một chữ số `0`..`9`, 11..100 là `#` cộng hai chữ số. Lớn hơn 100 thì kẹp ở 100.
> - Bốn lớp ký tự (tiền tố, mã, chữ số, `#`) không chồng lên nhau, nên nhiều mã nối liền nhau vẫn tách ngược được mà không cần dấu phẩy.
> - Giải mã một chuỗi hỏng ở bất kỳ đâu thì bỏ cả chuỗi (trả mảng rỗng). Gắn mã vào `data-ft` thì bỏ qua khi mã không đổi và nuốt lỗi JSON.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/tracking-nodes" title="Demo tracking-nodes" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/tracking-nodes" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/trackingNodes.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/trackingNodes.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm vào một phần của bài đăng giả. Mỗi phần tử mang `data-tn` của riêng nó; demo đi từ chỗ bấm ra ngoài và nối các mã lại, giống thứ tự "gần tới xa" mà bài #174 đã thấy. Bấm "Ảnh 3": chuỗi là `E2` (ảnh, thứ 3) + `>` (đính kèm) + `-y` (bài con, thứ mấy tuỳ ô số). Ô bên dưới giải một chuỗi bất kỳ; xoá một ký tự giữa chừng để thấy cả chuỗi bị từ chối.

## Facebook làm thế nào?

### Bảng hằng số

`TrackingNodeConstants` chỉ có vài con số:

```js
// TrackingNodeConstants (rút gọn)
BASE_CODE_START = 58;   // ':'
BASE_CODE_END = 126;    // '~'
BASE_CODE_SIZE = 69;
PREFIX_CODE_START = 42; // '*'
PREFIX_CODE_END = 47;   // '/'
PREFIX_CODE_SIZE = 6;
ENCODE_NUMBER_MAX = 100;
TN_URL_PARAM = "__tn__";
```

`TrackingNodeTypes` là một object đóng băng với khoảng 340 tên. Số lớn nhất tôi thấy là 447, vẫn dưới giới hạn 483.

### Mã hoá một nút

```js
// encodeTrackingNode (rút gọn, đổi tên biến)
function encode(type, index) {
  var base = (type - 1) % 69,
      prefix = parseInt((type - 1) / 69, 10);
  if (type < 1 || prefix > 6) throw Error("Invalid tracking node: " + type);
  var s = "";
  if (prefix > 0) s += String.fromCharCode(prefix - 1 + 42);
  s += String.fromCharCode(base + 58);
  if (index !== undefined && index > 0) {
    if (index > 10) s += "#";
    s += Math.min(index, 100) - 1;
  }
  return s.replace("\\", "\\\\");
}
```

Thứ tự được lưu lệch đi 1: thứ 1 thành `0`, thứ 10 thành `9`, thứ 11 thành `#10`, thứ 100 thành `#99`. Nhờ lệch 1 mà mười thứ tự đầu tiên, phổ biến nhất, chỉ tốn một chữ số.

### Giải mã

`decodeTN` đọc một mã ở đầu chuỗi và trả `[sốKýTựĐãĐọc, [loại, thứTự?]]`, hoặc `[0]` nếu không đọc được:

```js
// TrackingNodes.decodeTN (rút gọn)
var c = s.charCodeAt(0), used = 1, prefix = 0, code = c;
if (c >= 42 && c <= 47) {
  if (s.length == 1) return [0];
  prefix = c - 42 + 1; code = s.charCodeAt(1); used = 2;
}
if (code < 58 || code > 126) return [0];
var type = prefix * 69 + (code - 58) + 1;
if (s.length > used + 2 && s[used] === "#" && isDigit(s[used+1]) && isDigit(s[used+2]))
  return [used + 3, [type, parseInt(s[used+1] + s[used+2], 10) + 1]];
return isDigit(s[used]) ? [used + 1, [type, parseInt(s[used], 10) + 1]] : [used, [type]];
```

`parseTrackingNodeString` gọi lặp lại, cắt phần đã đọc. Gặp một mã hỏng thì trả `[]`, không giữ phần đã đọc được trước đó.

### Gắn vào thuộc tính

```js
// TrackingNodes (rút gọn)
getTrackingInfo: (type, index) => '{"tn":"' + encodeTN(type, index) + '"}',
addDataAttribute(el, type, index) {
  ["data-ft", "data-gt"].forEach(attr => {
    var json = getDataAttribute(el, attr) || "{}", tn = encodeTN(type, index);
    try {
      json = JSON.parse(json);
      if (json.tn && json.tn === tn) return;
      json.tn = tn;
      el.setAttribute(attr, JSON.stringify(json));
    } catch (e) {}
  });
}
```

`addDataAttribute` nhận cả phần tử DOM lẫn một React element (nhánh `a.props`, ghi thẳng vào props). Người dùng là các component bình luận và chia sẻ của UFI2, `FeedAdsClickLogger`, và vài chỗ khác. `UFI2ShareActionLink.react` dựng chuỗi bằng tay: `'{ "tn": "' + encodeTN(SHARE_LINK) + '", "type": 25 }'`.

`getAggregatedStoryTrackingNodeIndex` là ví dụ đọc ngược: nó nối một mảng mã, giải, rồi tìm nút loại 340 (`ATTACHED_STORY`) có thứ tự để biết người dùng bấm vào bài con thứ mấy trong một bài gộp.

## Bên trong: vì sao không cần dấu phân cách

Mấu chốt là bốn dải ký tự rời nhau:

| Lớp | Ký tự | Mã ASCII |
| --- | --- | --- |
| `#` báo thứ tự hai chữ số | `#` | 35 |
| Tiền tố | `*` `+` `,` `-` `.` `/` | 42..47 |
| Chữ số thứ tự | `0`..`9` | 48..57 |
| Mã chính | `:` tới `~` | 58..126 |

Đọc từ trái sang phải, mỗi ký tự tự nói nó thuộc lớp nào. Tiền tố chỉ đứng trước mã chính. Mã chính kết thúc một nút, trừ khi theo sau là chữ số hoặc `#`. Vì thế `E2]-y#41;` tách được thành `E2`, `]`, `-y#41`, `;` mà không cần dấu phẩy. Đây là một mã tiền tố (prefix code) làm bằng tay: không mã nào là đầu của mã khác khi tính cả lớp ký tự.

Dải 58..126 cũng được chọn khéo. Nó tránh được `"` (34) và các ký tự điều khiển, nên chuỗi nhét thẳng vào JSON hay HTML mà không phải escape. Chỉ có một ngoại lệ: `\` (92) nằm trong dải, ứng với loại 35 (và 104, 173...). Đó là lý do có `replace("\\", "\\\\")` ở cuối hàm mã hoá. `String.prototype.replace` với chuỗi chỉ thay **lần đầu**, nhưng một nút chỉ có một ký tự mã chính nên có nhiều nhất một `\`. Đủ dùng cho một nút; nếu ai đó nối nhiều nút rồi mới escape thì sẽ sót. Phép escape này phục vụ `getTrackingInfo`, nơi JSON được ghép bằng tay.

Với bài con thứ 42 (`ATTACHED_STORY`, loại 340): `(340 − 1) / 69 = 4` dư 63, tiền tố là ký tự `42 + 4 − 1 = 45` (`-`), mã chính là `58 + 63 = 121` (`y`), thứ tự 42 lớn hơn 10 nên thành `#41`. Tổng cộng `-y#41`, năm ký tự. Cả đường dẫn bốn nút trong demo là 9 ký tự, trong khi cách ghi JSON `[[12,3],[36],[340,42],[2]]` là 26.

## Viết lại

::: spoiler `src/lib/trackingNodes.ts`: mã hoá, giải mã, ghép đường dẫn và gắn vào JSON của thuộc tính

```ts /**
 * Viết lại ý tưởng của `TrackingNodes` + `encodeTrackingNode` (facebook.com, log click đời cũ):
 * mỗi vùng bấm được của một bài viết (tên, ảnh, nút Thích...) có một số loại, và đường đi từ chỗ bấm
 * lên tới bài viết được ghi thành một chuỗi rất ngắn, không cần dấu phân cách.
 * - Mỗi mã là một ký tự ASCII trong dải 58..126 (69 giá trị), số loại lớn hơn 69 thêm một ký tự tiền tố
 *   trong dải 42..47, nên tối đa 69 × 7 = 483 loại;
 * - theo sau có thể có thứ tự (1..100): 1..10 là một chữ số 0..9, 11..100 là '#' và hai chữ số;
 * - bốn lớp ký tự (tiền tố, mã, chữ số, '#') không chồng lên nhau, nên chuỗi tự tách được khi đọc.
 * Khác bản gốc: giải mã trả về null thay vì mảng [0], có hàm ghép và hàm gắn mã vào JSON của thuộc tính.
 */

export const BASE_START = 58; // ':'
export const BASE_END = 126; // '~'
export const BASE_SIZE = BASE_END - BASE_START + 1; // 69
export const PREFIX_START = 42; // '*'
export const PREFIX_END = 47; // '/'
export const PREFIX_SIZE = PREFIX_END - PREFIX_START + 1; // 6
export const INDEX_MAX = 100;
export const MAX_NODE = BASE_SIZE * (PREFIX_SIZE + 1); // 483

export interface TrackingNode {
  /** Số loại, 1..483 */
  type: number;
  /** Thứ tự trong nhóm (ảnh thứ mấy, bình luận thứ mấy), 1..100, có thể không có */
  index?: number;
}

/** Một vài loại có thật trong bảng hằng số của bản gốc, đủ cho demo. */
export const NODE_TYPES = {
  HEADLINE: 1,
  USER_NAME: 2,
  ACTOR_PHOTO: 3,
  LIKE_LINK: 5,
  PHOTO: 12,
  ATTACHMENT: 15,
  SHARE_LINK: 17,
  COMMENT: 25,
  COMMENT_LINK: 26,
  UFI: 36,
  SEE_MORE: 44,
  STORY: 301,
  ATTACHED_STORY: 340,
} as const;

export function encodeNode(type: number, index?: number): string {
  if (!Number.isInteger(type) || type < 1 || type > MAX_NODE) {
    throw new RangeError(`Mã tracking không hợp lệ: ${type}`);
  }
  const base = (type - 1) % BASE_SIZE;
  const prefix = Math.floor((type - 1) / BASE_SIZE);
  let out = '';
  if (prefix > 0) out += String.fromCharCode(PREFIX_START + prefix - 1);
  out += String.fromCharCode(BASE_START + base);
  if (index !== undefined && index > 0) {
    const n = Math.min(Math.floor(index), INDEX_MAX) - 1; // 0..99
    out += n >= 10 ? `#${n}` : String(n);
  }
  return out;
}

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/** Đọc một mã ở đầu chuỗi. Trả về số ký tự đã đọc, hoặc null nếu đầu chuỗi không phải một mã hợp lệ. */
export function decodeNode(s: string, from = 0): { node: TrackingNode; length: number } | null {
  if (from >= s.length) return null;
  let i = from;
  let prefix = 0;
  const first = s.charCodeAt(i);
  if (first >= PREFIX_START && first <= PREFIX_END) {
    prefix = first - PREFIX_START + 1;
    i++;
    if (i >= s.length) return null;
  }
  const code = s.charCodeAt(i);
  if (code < BASE_START || code > BASE_END) return null;
  i++;
  const type = prefix * BASE_SIZE + (code - BASE_START) + 1;
  if (s[i] === '#' && isDigit(s[i + 1]) && isDigit(s[i + 2])) {
    return { node: { type, index: Number(s.slice(i + 1, i + 3)) + 1 }, length: i + 3 - from };
  }
  if (isDigit(s[i])) return { node: { type, index: Number(s[i]) + 1 }, length: i + 1 - from };
  return { node: { type }, length: i - from };
}

export function encodePath(nodes: TrackingNode[]): string {
  return nodes.map((n) => encodeNode(n.type, n.index)).join('');
}

/** Cả chuỗi phải đọc hết được; một mã hỏng thì trả về null (bản gốc trả về mảng rỗng). */
export function parsePath(s: string): TrackingNode[] | null {
  const out: TrackingNode[] = [];
  let i = 0;
  while (i < s.length) {
    const r = decodeNode(s, i);
    if (!r) return null;
    out.push(r.node);
    i += r.length;
  }
  return out;
}

/** Thứ tự đầu tiên gắn với một loại trong đường đi, giống cách bản gốc tìm "câu chuyện thứ mấy trong nhóm". */
export function indexOfType(path: string, type: number): number {
  for (const n of parsePath(path) ?? []) if (n.type === type && n.index !== undefined) return n.index;
  return 0;
}

/**
 * Gắn mã vào JSON nằm trong một thuộc tính (kiểu `data-ft`). JSON hỏng thì để nguyên;
 * mã không đổi thì không ghi lại (tránh đụng DOM vô ích). Trả về chuỗi mới, hoặc null nếu không đổi.
 */
export function withTrackingCode(json: string | null | undefined, type: number, index?: number): string | null {
  const tn = encodeNode(type, index);
  let obj: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(json || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (obj.tn === tn) return null;
  return JSON.stringify({ ...obj, tn });
}

/** So kích thước với cách ghi "dễ đọc" bằng JSON, để thấy lợi ích. */
export function compareSizes(nodes: TrackingNode[]): { compact: number; json: number } {
  return {
    compact: encodePath(nodes).length,
    json: JSON.stringify(nodes.map((n) => (n.index ? [n.type, n.index] : [n.type]))).length,
  };
}
```

:::

## Đi qua code

- **`encodeNode`** giữ đúng phép chia của bản gốc. Tôi kiểm tra cả trường hợp không phải số nguyên và ném `RangeError` thay vì `Error`; bản gốc kiểm tra `type < 1` và `prefix > 6`, tương đương `type > 483`. Hàm trả chuỗi thô, không escape `\`: việc escape thuộc về nơi dựng JSON, và `withTrackingCode` dùng `JSON.stringify` nên không cần.
- **`decodeNode`** trả `{ node, length }` hoặc `null` thay cho cặp `[length, [type, index]]` / `[0]`. Nó nhận vị trí bắt đầu để không phải cắt chuỗi mỗi vòng như `substring` của bản gốc.
- **`parsePath`** giữ luật "hỏng một chỗ thì bỏ cả chuỗi", nhưng trả `null` để phân biệt với chuỗi rỗng hợp lệ. Bản gốc trả `[]` cho cả hai.
- **`indexOfType`** là bản tổng quát của `getAggregatedStoryTrackingNodeIndex`: tìm nút đầu tiên của một loại có thứ tự, không có thì 0 như bản gốc.
- **`withTrackingCode`** là phần lõi của `addDataAttribute` tách khỏi DOM: nhận chuỗi JSON, trả chuỗi mới hoặc `null` khi không cần ghi (mã giống hệt, JSON hỏng, hoặc JSON không phải object). Không đụng DOM thì test được bằng chuỗi.
- **`compareSizes`** chỉ để demo thấy chênh lệch.

## Tại sao không làm cách khác?

**JSON đầy đủ cho mỗi cú bấm.** Dễ đọc, dễ mở rộng, nhưng gấp ba đến năm lần số byte. Chuỗi `tn` còn đi trong URL (`__tn__`), nơi mỗi ký tự phải mã hoá phần trăm nếu là `[`, `,`, `"`. Dải mã chính phần lớn là chữ cái, đi thẳng vào URL; vài ký tự như `#`, `/`, `?`, `[` vẫn phải mã hoá, nhưng một chuỗi điển hình chỉ dài vài ký tự.

**Base64 hay số nối bằng dấu phẩy.** Base64 cần biết trước độ dài từng phần. Dấu phẩy thêm một byte mỗi nút và vẫn phải tách số. Cách của Facebook dùng chính lớp ký tự làm dấu phân cách, nên không tốn thêm byte nào.

**Mã độ dài thay đổi kiểu Huffman.** Tối ưu hơn về lý thuyết nếu biết tần suất, nhưng phải giữ bảng mã đồng bộ giữa client và hệ thống phân tích, và không đọc bằng mắt được. `E2` vẫn đủ ngắn để kỹ sư nhớ "E là ảnh".

**Đánh số ngẫu nhiên theo thứ tự thêm.** Số loại cố định trong `TrackingNodeTypes` (có cả lỗ như 41, 48 không dùng) giữ được ý nghĩa cũ khi thêm loại mới; dữ liệu log cũ vẫn giải được.

## Edge case và cạm bẫy

- **Thứ tự lớn hơn 100 bị kẹp.** Bình luận thứ 250 ghi giống bình luận thứ 100. Nếu cần chính xác, phải để thứ tự ở trường khác.
- **Thứ tự 0 hay âm bị bỏ qua** (`c > 0`), không báo lỗi. Thứ tự là số thực thì bản gốc cắt phần lẻ qua `parseInt`: thứ tự 2.5 thành chữ số `1`, giải ra 2. Bản viết lại `Math.floor` trước cho rõ ý.
- **`#` với một chữ số** (`E#5`) không phải mã hợp lệ: `#` không thuộc lớp nào sau mã chính, nên lượt đọc kế tiếp hỏng và cả chuỗi bị bỏ. Đây là điều tốt, vì không có cách hiểu `E#5` mà không đoán.
- **Ghép rồi mới escape.** Như đã nói, `replace` chỉ thay `\` đầu tiên. Nếu bạn ghép nhiều nút rồi dựng JSON bằng tay, dùng `JSON.stringify` hoặc `replaceAll`.
- **`addDataAttribute` nuốt lỗi.** Một `data-ft` hỏng làm phần tử mất `tn` mà không ai biết. Bản viết lại trả `null`; nơi gọi có thể đếm và báo.
- **Chuỗi trong URL.** `#` là ký tự fragment của URL, `/` có thể gây hiểu nhầm đường dẫn nếu ghép thủ công. Luôn đặt qua `URLSearchParams`.

## Dùng trong dự án

Kỹ thuật này hợp khi bạn có một cây giao diện cố định và muốn log "đã bấm vào đâu" với ít byte nhất, ví dụ thẻ sản phẩm trong danh sách:

```ts
import { encodeNode } from './trackingNodes';

const T = { CARD: 1, IMAGE: 2, TITLE: 3, PRICE: 4, ADD_TO_CART: 5, VARIANT: 6 } as const;

// Khi render: mỗi vùng bấm được mang mã của nó
<li data-tn={encodeNode(T.CARD, position)}>
  <img data-tn={encodeNode(T.IMAGE)} />
  <button data-tn={encodeNode(T.VARIANT, i + 1)}>{v.name}</button>
</li>;

// Khi bấm: đi từ target lên, nối mã từ gần tới xa
document.addEventListener('click', (e) => {
  let el = e.target as HTMLElement | null, tn = '';
  for (; el; el = el.parentElement) tn += el.dataset.tn ?? '';
  if (tn) navigator.sendBeacon('/log', new URLSearchParams({ tn }));
}, { capture: true });
```

Phía phân tích dùng `parsePath` và bảng `T` để dựng lại. Giữ bảng số loại trong một file dùng chung giữa client và pipeline, và chỉ thêm, không đổi số cũ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { MAX_NODE, decodeNode, encodeNode, encodePath, indexOfType, parsePath, withTrackingCode } from './trackingNodes';

describe('trackingNodes', () => {
  it('mã hoá các mốc biên', () => {
    expect(encodeNode(1)).toBe(':');
    expect(encodeNode(69)).toBe('~');
    expect(encodeNode(70)).toBe('*:');
    expect(encodeNode(483)).toBe('/~');
    expect(() => encodeNode(484)).toThrow();
    expect(() => encodeNode(0)).toThrow();
  });

  it('thứ tự lệch 1, hai chữ số có #, kẹp ở 100', () => {
    expect(encodeNode(12, 1)).toBe('E0');
    expect(encodeNode(12, 10)).toBe('E9');
    expect(encodeNode(12, 11)).toBe('E#10');
    expect(encodeNode(12, 500)).toBe('E#99');
    expect(encodeNode(12, 0)).toBe('E');
  });

  it('mọi loại và thứ tự đều giải ngược được', () => {
    for (let t = 1; t <= MAX_NODE; t++) {
      for (const i of [undefined, 1, 7, 10, 11, 64, 100]) {
        expect(parsePath(encodeNode(t, i))).toEqual([i ? { type: t, index: i } : { type: t }]);
      }
    }
  });

  it('nối không dấu phân cách vẫn tách được', () => {
    const path = [{ type: 12, index: 3 }, { type: 36 }, { type: 340, index: 42 }, { type: 2 }];
    const s = encodePath(path);
    expect(s).toBe('E2]-y#41;');
    expect(parsePath(s)).toEqual(path);
    expect(indexOfType(s, 340)).toBe(42);
  });

  it('hỏng một chỗ thì bỏ cả chuỗi', () => {
    expect(parsePath('E#5')).toBeNull();
    expect(parsePath('*')).toBeNull();
    expect(parsePath('E ;')).toBeNull();
    expect(parsePath('')).toEqual([]);
    expect(decodeNode('E2]', 2)).toEqual({ node: { type: 36 }, length: 1 });
  });

  it('gắn vào JSON: bỏ qua khi không đổi hoặc JSON hỏng', () => {
    expect(withTrackingCode('{"a":1}', 12)).toBe('{"a":1,"tn":"E"}');
    expect(withTrackingCode('{"a":1,"tn":"E"}', 12)).toBeNull();
    expect(withTrackingCode('{bad', 12)).toBeNull();
    expect(withTrackingCode(null, 2, 1)).toBe('{"tn":";0"}');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Protocol Buffers varint, MessagePack.** Giải cùng bài toán "ít byte" nhưng ra nhị phân; không đi thẳng vào URL hay thuộc tính HTML được.
- **UTM và `data-*` của các công cụ phân tích.** Ghi tên đầy đủ (`utm_content=hero_image`), dễ đọc, tốn byte. Nhiều hệ thống gắn thẻ (Google Tag Manager, Segment) để người dùng tự đặt tên thay vì một bảng số.
- **Mã tiền tố trong nén dữ liệu.** Huffman, mã Golomb cũng dựa trên tính chất "không mã nào là đầu của mã khác". Ở đây tính chất đó có được nhờ chia lớp ký tự, đơn giản hơn nhiều.
- **`navigator.sendBeacon`, Reporting API.** Lo phần gửi; mã `tn` lo phần nội dung gọn.
- Trong series: [#174 gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context), [#53 cache theo đường dẫn và bỏ tham số theo dõi](/blogs/facebook-route-cache-prefetch), [#7 Banzai gom log theo lô](/blogs/facebook-batch-logger), [#20 router chịu lỗi khi tải](/blogs/facebook-spa-router-resilient-loading).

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

- **#194 Gói đường dẫn nút theo dõi vào một chuỗi** (bài này)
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




