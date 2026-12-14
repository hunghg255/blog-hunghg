---
title: 'Học từ Facebook #65: Damerau-Levenshtein theo dải chéo, tự sửa tên gõ sai'
description: 'Ba đoạn code khoảng cách sửa chuỗi trong bundle Facebook: bản OSA chỉ giữ 3 hàng, bản Relay chỉ hỏi "có ≤ k lỗi không" theo đường chéo, và form thanh toán đoán bang Mỹ từ chữ gõ sai. Kèm các lỗi tìm được và cách sửa.'
date: '2026-10-28T09:16'
series: facebook
seriesOrder: 65
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-edit-distance.png
tags: ['facebook', 'algorithm', 'string', 'form', 'search']
---

Người dùng gõ "Calfornia" vào ô bang ở form thanh toán. Form nên hiểu là California (CA), không bắt gõ lại. Gõ "teh" trong ô tìm kiếm, nên gợi ý "the". Cả hai cần một thước đo "hai chuỗi khác nhau bao nhiêu": **khoảng cách sửa chuỗi** (edit distance), số thao tác tối thiểu để biến chuỗi này thành chuỗi kia.

Bundle Facebook có ba mảnh code xoay quanh chuyện này, mỗi mảnh dạy một điều khác nhau, và hai trong ba mảnh có lỗi đáng học.

> [!TIP]
> **Tóm tắt**
> - **Levenshtein** đếm chèn, xoá, thay. **Damerau-Levenshtein** thêm hoán vị hai ký tự kề nhau ("teh" → "the" là 1 lỗi chứ không phải 2).
> - Bản Facebook là **OSA** (Optimal String Alignment): mỗi đoạn chỉ được hoán vị một lần, không sửa tiếp. Hệ quả: "ca" → "abc" ra 3, trong khi Damerau-Levenshtein thật ra 2.
> - Khi chỉ cần hỏi "có ≤ k lỗi không", chỉ các ô gần đường chéo (`|i − j| ≤ k`) mới quan trọng: O(k·n) thay vì O(m·n), dừng sớm khi cả hàng vượt k.
> - Ngưỡng **tuyệt đối** (< 5 lỗi) trên tên ngắn là quá rộng: Facebook sửa "york" thành Iowa, "Hà Nội" thành Hawaii. Dùng ngưỡng **tương đối** theo độ dài, không đủ gần thì hỏi lại.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/edit-distance" title="Demo edit-distance" loading="lazy" style="height: 1180px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/edit-distance" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/editDistance.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/editDistance.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### DamerauLevenshtein: bảng quy hoạch động chỉ 3 hàng

Module `DamerauLevenshtein` (bundle `27.js`), đã đổi tên biến:

```js
function distance(a, b) {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  if (a === b) return 0;
  const d = [[], [], []];                 // chỉ 3 hàng: i-2, i-1, i (chỉ số mod 3)
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i % 3][0] = i;
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      d[i % 3][j] = Math.min(
        d[(i - 1) % 3][j] + 1,            // xoá
        d[i % 3][j - 1] + 1,              // chèn
        d[(i - 1) % 3][j - 1] + cost,     // thay (hoặc giữ nguyên)
      );
      if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1))
        d[i % 3][j] = Math.min(d[i % 3][j], d[(i - 2) % 3][j - 2] + cost); // hoán vị
    }
  return d[a.length % 3][b.length];
}
```

Ô `d[i][j]` là khoảng cách giữa `i` ký tự đầu của `a` và `j` ký tự đầu của `b`. Mỗi ô chỉ cần hàng trên (`i-1`) và hàng trên nữa (`i-2`, cho hoán vị), nên thay vì bảng `m × n`, Facebook xoay vòng 3 hàng bằng `% 3`: bộ nhớ O(n).

