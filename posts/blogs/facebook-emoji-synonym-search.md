---
title: 'Học từ Facebook #253: Tìm emoji theo từ đồng nghĩa, hậu tố chống đụng prototype và ba tầng xếp hạng'
description: 'Ô tìm trong bảng chọn emoji của Facebook gợi ý 8 emoji từ ký tự thứ ba, dựa trên một chỉ mục từ đồng nghĩa dựng lúc tải danh mục. EmojiPickerStore gắn hậu tố "@@" vào mọi khoá để từ như "constructor" không đụng vào Object.prototype, xếp kết quả theo khớp nguyên từ, khớp đầu từ, rồi từ ngắn hơn, và chỉ nạp vừa đủ danh mục cho màn hình đầu. Bài này đọc từng bước, chỉ ra tầng xếp hạng không bao giờ đúng (nhưng vô hại), một vòng lặp có thể không dừng, và viết lại có test.'
date: '2026-12-17T15:50'
series: facebook
seriesOrder: 253
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-emoji-synonym-search.png
tags: ['facebook', 'emoji', 'search', 'javascript', 'ui']
---

Bảng chọn emoji có vài nghìn ký tự. Không ai cuộn qua chừng đó để tìm con mèo; người ta gõ "cat". Nhưng "cat" phải ra cả 🐈, 😺 và 😹, gõ "smi" phải ra 😄 dù tên chuẩn Unicode của nó là "smiling face with open mouth and smiling eyes". Thứ cần có là một bảng từ đồng nghĩa, và một cách xếp kết quả sao cho emoji người ta muốn nằm ở đầu.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `EmojiPickerStore` là store kiểu Flux của bảng chọn emoji trong Messenger và khung bình luận. Nó giữ danh mục, danh sách dùng gần đây, danh mục đang chọn và kết quả tìm. Bài này đọc phần tìm và phần nạp danh mục. [#55](/blogs/facebook-emoji-segmentation) và [#121](/blogs/facebook-emoji-skin-tone) đã đọc cách tách cụm emoji và mảng code point cho màu da.

> [!TIP]
> **Tóm tắt**
> - Chỉ mục là object thường: `từ_đồng_nghĩa.toLowerCase() + "@@"` trỏ tới danh sách emoji (mỗi emoji là mảng code point). Hậu tố giúp các từ như `constructor` không đụng vào thuộc tính có sẵn của object.
> - Dưới 3 ký tự chưa gợi ý. Mọi khoá chứa chuỗi tìm đều góp emoji; mỗi emoji (khoá là code point nối bằng `_`) giữ từ khoá đầu tiên gặp được.
> - Xếp ba tầng: khớp nguyên từ, khớp đầu từ, từ ngắn hơn. Lấy 8 kết quả.
> - Tầng "khớp nguyên từ" so chuỗi tìm với khoá còn hậu tố `@@`, nên không bao giờ đúng. Thứ tự vẫn không đổi, vì từ khớp nguyên luôn là khoá ngắn nhất trong các khoá khớp đầu từ. Lỗi thấy được là chuỗi có `@` như `le@` khớp vào hậu tố.
> - Lần đầu chỉ nạp danh mục vừa đủ lấp lưới cột × hàng. Vòng lặp đếm ô không dừng khi hết danh mục; tôi suy luận nó không bao giờ dừng nếu tổng số emoji nhỏ hơn lưới.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/emoji-search" title="Demo tìm emoji theo từ đồng nghĩa" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/emoji-search" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/emojiSearch.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/emojiSearch.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có bốn danh mục nhỏ. Bấm nút "cat": 🐈 và 😺 (có từ "cat" nguyên) đứng trước 😹 (gặp "joy cat" trước). Mỗi kết quả hiện từ khoá đã khớp. Bấm một emoji để đưa vào ô "Gần đây"; bấm lại emoji đó thì nó lên đầu chứ không lặp. "con" ra 🏗 một lần dù nó có cả "construction" lẫn "constructor". Bấm "Đã sửa lỗi gốc" để chuyển sang "Đang giữ lỗi gốc": từ khoá hiện còn dính `@@`, và nút "le@" bắt đầu có kết quả vì khớp vào đuôi `le@@` của "smile". Hàng nút danh mục cho thấy những danh mục đã nạp; ô "Danh mục đã nạp (lưới 4×2)" là kết quả lần nạp đầu cộng các danh mục bấm thêm. "Dựng chỉ mục không hậu tố" dựng lại chỉ mục mà không có `@@` và báo lỗi ở từ "constructor".

## Facebook làm thế nào?

Chỉ mục dựng khi danh mục về, cùng lúc đánh dấu danh mục cần nạp:

```js
// EmojiPickerStore, SET_EMOJI_CATEGORY_DATA (rút gọn)
const categories = data.filter((c) => c != null && !c.emoji.isEmpty());
let cells = 0, i = 0;
while (cells <= COLS * ROWS) {
  loaded = loaded.push(i);
  const c = categories.get(i);
  if (c != null) cells += c.get('emoji').size;
  i++;
}
index = categories.reduce((idx, c) => {
  c.get('emoji').forEach(({ codepoint, synonyms }) => {
    synonyms && synonyms.forEach((s) => {
      const key = s.toLowerCase() + '@@';
      idx[key] ? idx[key].push(codepoint) : (idx[key] = [codepoint]);
    });
  });
  return idx;
}, {});
```

Tìm:

```js
// SET_SEARCH (rút gọn)
const q = search.trim().toLowerCase();
if (q.length < 3) return state.set('suggestions', []);
let hit = {};
for (const key in index) {
  if (key.indexOf(q) === -1) continue;
  hit = index[key].reduce((acc, cp) => {
    const id = cp.map(String).join('_');
    acc[id] || (acc[id] = key);
    return acc;
  }, hit);
}
const ids = Object.keys(hit);
ids.sort((a, b) => {
  if (hit[a] === q && hit[b] !== q) return -1;
  if (hit[b] === q && hit[a] !== q) return 1;
  const pa = hit[a].indexOf(q), pb = hit[b].indexOf(q);
  if (pa === 0 && pb !== 0) return -1;
  if (pb === 0 && pa !== 0) return 1;
  return hit[a].length - hit[b].length;
});
return state.set('suggestions', ids.slice(0, 8).map((id) => id.split('_').map((x) => parseInt(x, 10))));
```

Dùng gần đây: tìm danh mục có cờ `isRecentlyUsed`, bỏ emoji trùng (so bằng khoá dựng từ code point), đưa emoji vừa chọn lên đầu, cắt theo `MAX_RECENTLY_USED`. Chọn một danh mục thì thêm chỉ số của nó vào danh sách đã nạp, và cuộn tới danh mục đó trừ khi hành động có cờ `doNotUpdateScrollPosition` (dùng khi danh mục đổi vì người dùng tự cuộn).

## Bên trong: object thường làm chỉ mục

**Vì sao cần hậu tố.** Object tạo bằng `{}` kế thừa từ `Object.prototype`, nên `idx['constructor']` trả về hàm `Object` ngay cả khi chưa gán gì. Mã dựng chỉ mục kiểm `idx[key] ? idx[key].push(cp) : ...`: với "constructor", vế đầu đúng, rồi gọi `.push` trên một hàm và ném `TypeError`. Một emoji có từ đồng nghĩa "constructor" (🏗 có thể có) làm hỏng cả bảng chọn. Các từ khác cũng vậy: `toString`, `valueOf`, `hasOwnProperty`. Gắn `@@` vào đuôi biến mọi khoá thành chuỗi không trùng với tên thuộc tính nào của prototype. Cách hiện đại là `Object.create(null)` hoặc `Map`, nhưng hậu tố rẻ và chạy được ở mọi trình duyệt cũ.

**Cái giá của hậu tố.** Mọi chỗ đọc khoá phải nhớ hậu tố tồn tại. Hàm xếp hạng quên: `hit[a] === q` so `"cat@@"` với `"cat"`, không bao giờ bằng. Tầng thứ nhất chết. Nhưng có một sự thật đơn giản cứu nó: nếu một khoá bằng đúng chuỗi tìm (cộng hậu tố), khoá đó bắt đầu bằng chuỗi tìm nên rơi vào tầng hai, và nó ngắn nhất trong mọi khoá bắt đầu bằng chuỗi tìm. Tầng ba (từ ngắn hơn) xếp nó lên đầu tầng hai. Kết quả giống hệt như khi tầng một chạy đúng. Lỗi thấy được nằm ở chỗ khác: phép `indexOf(q)` cũng chạy trên khoá có hậu tố, nên chuỗi tìm chứa `@` có thể khớp vào chính hậu tố. "le@" khớp "smile@@", "e@@" khớp mọi khoá có chữ cuối là e. Hiếm ai gõ `@` vào ô tìm emoji, nên lỗi này nhỏ.

**Thứ tự khi hoà.** Kết quả là `Object.keys(hit)` rồi sắp xếp. Khoá của `hit` là code point dạng chuỗi số, như `"128008"`. JavaScript xếp khoá dạng số nguyên lên trước và theo thứ tự tăng dần, rồi mới tới khoá chuỗi theo thứ tự chèn. Hai emoji có từ khoá dài bằng nhau ở cùng tầng thì emoji đơn code point có giá trị nhỏ hơn đứng trước, còn emoji nhiều code point (khoá có `_`) đứng sau các emoji đơn. Thứ tự này không theo danh mục, không theo độ phổ biến. [#251](/blogs/facebook-typed-route-parse) gặp đúng hiệu ứng này ở `IntSet`.

**Nạp vừa đủ.** Lưới hiển thị có `COLS × ROWS` ô. Store đánh dấu các danh mục đầu tiên cho tới khi tổng số emoji vượt số ô; component chỉ dựng emoji của danh mục đã đánh dấu. Danh mục khác được thêm khi người dùng chọn hay cuộn tới. Với vài nghìn emoji, việc này cắt phần lớn DOM của lần mở đầu. Nhưng vòng `while` chỉ dừng khi `cells` vượt lưới. Nếu tổng số emoji trong mọi danh mục không vượt lưới (dữ liệu thiếu, danh mục bị lọc hết vì rỗng), `categories.get(i)` trả `undefined` từ một lúc nào đó, `cells` không tăng nữa, `i` tăng mãi và danh sách đã nạp lớn mãi. Tôi suy luận điều này từ mã; với dữ liệu thật thì tổng luôn lớn hơn lưới nên chưa ai gặp.

## Viết lại

::: spoiler `src/lib/emojiSearch.ts`: chỉ mục có hậu tố, tìm ba tầng, gần đây, nạp danh mục
```ts /**
 * Tìm emoji theo từ đồng nghĩa, danh sách "dùng gần đây", và nạp danh mục vừa đủ một màn hình.
 *
 * - Chỉ mục: mỗi từ đồng nghĩa (viết thường) trỏ tới danh sách emoji. Khoá được gắn hậu tố `@@` để từ
 *   như `constructor` hay `__proto__` không đụng vào thuộc tính có sẵn của object thường.
 * - Tìm: dưới 3 ký tự thì chưa gợi ý. Từ khoá nào chứa chuỗi tìm thì gom emoji của nó, mỗi emoji (khoá
 *   là dãy code point) chỉ giữ từ khoá gặp đầu tiên. Xếp: khớp nguyên từ, rồi khớp đầu từ, rồi từ ngắn
 *   hơn. Lấy 8 kết quả.
 * - Bản gốc so "khớp nguyên từ" giữa chuỗi tìm và khoá còn nguyên hậu tố `@@`, nên tầng này không bao
 *   giờ đúng. Thứ tự vẫn không đổi, vì từ khớp nguyên luôn là khoá ngắn nhất trong các khoá khớp đầu từ.
 *   Lỗi thấy được là chuỗi tìm có `@` khớp vào chính hậu tố. `legacyKeys: true` giữ hành vi gốc.
 * - Gần đây: emoji vừa chọn lên đầu, bỏ bản trùng (so theo dãy code point), cắt theo giới hạn.
 * - Nạp danh mục: lần đầu chỉ đánh dấu đủ danh mục để lấp kín lưới cột × hàng; chọn danh mục nào thì
 *   thêm danh mục đó. Bản gốc lặp tới khi đếm đủ ô mà không dừng khi hết danh mục.
 *
 * Ý tưởng từ EmojiPickerStore của Facebook. Đây là bản viết lại.
 */

export type Codepoints = number[];
export interface EmojiEntry {
  codepoint: Codepoints;
  synonyms?: string[];
}
export interface Category {
  name: string;
  emoji: EmojiEntry[];
}

export const MIN_QUERY = 3;
export const MAX_SUGGESTIONS = 8;
const SUFFIX = '@@';

export const cpKey = (cp: Codepoints) => cp.join('_');
export const cpString = (cp: Codepoints) => String.fromCodePoint(...cp);

export type SynonymIndex = Record<string, Codepoints[]>;

export function buildIndex(categories: Category[]): SynonymIndex {
  const idx: SynonymIndex = {};
  for (const c of categories)
    for (const e of c.emoji)
      for (const s of e.synonyms ?? []) {
        const k = s.toLowerCase() + SUFFIX;
        (idx[k] ??= []).push(e.codepoint);
      }
  return idx;
}

export interface Suggestion {
  codepoint: Codepoints;
  keyword: string;
}

export function search(idx: SynonymIndex, query: string, opts: { legacyKeys?: boolean } = {}): Suggestion[] {
  const q = query.trim().toLowerCase();
  if (q.length < MIN_QUERY) return [];
  const hit: Record<string, string> = {};
  for (const key of Object.keys(idx)) {
    const word = opts.legacyKeys ? key : key.slice(0, -SUFFIX.length);
    if (!word.includes(q)) continue;
    for (const cp of idx[key]) {
      const k = cpKey(cp);
      if (!(k in hit)) hit[k] = word;
    }
  }
  const keys = Object.keys(hit);
  keys.sort((a, b) => {
    const wa = hit[a];
    const wb = hit[b];
    if (wa === q && wb !== q) return -1;
    if (wb === q && wa !== q) return 1;
    const pa = wa.indexOf(q) === 0;
    const pb = wb.indexOf(q) === 0;
    if (pa && !pb) return -1;
    if (pb && !pa) return 1;
    return wa.length - wb.length;
  });
  return keys.slice(0, MAX_SUGGESTIONS).map((k) => ({ codepoint: k.split('_').map(Number), keyword: hit[k] }));
}

export function pushRecent(recent: Codepoints[], cp: Codepoints, max: number): Codepoints[] {
  const k = cpKey(cp);
  return [cp, ...recent.filter((x) => cpKey(x) !== k)].slice(0, max);
}

/** Chỉ số danh mục cần nạp để lấp kín lưới; dừng khi hết danh mục (bản gốc thì không). */
export function initialCategories(categories: Category[], cols: number, rows: number): number[] {
  const out: number[] = [];
  let count = 0;
  for (let i = 0; i < categories.length && count <= cols * rows; i++) {
    out.push(i);
    count += categories[i].emoji.length;
  }
  return out;
}

export function selectCategory(loaded: number[], index: number): number[] {
  return loaded.includes(index) ? loaded : [...loaded, index];
}
```
:::

## Đi qua code

`buildIndex` giữ hậu tố `@@` như bản gốc và dùng `??=` để tạo mảng khi chưa có. Vì khoá luôn có hậu tố, `idx[k] ??= []` không bao giờ đụng prototype.

`search` cắt hậu tố trước khi so (`key.slice(0, -SUFFIX.length)`), nên cả ba tầng làm đúng và chuỗi có `@` không khớp vào hậu tố. Cờ `legacyKeys` giữ cách so trên khoá thô để demo và test so sánh. `hit` vẫn là object thường với khoá code point, giống bản gốc, nên thứ tự khi hoà cũng giống. `in` dùng được an toàn vì khoá là số hoặc số nối `_`, không trùng thuộc tính nào của prototype.

Hàm so sánh trả số âm, dương hoặc hiệu độ dài. `Array.prototype.sort` ổn định từ ES2019, nên khi hiệu bằng 0 thứ tự của `Object.keys` được giữ.

`pushRecent` là hàm thuần: lọc emoji trùng theo `cpKey`, đặt emoji mới lên đầu, cắt. `initialCategories` thêm điều kiện `i < categories.length` vào vòng lặp, nên hết danh mục thì dừng. `selectCategory` thêm chỉ số nếu chưa có.

## Tại sao không làm cách khác?

**Tìm theo tên Unicode chuẩn.** Tên chuẩn dài và kỹ thuật ("face with tears of joy"). Bảng từ đồng nghĩa (CLDR annotations có sẵn cho nhiều ngôn ngữ) gần với cách người dùng nghĩ: "lol", "haha", "cười".

**Trie hoặc chỉ mục tiền tố.** Nhanh hơn cho khớp đầu từ, nhưng ở đây cần cả khớp giữa từ ("cat" trong "smiley cat"). Với vài nghìn khoá, duyệt hết và `indexOf` mất dưới một mili giây; trie chỉ đáng khi số khoá lớn hơn nhiều. [#132](/blogs/facebook-local-typeahead-index) đọc chỉ mục ngược cho danh bạ, nơi số mục lớn hơn.

**Fuzzy search (Fuse.js).** Bắt được lỗi gõ ("smlie"), đổi lại kết quả khó đoán hơn và chậm hơn. Với từ khoá ngắn như emoji, khớp chuỗi con là đủ và dễ giải thích.

**`Map` thay object.** `Map` không có vấn đề prototype và giữ thứ tự chèn cho mọi khoá. Mã gốc dùng object có lẽ vì store dùng Immutable.js cho trạng thái chính và object thường cho chỉ mục tạm; `Map` là lựa chọn tốt hơn cho mã mới.

## Edge case và cạm bẫy

- **Chữ có dấu.** `toLowerCase` không bỏ dấu. Gõ "cuoi" không ra từ khoá "cười". Chuẩn hoá cả hai phía bằng `normalize('NFD').replace(/\p{Diacritic}/gu, '')` nếu từ khoá có tiếng Việt.
- **Locale khi đổi chữ thường.** `'I'.toLowerCase()` trong tiếng Thổ Nhĩ Kỳ khác với tiếng Anh nếu dùng `toLocaleLowerCase('tr')`. `toLowerCase()` không theo locale nên ổn định, nhưng không đúng cho mọi ngôn ngữ.
- **Emoji nhiều code point.** ❤️ là `[0x2764, 0xfe0f]`. Khoá `"10084_65039"` không phải số nguyên nên xếp sau emoji đơn khi hoà. Selector biến thể `FE0F` cũng làm hai emoji trông giống nhau có khoá khác nhau.
- **Danh sách gần đây trong storage.** Nếu lưu danh sách gần đây, nhớ rằng bộ emoji đổi theo phiên bản: emoji đã lưu có thể không còn trong danh mục mới.
- **Ít hơn 3 ký tự.** Một số ngôn ngữ (Trung, Nhật) có từ khoá một ký tự. Ngưỡng 3 ký tự chặn hẳn họ; ngưỡng nên theo số grapheme và theo ngôn ngữ.
- **Hậu tố trong dữ liệu.** Từ đồng nghĩa nào đó chứa `@@` sẽ phá giả định "hậu tố chỉ ở cuối". Không xảy ra với dữ liệu emoji, nhưng là lý do `Map` an toàn hơn.

## Dùng trong dự án

Ba ý mang theo được cho mọi ô tìm nhỏ trên dữ liệu tĩnh: biểu tượng, lệnh trong bảng lệnh, tên quốc gia.

1. Chỉ mục từ khoá trỏ tới danh sách mục, mỗi mục giữ từ khoá đầu tiên khớp.
2. Xếp theo khớp nguyên, khớp đầu, rồi độ dài.
3. Dùng `Map` hoặc `Object.create(null)`; nếu buộc dùng object thường thì gắn hậu tố và nhớ bỏ hậu tố ở mọi chỗ so.

```ts
const idx = buildIndex(await fetch('/emoji.json').then((r) => r.json()));
input.addEventListener('input', () => {
  const list = search(idx, input.value);
  render(list.map((s) => ({ char: cpString(s.codepoint), title: s.keyword })));
});
grid.addEventListener('click', (ev) => {
  const cp = (ev.target as HTMLElement).dataset.cp?.split('_').map(Number);
  if (cp) recent = pushRecent(recent, cp, 24);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, test } from 'vitest';
import { buildIndex, initialCategories, pushRecent, search, selectCategory, type Category } from './emojiSearch';

const cats: Category[] = [
  {
    name: 'a',
    emoji: [
      { codepoint: [1], synonyms: ['smile', 'happy'] },
      { codepoint: [2], synonyms: ['smiley cat', 'cat'] },
      { codepoint: [3], synonyms: ['big smile'] },
    ],
  },
  { name: 'b', emoji: [{ codepoint: [4], synonyms: ['constructor', 'crane'] }] },
  { name: 'c', emoji: [{ codepoint: [5], synonyms: ['cat'] }] },
];

describe('emojiSearch', () => {
  const idx = buildIndex(cats);

  test('từ như "constructor" không đụng thuộc tính của object', () => {
    expect(idx['constructor@@']).toEqual([[4]]);
    expect(search(idx, 'construct').map((s) => s.codepoint)).toEqual([[4]]);
  });

  test('dưới 3 ký tự thì chưa gợi ý', () => {
    expect(search(idx, 'sm')).toEqual([]);
  });

  test('xếp: nguyên từ, đầu từ, rồi từ ngắn', () => {
    expect(search(idx, 'smile').map((s) => s.keyword)).toEqual(['smile', 'smiley cat', 'big smile']);
  });

  test('mỗi emoji giữ từ khoá gặp đầu tiên', () => {
    expect(search(idx, 'cat').map((s) => [s.codepoint[0], s.keyword])).toEqual([
      [5, 'cat'],
      [2, 'smiley cat'],
    ]);
  });

  test('chế độ gốc: tầng nguyên từ chết nhưng thứ tự không đổi; "le@" khớp vào hậu tố', () => {
    for (const q of ['cat', 'smile']) {
      const cps = (o?: { legacyKeys?: boolean }) => search(idx, q, o).map((s) => s.codepoint[0]);
      expect(cps({ legacyKeys: true })).toEqual(cps());
    }
    expect(search(idx, 'le@', { legacyKeys: true }).length).toBeGreaterThan(0);
    expect(search(idx, 'le@')).toEqual([]);
  });

  test('gần đây: lên đầu, bỏ trùng, cắt', () => {
    let r = pushRecent([], [1], 2);
    r = pushRecent(r, [2], 2);
    r = pushRecent(r, [1], 2);
    expect(r).toEqual([[1], [2]]);
    expect(pushRecent(r, [3], 2)).toEqual([[3], [1]]);
  });

  test('nạp danh mục vừa đủ lưới và dừng khi hết', () => {
    expect(initialCategories(cats, 2, 1)).toEqual([0]);
    expect(initialCategories(cats, 10, 10)).toEqual([0, 1, 2]);
    expect(selectCategory([0], 2)).toEqual([0, 2]);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Unicode CLDR annotations** có từ khoá và tên ngắn cho mọi emoji theo nhiều ngôn ngữ, là nguồn từ đồng nghĩa tự nhiên.
- **emoji-mart** (bảng chọn emoji phổ biến) có chỉ mục tìm theo từ khoá và tên, xếp theo vị trí khớp, và nạp danh mục lười khi cuộn tới.
- **Fuse.js** cho tìm mờ có điểm số; **FlexSearch** cho chỉ mục toàn văn nhanh hơn khi dữ liệu lớn.
- **`Object.create(null)`** và **`Map`** là hai cách tránh khoá trùng prototype; quy tắc thứ tự khoá của object (số nguyên trước, tăng dần) có trong đặc tả ECMAScript từ ES2015.
- Trong series: [#55 tách cụm emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation), [#121 màu da và giới tính emoji](/blogs/facebook-emoji-skin-tone), [#132 chỉ mục ngược cho ô tìm bạn bè](/blogs/facebook-local-typeahead-index), [#100 typeahead không nhảy](/blogs/facebook-typeahead-stable-results).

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
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- **#253 Tìm emoji theo từ đồng nghĩa** (bài này)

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