Lưu ý điều kiện hoán vị nhìn **2 ô chéo về trước** `d[i-2][j-2]`. Đây là định nghĩa OSA: nếu hai ký tự vừa hoán vị thì đoạn đó coi như đã xử lý xong, không được chèn gì vào giữa. Với "ca" → "abc": cách rẻ nhất là hoán vị "ca" → "ac" rồi chèn "b" vào giữa, 2 bước. OSA không cho chèn vào giữa cặp vừa hoán vị, nên phải đi đường khác, 3 bước. Damerau-Levenshtein thật (thuật toán Lowrance-Wagner) cho phép, ra 2. Phần lớn ứng dụng không bận tâm khác biệt này, nhưng OSA **không thoả bất đẳng thức tam giác**: `osa("ca","ac") + osa("ac","abc") = 1 + 1 = 2 < osa("ca","abc") = 3`. Cấu trúc tìm kiếm dựa trên metric (BK-tree) cần bất đẳng thức tam giác sẽ cho kết quả sai nếu dùng OSA.

### testEditDistance: chỉ hỏi "có ≤ k lỗi không"

Relay cổ điển có `react-relay-deprecated/classic/tools/testEditDistance(a, b, k)` (bundle `155.js`) trả `true/false`. Nó không dựng bảng mà theo dõi **đường chéo**:

```js
// h[diag][errors] = hàng xa nhất đi được trên đường chéo diag với đúng `errors` lỗi
do {
  if (errors > k) return false;
  errors++;
  for (let i = Math.floor((errors - (n - m)) / 2); i >= 1; i--) extend(n - m + i, errors - i);
  for (let i = Math.floor((n - m + errors) / 2); i >= 1; i--) extend(n - m - i, errors - i);
  extend(n - m, errors);
} while (h[n - m + offset][errors] !== m);   // tới góc dưới phải thì xong
return true;

function extend(diag, errors) {
  let row = h[diag + offset][errors] + 1;
  let transposed = row;
  if (a[row - 1] === b[diag + row] && a[row] === b[diag + row - 1]) transposed = row + 1;
  row = Math.max(row, h[diag - 1 + offset][errors], h[diag + 1 + offset][errors] + 1, transposed);
  while (a[row] === b[row + diag] && row < Math.min(m, n - diag)) row++; // trượt dọc chéo khi khớp
  h[diag + offset][errors + 1] = row;
}
```

Đây là ý tưởng của **Ukkonen** (1985): với mỗi số lỗi `e` và mỗi đường chéo, chỉ cần nhớ "đi được xa nhất tới đâu". Đoạn khớp liên tiếp được trượt qua bằng vòng `while` không tốn lỗi, nên hai chuỗi gần giống nhau được kiểm tra rất nhanh: O((k + 1) · n) hoặc tốt hơn.

Tác dụng thực tế: hỏi "chuỗi người dùng gõ có gần tên trường nào không" cho hàng trăm ứng viên, mỗi ứng viên dừng ngay khi vượt `k`, không cần biết khoảng cách chính xác.

Khi thử bản gốc với 50.000 cặp chuỗi ngẫu nhiên, kết quả luôn khớp OSA, **nhưng** hàm ném `TypeError` (đọc `h[...]` chưa tạo) mỗi khi `k` lớn hơn hoặc bằng độ dài chuỗi dài hơn và hai chuỗi khác nhau, ví dụ `testEditDistance('b', 'a', 1)`. Vòng lặp tăng `errors` vượt quá số đường chéo đã cấp phát. Nơi gọi trong Relay có lẽ chỉ dùng `k` nhỏ với tên dài nên không gặp.

### CommerceInputNormalizer: đoán bang Mỹ

Form thanh toán (bundle `128.js`) có bộ chuẩn hoá cho từng ô: số thẻ (tách nhóm 4-4-4-4 hoặc 4-6-5 cho Amex), ngày hết hạn, email, mã ZIP. Ô bang:

```js
USAState: () => (input) => {
  let a = input;
  if (a.length > 2) {
    a = a.toLowerCase()
      .replace(/^columbia/, 'district of columbia')
      .replace(/^n\.?\s+/, 'north ')
      .replace(/^s\.?\s+/, 'south ');
    let best = 1000, bestKey = null;
    for (const key in CommerceUSAStates) {       // { STATE_CA: 'California', … }
      const name = CommerceUSAStates[key].toLowerCase();
      let d = DamerauLevenshteinDistance(a, name);
      if (a.charAt(0) !== name.charAt(0)) d++;   // phạt khác chữ cái đầu
      if (d === 0) { best = d; bestKey = key; break; }
      if (d < best) { best = d; bestKey = key; }
    }
    if (best < 5) a = bestKey.replace('STATE_', '');
  }
  return a.replace(/[^a-zA-Z]/, '').substr(0, 2).toUpperCase();
}
```

Có vài ý hay: mở rộng "N. Carolina" thành "north carolina" trước khi so; phạt thêm 1 khi chữ cái đầu khác (người gõ hiếm khi sai chữ đầu); khớp tuyệt đối thì dừng sớm.

Nhưng ngưỡng `best < 5` là **tuyệt đối**. Tên bang ngắn ("Iowa", "Ohio", "Utah" 4 chữ) thì 4 lỗi là sai gần hết từ. Chạy thử với danh sách bang thật:

| Gõ | Facebook trả | Vì sao |
|---|---|---|
| `york` | `IA` (Iowa) | "york" → "iowa" 3 lỗi + 1 phạt chữ đầu = 4 < 5 |
| `carolina` | `CA` (California) | gần California hơn North/South Carolina (bị phạt chữ đầu) |
| `Hà Nội` | `HI` (Hawaii) | không bỏ dấu, nhưng vẫn < 5 lỗi |
| `vietnam` | `VI` | không bang nào < 5, rơi về "2 chữ đầu" |
| `dakota` | `DA` | như trên, "DA" không phải mã bang nào |

Hai dòng cuối cho thấy nhánh dự phòng `substr(0, 2)` biến mọi chuỗi thành một "mã bang" giả, form không có cách nào biết là đoán hỏng. Thêm một chi tiết nhỏ: `replace(/[^a-zA-Z]/, '')` thiếu cờ `g` nên chỉ xoá ký tự không phải chữ **đầu tiên**.

## Viết lại

Bản viết lại có bốn hàm: `osaDistance` (giữ đúng thuật toán Facebook, làm việc trên code point), `damerauDistance` (bản đầy đủ), `withinDistance` (kiểm tra ≤ k lỗi theo dải chéo), `closestMatch` (sửa lỗi gõ với ngưỡng tương đối).

Damerau-Levenshtein đầy đủ cần nhớ **lần cuối mỗi ký tự xuất hiện** để cho phép hoán vị hai ký tự cách xa nhau rồi sửa phần giữa:

```ts title=src/lib/editDistance.ts
/** Damerau-Levenshtein đầy đủ (Lowrance-Wagner): "ca" → "abc" ra 2. Bộ nhớ O(m·n). */
export function damerauDistance(a: string, b: string) {
  const s = chars(a);
  const t = chars(b);
  const inf = s.length + t.length;
  const lastRow = new Map<string, number>(); // ký tự → hàng cuối cùng nó xuất hiện trong s
  // bảng có thêm một hàng/cột "vô cực" ở chỉ số 0
  const d: number[][] = Array.from({ length: s.length + 2 }, () => new Array<number>(t.length + 2).fill(0));
  d[0][0] = inf;
  for (let i = 0; i <= s.length; i++) {
    d[i + 1][0] = inf;
    d[i + 1][1] = i;
  }
  for (let j = 0; j <= t.length; j++) {
    d[0][j + 1] = inf;
    d[1][j + 1] = j;
  }
  for (let i = 1; i <= s.length; i++) {
    let lastMatchCol = 0;
    for (let j = 1; j <= t.length; j++) {
      const i1 = lastRow.get(t[j - 1]) ?? 0;
      const j1 = lastMatchCol;
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      if (cost === 0) lastMatchCol = j;
      d[i + 1][j + 1] = Math.min(
        d[i][j] + cost,
        d[i + 1][j] + 1,
        d[i][j + 1] + 1,
        d[i1][j1] + (i - i1 - 1) + 1 + (j - j1 - 1),
      );
    }
    lastRow.set(s[i - 1], i);
  }
  return d[s.length + 1][t.length + 1];
}
```

Kiểm tra ≤ k lỗi. Thay vì đường chéo kiểu Ukkonen (khó đọc, dễ sai chỉ số như ta vừa thấy), bản viết lại dùng bảng quy hoạch động bình thường nhưng **chỉ tính dải `|i − j| ≤ k`**, ba hàng dùng lại, dừng khi cả hàng vượt `k`:

```ts title=src/lib/editDistance.ts
/**
 * Có biến được a thành b với ≤ k thao tác (OSA) không? Chỉ tính các ô |i - j| ≤ k,
 * dừng ngay khi cả một hàng đều vượt k: O(k·n) thay vì O(m·n).
 */
export function withinDistance(a: string, b: string, k: number) {
  const s = chars(a);
  const t = chars(b);
  if (Math.abs(s.length - t.length) > k) return false;
  if (s.length === 0 || t.length === 0) return Math.max(s.length, t.length) <= k;
  const big = k + 1;
  // 3 hàng dùng lại, chỉ ghi các ô trong dải (cộng một ô "chặn" mỗi bên) nên không tốn O(m·n) bộ nhớ
  let prev2 = new Array<number>(t.length + 2).fill(big);
  let prev = new Array<number>(t.length + 2).fill(big);
  let cur = new Array<number>(t.length + 2).fill(big);
  for (let j = 0; j <= Math.min(k, t.length); j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    const from = Math.max(1, i - k);
    const to = Math.min(t.length, i + k);
    cur[from - 1] = from === 1 && i <= k ? i : big;
    cur[to + 1] = big;
    let rowMin = cur[from - 1];
    for (let j = from; j <= to; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) v = Math.min(v, prev2[j - 2] + cost);
      cur[j] = Math.min(v, big);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > k) return false;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[t.length] <= k;
}
```

Sửa lỗi gõ với ngưỡng theo độ dài:

```ts title=src/lib/editDistance.ts
/** Bỏ dấu, hạ chữ thường, gộp khoảng trắng: "  Hà   Nội " → "ha noi". */
export function normalizeForMatch(s: string) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MatchOptions {
  /** Tỉ lệ lỗi tối đa so với độ dài từ đích, mặc định 0.34 (khoảng 1 lỗi mỗi 3 ký tự). */
  maxErrorRatio?: number;
  /** Cộng thêm 1 khi ký tự đầu khác nhau, giống CommerceInputNormalizer. */
  firstLetterPenalty?: boolean;
  distance?: (a: string, b: string) => number;
}

export interface Match<T> {
  value: T;
  label: string;
  distance: number;
}

/**
 * Tìm phần tử gần nhất; trả null nếu không đủ gần (thay vì trả bừa như bản gốc).
 * Ngưỡng tính theo độ dài của từ đích nên "york" không còn bị sửa thành "Iowa".
 */
export function closestMatch<T>(
  input: string,
  candidates: Array<{ label: string; value: T }>,
  { maxErrorRatio = 0.34, firstLetterPenalty = true, distance = damerauDistance }: MatchOptions = {},
): Match<T> | null {
  const query = normalizeForMatch(input);
  if (!query) return null;
  let best: Match<T> | null = null;
  for (const candidate of candidates) {
    const label = normalizeForMatch(candidate.label);
    let d = distance(query, label);
    if (firstLetterPenalty && query[0] !== label[0]) d += 1;
    if (d === 0) return { value: candidate.value, label: candidate.label, distance: 0 };
    if (!best || d < best.distance) best = { value: candidate.value, label: candidate.label, distance: d };
  }
  if (!best) return null;
  const limit = Math.max(1, Math.floor(chars(normalizeForMatch(best.label)).length * maxErrorRatio));
  return best.distance <= limit ? best : null;
}
```

::: spoiler Xem toàn bộ src/lib/editDistance.ts

```ts title=src/lib/editDistance.ts
/**
 * Khoảng cách sửa chuỗi kiểu Damerau-Levenshtein (ý tưởng từ DamerauLevenshtein,
 * testEditDistance và CommerceInputNormalizer trong bundle Facebook).
 *
 * - osaDistance: bản Facebook dùng (Optimal String Alignment), chỉ giữ 3 hàng của bảng DP.
 * - damerauDistance: Damerau-Levenshtein đầy đủ (cho phép sửa giữa hai ký tự đã hoán vị).
 * - withinDistance: chỉ hỏi "có ≤ k lỗi không", tính trên dải chéo rộng 2k + 1 và dừng sớm.
 * - closestMatch: tự sửa lỗi gõ theo danh sách, ngưỡng tương đối thay vì tuyệt đối.
 *
 * Mọi hàm làm việc trên code point (Array.from) để emoji, chữ ngoài BMP không bị tách đôi.
 */

const chars = (s: string) => Array.from(s);

/** OSA: mỗi đoạn con chỉ được hoán vị một lần. "ca" → "abc" ra 3. */
export function osaDistance(a: string, b: string) {
  const s = chars(a);
  const t = chars(b);
  if (s.length === 0) return t.length;
  if (t.length === 0) return s.length;
  // 3 hàng xoay vòng: i-2, i-1, i
  const rows = [new Array<number>(t.length + 1), new Array<number>(t.length + 1), new Array<number>(t.length + 1)];
  for (let j = 0; j <= t.length; j++) rows[0][j] = j;
  for (let i = 1; i <= s.length; i++) {
    const cur = rows[i % 3];
    const prev = rows[(i - 1) % 3];
    const prev2 = rows[(i - 2 + 3) % 3];
    cur[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + cost);
      }
    }
  }
  return rows[s.length % 3][t.length];
}

/** Damerau-Levenshtein đầy đủ (Lowrance-Wagner): "ca" → "abc" ra 2. Bộ nhớ O(m·n). */
export function damerauDistance(a: string, b: string) {
  const s = chars(a);
  const t = chars(b);
  const inf = s.length + t.length;
  const lastRow = new Map<string, number>(); // ký tự → hàng cuối cùng nó xuất hiện trong s
  // bảng có thêm một hàng/cột "vô cực" ở chỉ số 0
  const d: number[][] = Array.from({ length: s.length + 2 }, () => new Array<number>(t.length + 2).fill(0));
  d[0][0] = inf;
  for (let i = 0; i <= s.length; i++) {
    d[i + 1][0] = inf;
    d[i + 1][1] = i;
  }
  for (let j = 0; j <= t.length; j++) {
    d[0][j + 1] = inf;
    d[1][j + 1] = j;
  }
  for (let i = 1; i <= s.length; i++) {
    let lastMatchCol = 0;
    for (let j = 1; j <= t.length; j++) {
      const i1 = lastRow.get(t[j - 1]) ?? 0;
      const j1 = lastMatchCol;
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      if (cost === 0) lastMatchCol = j;
      d[i + 1][j + 1] = Math.min(
        d[i][j] + cost,
        d[i + 1][j] + 1,
        d[i][j + 1] + 1,
        d[i1][j1] + (i - i1 - 1) + 1 + (j - j1 - 1),
      );
    }
    lastRow.set(s[i - 1], i);
  }
  return d[s.length + 1][t.length + 1];
}

/**
 * Có biến được a thành b với ≤ k thao tác (OSA) không? Chỉ tính các ô |i - j| ≤ k,
 * dừng ngay khi cả một hàng đều vượt k: O(k·n) thay vì O(m·n).
 */
export function withinDistance(a: string, b: string, k: number) {
  const s = chars(a);
  const t = chars(b);
  if (Math.abs(s.length - t.length) > k) return false;
  if (s.length === 0 || t.length === 0) return Math.max(s.length, t.length) <= k;
  const big = k + 1;
  // 3 hàng dùng lại, chỉ ghi các ô trong dải (cộng một ô "chặn" mỗi bên) nên không tốn O(m·n) bộ nhớ
  let prev2 = new Array<number>(t.length + 2).fill(big);
  let prev = new Array<number>(t.length + 2).fill(big);
  let cur = new Array<number>(t.length + 2).fill(big);
  for (let j = 0; j <= Math.min(k, t.length); j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    const from = Math.max(1, i - k);
    const to = Math.min(t.length, i + k);
    cur[from - 1] = from === 1 && i <= k ? i : big;
    cur[to + 1] = big;
    let rowMin = cur[from - 1];
    for (let j = from; j <= to; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) v = Math.min(v, prev2[j - 2] + cost);
      cur[j] = Math.min(v, big);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > k) return false;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[t.length] <= k;
}

/** Bỏ dấu, hạ chữ thường, gộp khoảng trắng: "  Hà   Nội " → "ha noi". */
export function normalizeForMatch(s: string) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MatchOptions {
  /** Tỉ lệ lỗi tối đa so với độ dài từ đích, mặc định 0.34 (khoảng 1 lỗi mỗi 3 ký tự). */
  maxErrorRatio?: number;
  /** Cộng thêm 1 khi ký tự đầu khác nhau, giống CommerceInputNormalizer. */
  firstLetterPenalty?: boolean;
  distance?: (a: string, b: string) => number;
}

export interface Match<T> {
  value: T;
  label: string;
  distance: number;
}

/**
 * Tìm phần tử gần nhất; trả null nếu không đủ gần (thay vì trả bừa như bản gốc).
 * Ngưỡng tính theo độ dài của từ đích nên "york" không còn bị sửa thành "Iowa".
 */
export function closestMatch<T>(
  input: string,
  candidates: Array<{ label: string; value: T }>,
  { maxErrorRatio = 0.34, firstLetterPenalty = true, distance = damerauDistance }: MatchOptions = {},
): Match<T> | null {
  const query = normalizeForMatch(input);
  if (!query) return null;
  let best: Match<T> | null = null;
  for (const candidate of candidates) {
    const label = normalizeForMatch(candidate.label);
    let d = distance(query, label);
    if (firstLetterPenalty && query[0] !== label[0]) d += 1;
    if (d === 0) return { value: candidate.value, label: candidate.label, distance: 0 };
    if (!best || d < best.distance) best = { value: candidate.value, label: candidate.label, distance: d };
  }
  if (!best) return null;
  const limit = Math.max(1, Math.floor(chars(normalizeForMatch(best.label)).length * maxErrorRatio));
  return best.distance <= limit ? best : null;
}
```

:::

## Đi qua code

- **`chars = Array.from`** tách theo code point. `"👍🏽".length` là 4 (hai cặp surrogate), `Array.from` cho 2 phần tử (emoji + bộ chỉnh màu da). Bản gốc dùng `charAt` nên một emoji bị tính là 2 ký tự, hoán vị hai emoji thành lỗi lạ. Muốn chính xác theo "ký tự người dùng nhìn thấy" thì dùng `Intl.Segmenter` (grapheme), xem [bài #25 về tìm kiếm gấp dấu](/blogs/facebook-search-diacritics-tokenize).
- **`damerauDistance`** thêm một hàng và một cột "vô cực" (`inf = m + n`) ở chỉ số 0 để công thức hoán vị `d[i1][j1] + (i − i1 − 1) + 1 + (j − j1 − 1)` không cần kiểm tra biên. `i1` là hàng cuối cùng ký tự `t[j−1]` xuất hiện trong `s`, `j1` là cột cuối cùng trong hàng hiện tại có khớp. Bộ nhớ O(m·n) vì công thức nhảy về hàng bất kỳ.
- **`withinDistance`** trả `false` ngay nếu chênh độ dài > k (cần ít nhất chừng ấy lần chèn/xoá). Mỗi hàng chỉ tính `j ∈ [i − k, i + k]`, đặt một ô "chặn" giá trị `k + 1` ở hai bên dải để hàng sau không đọc phải giá trị cũ. Giá trị được kẹp ở `k + 1`: ta chỉ quan tâm "vượt k hay chưa".
- **`normalizeForMatch`** tách dấu bằng `normalize('NFD')`, xoá dấu kết hợp `\p{M}`, đổi `đ → d` (chữ đ không tách dấu được), hạ chữ thường, gộp khoảng trắng.
- **`closestMatch`** tính khoảng cách tới mọi ứng viên, cộng phạt chữ đầu như bản gốc, khớp 0 thì trả ngay. Ngưỡng là `floor(độ dài tên đích × 0.34)`, tối thiểu 1: "Iowa" chỉ chấp nhận 1 lỗi, "Massachusetts" chấp nhận 4. Không đủ gần thì trả `null` để UI hỏi lại.

**Khác bản gốc:**
- Ngưỡng tương đối và trả `null` thay vì ngưỡng tuyệt đối và đoán bừa 2 chữ đầu. "york", "carolina", "Hà Nội", "vietnam", "dakota" đều ra "không chắc"; "Calfornia", "new yrok", "texs", "misisipi" vẫn sửa đúng.
- So trên chuỗi đã bỏ dấu (bản gốc chỉ `toLowerCase`).
- `withinDistance` không ném lỗi với `k` lớn, và test được bằng cách so với `osaDistance(a, b) <= k` trên chuỗi ngẫu nhiên (40.000 cặp, không lệch cặp nào).

## Tại sao không làm cách khác?

**So khớp tiền tố hoặc `includes`?** Không bắt được lỗi gõ ở giữa từ ("Calfornia"). Hợp cho tự hoàn thành khi người dùng gõ chưa xong, nên thường kết hợp: tiền tố trước, khoảng cách sửa chuỗi khi không có tiền tố nào khớp.

**Soundex/Metaphone (so theo cách phát âm)?** Bắt được "Misisipi", nhưng thiết kế cho tiếng Anh, vô dụng với tiếng Việt và tên riêng.

**Trigram (tỉ lệ cụm 3 ký tự chung)?** Nhanh với danh sách lớn, có index được (PostgreSQL `pg_trgm`). Với chuỗi rất ngắn ("TX", "Iowa") trigram ít, kết quả kém. Với 51 bang, tính khoảng cách tới từng bang (51 × vài chục ô) là tức thì.

**Hiện dropdown thay vì ô nhập tự do?** Với bang Mỹ, `<select>` hoặc combobox là UX tốt hơn, khỏi sửa lỗi. Autocorrect hữu ích khi dữ liệu đến từ nơi khác (dán địa chỉ, tự điền của trình duyệt, nhập CSV).

## Edge case và cạm bẫy

- **Ngưỡng cho chuỗi rất ngắn.** Với "TX" (2 ký tự) mọi chuỗi 2 ký tự khác đều cách ≤ 2. Facebook bỏ qua chuỗi ≤ 2 ký tự (coi là mã bang); bản viết lại có `max(1, …)` nên ít nhất vẫn cho 1 lỗi. Với mã ngắn, so khớp chính xác là đủ.
- **Hoà điểm.** "north dakota" và "south dakota" cách "dakota" như nhau. `closestMatch` lấy ứng viên **đầu tiên** đạt điểm thấp nhất; nếu điểm bằng nhau giữa hai ứng viên, nên trả cả hai để người dùng chọn.
- **Chi phí với danh sách lớn.** 51 bang thì vòng lặp đơn giản là đủ. 100.000 sản phẩm thì cần index: BK-tree (cần Levenshtein hoặc DL đầy đủ, không dùng OSA), SymSpell (sinh trước các biến thể xoá), hoặc trigram.
- **`withinDistance` vẫn tốn O(n) bộ nhớ** cho ba hàng dù chỉ tính 2k + 1 ô mỗi hàng; muốn O(k) thì đánh chỉ số theo đường chéo như Ukkonen, đổi lại code khó đọc hơn.
- **Unicode chưa chuẩn hoá.** "é" có thể là 1 code point (U+00E9) hoặc 2 (e + dấu). Luôn `normalize()` trước khi so, nếu không hai chuỗi trông giống hệt vẫn cách nhau 1-2 lỗi.

## Dùng trong dự án

```ts
import { closestMatch, withinDistance } from './editDistance';

// Sửa tên tỉnh/thành khi nhập CSV
const provinces = ['Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ'].map((label) => ({ label, value: label }));
const m = closestMatch(row.city, provinces);
if (!m) markForReview(row);
else if (m.distance > 0) row.city = m.value; // ghi lại để người dùng xem

// "Bạn có định gõ…": lọc nhanh ứng viên ≤ 2 lỗi
const suggestions = commands.filter((c) => withinDistance(input.toLowerCase(), c, 2)).slice(0, 3);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { closestMatch, damerauDistance, osaDistance, withinDistance } from './editDistance';
import { alea } from './seededRandom';

describe('distance', () => {
  it('OSA và Damerau-Levenshtein khác nhau ở ca → abc', () => {
    expect(osaDistance('ca', 'abc')).toBe(3);
    expect(damerauDistance('ca', 'abc')).toBe(2);
    expect(damerauDistance('teh', 'the')).toBe(1);
  });
  it('withinDistance khớp osaDistance ≤ k', () => {
    const random = alea('within');
    const word = () => Array.from({ length: Math.floor(random() * 12) }, () => 'abc'[Math.floor(random() * 3)]).join('');
    for (let i = 0; i < 5000; i++) {
      const [a, b, k] = [word(), word(), Math.floor(random() * 5)];
      expect(withinDistance(a, b, k)).toBe(osaDistance(a, b) <= k);
    }
  });
});

describe('closestMatch', () => {
  const states = [{ label: 'Iowa', value: 'IA' }, { label: 'New York', value: 'NY' }, { label: 'California', value: 'CA' }];
  it('sửa lỗi gõ nhỏ, từ chối khi quá xa', () => {
    expect(closestMatch('Calfornia', states)?.value).toBe('CA');
    expect(closestMatch('new yrok', states)?.value).toBe('NY');
    expect(closestMatch('york', states)).toBeNull();
  });
});
```

:::

## So với thư viện và chuẩn web

- **fastest-levenshtein**, **leven**: Levenshtein (không có hoán vị) rất nhanh, dùng khi không cần xử lý "teh".
- **Fuse.js**: tìm kiếm mờ trên danh sách object, dựa trên thuật toán Bitap, có trọng số theo trường. Hợp cho ô tìm kiếm có vài nghìn mục.
- **talisman**, **natural**: có Damerau-Levenshtein, OSA, Jaro-Winkler (hợp cho tên người), Soundex.
- Phía server: PostgreSQL `fuzzystrmatch` (`levenshtein`, `levenshtein_less_equal` chính là ý tưởng "≤ k lỗi, dừng sớm"), `pg_trgm` cho index.

Bài liên quan: [Học từ Facebook #25: tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize).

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
- **#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai** (bài này)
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




