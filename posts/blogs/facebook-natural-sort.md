---
title: 'Học từ Facebook #126: Sắp xếp tự nhiên, "Ad 2" đứng trước "Ad 10"'
description: 'Ads Manager sắp tên chiến dịch và nhóm quảng cáo bằng naturalComparator: cắt chuỗi thành đoạn số và đoạn chữ rồi so từng cặp. Bài này đi qua 40 dòng đó, bốn lỗi nhỏ của nó (cache không bao giờ xoá và khoá có thể trùng, parseInt mất chính xác, hoa thường thắng cả con số), rồi viết lại và so với Intl.Collator numeric.'
date: '2026-12-13T21:40'
series: facebook
seriesOrder: 126
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-natural-sort.png
tags: ['facebook', 'sorting', 'intl', 'strings', 'memoization']
---

Sắp `['Ad 10', 'Ad 2', 'Ad 1']` bằng `sort()` mặc định cho ra `Ad 1, Ad 10, Ad 2`. Máy so từng ký tự: `'1' < '2'`, nên "Ad 10" đứng trước "Ad 2". Người đọc thì thấy ngay đó là sai. Người chạy quảng cáo đặt tên kiểu "Ad 1", "Ad 2", …, "Ad 37" là chuyện thường ngày, và một danh sách sắp theo ký tự trộn lẫn chúng thành một mớ khó tìm.

Ads Manager có một hàm nhỏ cho việc này, `naturalComparator`. Kho dữ liệu chiến dịch (`AdsCampaignLiveListStore`), nhóm quảng cáo (`AdsAdgroupLiveListStore`) và danh sách nhãn trong bộ lọc (`getFilterFieldLabelConfig`) đều dùng nó để sắp theo tên. Ý tưởng đơn giản và đáng biết; cách cài đặt thì có vài cái bẫy đáng học hơn.

> [!TIP]
> **Tóm tắt**
> - **Cắt chuỗi** thành các đoạn liền nhau toàn chữ số hoặc toàn không phải chữ số: `"Ad 10 v2"` → `["Ad ", "10", " v", "2"]`.
> - **So từng cặp đoạn**: cả hai là số thì so giá trị, còn lại so chữ. Đoạn đầu tiên khác nhau quyết định kết quả.
> - **Bản gốc** so số bằng `parseInt` (sai với dãy số dài hơn 15 chữ số), so chữ bằng `localeCompare` (chữ thường "ad 3" vượt cả "Ad 1"), và bọc trong một bộ nhớ đệm không bao giờ xoá với khoá ghép chuỗi có thể trùng.
> - **Bản viết lại** so dãy số như chuỗi (bỏ số 0 đầu, so độ dài rồi so từng chữ), so chữ không phân biệt hoa thường, phân định hoà để thứ tự ổn định, và không cache.
> - **Ngày nay** `new Intl.Collator(locale, { numeric: true })` làm được gần như tất cả, nhanh hơn, và đúng với tiếng Việt.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/natural-sort" title="Demo natural-sort" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/natural-sort" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/naturalSort.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/naturalSort.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Module nằm trong `120.js`. Viết lại với tên dễ đọc:

```js
const isDigit = (code) => code >= 48 && code <= 57; // '0'..'9'

function chunkify(s) {
  const chunks = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    if (cur.length && isDigit(cur.charCodeAt(0)) !== isDigit(s.charCodeAt(i))) {
      chunks.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

const naturalComparator = memoizeWithArgs(
  (a, b) => {
    if (!a && !b) return 0;
    if (!a) return 1;   // chuỗi rỗng, null, undefined xuống cuối
    if (!b) return -1;
    const x = chunkify(a), y = chunkify(b);
    let i = 0;
    while (i < x.length && i < y.length) {
      const bothDigits = isDigit(x[i].charCodeAt(0)) && isDigit(y[i].charCodeAt(0));
      const r = bothDigits ? parseInt(x[i], 10) - parseInt(y[i], 10) : x[i].localeCompare(y[i]);
      if (r !== 0) return r;
      i++;
    }
    if (i === x.length && i === y.length) return 0;
    return i === x.length ? -1 : 1;   // chuỗi hết đoạn trước thì đứng trước
  },
  (a, b) => '"' + (a || '') + '"."' + (b || '') + '"',
);
```

Phía dùng thì gọn:

```js
compare(a, b) { return naturalComparator(a, b); }          // trong store chiến dịch, nhóm quảng cáo
labels.sort((a, b) => naturalComparator(a.name, b.name));  // nhãn trong bộ lọc
```

## Bên trong: cắt đoạn và so đoạn

Thuật toán chỉ có hai bước, và cả hai đều quen thuộc với ai từng sắp tên file.

**Cắt.** Duyệt từng ký tự, ghép vào đoạn hiện tại khi cùng loại (cùng là chữ số hoặc cùng không phải), đóng đoạn khi đổi loại. "Ad 1.10" thành `["Ad ", "1", ".", "10"]`. Dấu chấm là một đoạn chữ riêng, nên "1.9" và "1.10" được so như số phiên bản: `1 = 1`, `"." = "."`, `9 < 10`, vậy "Ad 1.9" đứng trước "Ad 1.10". Với số phiên bản, đó là đúng.

**So.** Đoạn ở cùng vị trí được so với nhau. Đoạn số so theo giá trị, nên "2" < "10". Đoạn chữ so theo `localeCompare`. Đoạn đầu tiên khác nhau quyết định; nếu mọi đoạn bằng nhau mà một chuỗi hết trước, chuỗi đó đứng trước ("Ad 2" trước "Ad 2b").

Một điểm tinh tế: nếu một chuỗi bắt đầu bằng số và chuỗi kia bằng chữ, đoạn đầu được so bằng `localeCompare`, và trong hầu hết locale chữ số đứng trước chữ cái. Kết quả hợp lý mà không cần nhánh riêng.

## Bên trong: bốn cái bẫy

Chạy bản gốc (mô phỏng trong demo, cột "Như bản gốc") trên một danh sách thực tế cho thấy bốn chỗ lệch.

**1. Hoa thường thắng cả con số.** `"ad".localeCompare("Ad")` trả về `-1` trong ICU, vì ở mức so sánh thứ ba, chữ thường đứng trước chữ hoa. Đoạn chữ "ad " khác "Ad " nên quyết định luôn: "ad 3" đứng đầu danh sách, trước cả "Ad 1". Người đặt tên không cố ý viết thường; họ chỉ gõ nhanh.

Vấn đề không nằm ở `localeCompare` mà ở chỗ dùng nó cho **từng đoạn**. So cả chuỗi thì khác biệt hoa thường chỉ là yếu tố phân định cuối cùng; so từng đoạn thì nó thành yếu tố quyết định ngay ở đoạn đầu, trước khi kịp xét con số.

**2. `parseInt` mất chính xác.** `parseInt("9007199254740993")` trả về `9007199254740992`, vì số đó vượt `Number.MAX_SAFE_INTEGER`. Hai mã đơn hàng khác nhau bị coi là bằng nhau, và thứ tự của chúng tuỳ vào thứ tự đầu vào. Với dãy số dài hơn nữa (mã vận đơn, ID 19 chữ số), phép trừ còn cho ra số sai dấu khi hai giá trị làm tròn về cùng một số.

**3. "02" bằng "2", và chuỗi rỗng là "thiếu".** `parseInt("02") - parseInt("2")` bằng 0. Nếu đó là đoạn cuối, hàm trả về 0 và hai tên "Ad 02", "Ad 2" coi như trùng: vị trí của chúng phụ thuộc vào thứ tự ban đầu. `Array.prototype.sort` ổn định từ ES2019 nên không hỗn loạn, nhưng sắp lại sau khi thêm một phần tử có thể đảo chúng. Còn `!a` thì gộp chung `""`, `null`, `undefined`: tên rỗng luôn xuống cuối, kể cả khi bạn muốn nó lên đầu.

**4. Bộ nhớ đệm.** Hàm được bọc trong `memoizeWithArgs`: mỗi cặp `(a, b)` được tính một lần và lưu vào một object với khoá `'"a"."b"'`. Có hai chuyện.

- **Không bao giờ xoá.** Cache là biến cấp module, sống suốt phiên. Sắp n tên tạo khoảng n·log₂n cặp. Demo sắp 2000 tên "Campaign N" và thấy khoảng 18.500 cặp trong cache sau lần đầu; mỗi lần danh sách đổi một phần, cache phình thêm. Người dùng Ads Manager mở tab cả ngày.
- **Khoá có thể trùng.** Ghép bằng dấu `"."` không có escape, nên `('b"."a', 'c')` và `('b', 'a"."c')` cho cùng khoá `"b"."a"."c"`. So cặp đầu xong, cặp sau nhận lại kết quả của cặp đầu: `-1`, trong khi đúng ra là `1`. Tên chiến dịch chứa dấu ngoặc kép và dấu chấm liền nhau thì hiếm, nhưng không phải là không thể.

Và cache này còn không chắc đã giúp gì. Một lần sắp gần như không so lại cùng một cặp; lợi ích chỉ đến khi sắp lại cùng danh sách. Trong khi đó, mỗi lần gọi phải ghép một chuỗi khoá dài bằng tổng hai tên rồi tra bảng băm, chi phí tương đương việc so trực tiếp.

## Viết lại

::: spoiler `src/lib/naturalSort.ts`: chunkify, compareDigitRuns, naturalCompare

```ts title=src/lib/naturalSort.ts
export type Chunk = { digits: boolean; text: string };
const isDigit = (c: number) => c >= 48 && c <= 57;

export function chunkify(s: string): Chunk[] {
  const out: Chunk[] = [];
  let start = 0;
  for (let i = 1; i <= s.length; i++) {
    if (i === s.length || isDigit(s.charCodeAt(i)) !== isDigit(s.charCodeAt(start))) {
      out.push({ digits: isDigit(s.charCodeAt(start)), text: s.slice(start, i) });
      start = i;
    }
  }
  return out;
}

/** So hai dãy chữ số không qua Number: bỏ số 0 đầu, so độ dài, rồi so từng chữ. */
export function compareDigitRuns(a: string, b: string): number {
  const x = a.replace(/^0+(?=\d)/, '');
  const y = b.replace(/^0+(?=\d)/, '');
  if (x.length !== y.length) return x.length - y.length;
  return x < y ? -1 : x > y ? 1 : 0;
}

let baseCollator: Intl.Collator | null = null;
const baseCompare = (x: string, y: string) =>
  (baseCollator ??= new Intl.Collator(undefined, { sensitivity: 'base' })).compare(x, y);

export function naturalCompare(a: string, b: string, opts: { compareText?: (a: string, b: string) => number } = {}): number {
  const cmpText = opts.compareText ?? baseCompare;
  const ca = chunkify(a);
  const cb = chunkify(b);
  const n = Math.min(ca.length, cb.length);
  for (let i = 0; i < n; i++) {
    const p = ca[i], q = cb[i];
    const r = p.digits && q.digits ? compareDigitRuns(p.text, q.text) : cmpText(p.text, q.text);
    if (r !== 0) return r;
  }
  if (ca.length !== cb.length) return ca.length - cb.length;
  const full = a.localeCompare(b);           // "007" và "7", "Ad" và "ad": phân định
  if (full !== 0) return full;
  return a < b ? -1 : a > b ? 1 : 0;          // cuối cùng: theo mã ký tự
}

export function collatorCompare(locale?: string) {
  const c = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return (a: string, b: string) => c.compare(a, b);
}
```

:::

## Đi qua code

1. **`chunkify` trả về cả cờ `digits`**, nên vòng so không phải kiểm tra lại ký tự đầu của mỗi đoạn. Dùng `slice` thay cho ghép chuỗi từng ký tự.
2. **`compareDigitRuns` không chuyển sang số.** Bỏ số 0 đầu (giữ lại một chữ số nếu toàn số 0), dãy dài hơn thì lớn hơn, cùng độ dài thì so chuỗi: với chữ số ASCII, so chuỗi trùng với so giá trị. Đúng với dãy dài bao nhiêu cũng được, không cần `BigInt`.
3. **Phần chữ so ở mức `base`**: bỏ qua hoa thường và dấu. "ad 3" và "Ad 3" có đoạn chữ bằng nhau, nên con số được xét.
4. **Phân định hoà ở cuối.** Khi mọi đoạn bằng nhau theo nghĩa tự nhiên ("Ad 02" và "Ad 2", "ad 3" và "Ad 3"), so cả chuỗi bằng `localeCompare`, rồi theo mã ký tự. Hàm chỉ trả về 0 khi hai chuỗi giống hệt, nên thứ tự không phụ thuộc vào đầu vào.
5. **Chuỗi rỗng là chuỗi rỗng**: không có đoạn nào, nên đứng trước mọi chuỗi khác. Muốn đẩy xuống cuối thì làm ở chỗ gọi, nơi biết rõ ý định.
6. **Không cache.** Một lần so tốn vài chục phép so ký tự. Nếu sắp lại thường xuyên một danh sách lớn, cache **khoá sắp** cho từng phần tử (kiểu Schwartzian transform), không cache từng cặp.

Chạy trên danh sách mặc định của demo:

| Cách sắp | Kết quả (rút gọn) |
| --- | --- |
| `sort()` | Ad 02, Ad 1, Ad 1.10, Ad 1.9, Ad 10, Ad 2, … ad 3, Đơn … |
| Như bản gốc | **ad 3**, Ad 1, Ad 1.9, Ad 1.10, Ad 2, Ad 02, Ad 2b, Ad 10, … Đơn …993, Đơn …992 |
| Bản viết lại | Ad 1, Ad 1.9, Ad 1.10, Ad 02, Ad 2, Ad 2b, ad 3, Ad 10, … Đơn …992, Đơn …993 |
| `Intl.Collator('vi', {numeric})` | Ad 1, Ad 1.9, Ad 1.10, Ad 2, Ad 02, Ad 2b, ad 3, Ad 10, … Đơn …992, Đơn …993 |

`sort()` mặc định còn đẩy "Đơn" xuống sau mọi thứ vì "Đ" (U+0110) có mã lớn hơn mọi chữ Latin cơ bản. Collator đặt "Đ" ngay sau "D" như từ điển tiếng Việt.

## Tại sao không làm cách khác?

**`Intl.Collator` với `numeric: true`.** Đây là câu trả lời đúng cho hầu hết dự án hôm nay: một dòng, chạy bằng mã native, hiểu thứ tự từng ngôn ngữ, hiểu chữ số ngoài ASCII (chữ số Ả Rập-Ấn, chữ số toàn chiều rộng). Tạo collator một lần rồi dùng lại, vì khởi tạo mới là phần tốn. Bản gốc ra đời khi Intl chưa có mặt ở mọi trình duyệt Facebook phải hỗ trợ.

Thứ collator không cho bạn kiểm soát: nó coi "Ad 02" và "Ad 2" là bằng nhau (trả về 0), và quy tắc của nó có thể khác nhau giữa các phiên bản ICU. Nếu cần thứ tự giống hệt nhau giữa client và server (ví dụ phân trang theo tên), một hàm tự viết cho kết quả xác định hơn.

**`localeCompare(b, undefined, { numeric: true })`.** Cùng engine với Collator, nhưng mỗi lần gọi phải tạo lại cấu hình bên trong. Với danh sách vài nghìn phần tử, chậm hơn rõ rệt.

**Đệm số bằng số 0** (biến "Ad 2" thành "Ad 0000000002" rồi sắp chuỗi). Nhanh và dễ đưa vào cơ sở dữ liệu làm cột sắp xếp, nhưng phải chọn trước độ dài tối đa, và lẫn lộn khi tên có số 0 đầu sẵn.

**Sắp ở server.** Nếu dữ liệu phân trang, server phải sắp theo cùng quy tắc, nếu không trang 2 sẽ không nối tiếp trang 1. PostgreSQL có collation ICU với `kn` (numeric) cho mục đích này.

## Edge case và cạm bẫy

- **Số thập phân.** "1.10" và "1.9" được so như số phiên bản (10 > 9), nên 1.10 đứng sau. Nếu đó là giá tiền, 1,10 phải đứng trước 1,9. Sắp tự nhiên không biết ngữ cảnh; với cột số, sắp theo giá trị số.
- **Số âm.** "-5" bị cắt thành `["-", "5"]`: dấu trừ chỉ là một đoạn chữ. "-5" và "-10" được sắp như 5 và 10.
- **Dấu cách.** "Ad 2" và "Ad  2" (hai dấu cách) có đoạn chữ khác nhau. Collator ở mức `base` không bỏ qua khoảng trắng; chuẩn hoá trước nếu cần.
- **Chữ số ngoài ASCII.** `isDigit` chỉ nhận '0'–'9', nên "٢" (chữ số 2 Ả Rập-Ấn) bị coi là chữ. Collator thì hiểu.
- **Tổ hợp dấu.** "Tết" có thể được gõ dưới dạng dựng sẵn (NFC) hoặc chữ gốc cộng dấu (NFD). Collator coi hai dạng là bằng nhau; so mã ký tự thì không. Xem [#25](/blogs/facebook-search-diacritics-tokenize) về chuẩn hoá dấu trước khi so.
- **Hàm so phải nhất quán.** `sort` đòi `compare(a, b)` và `compare(b, a)` trái dấu, và có tính bắc cầu. Cache trùng khoá của bản gốc phá điều này: kết quả của một cặp phụ thuộc vào cặp nào được so trước.

## Dùng trong dự án

```ts
// Đa số trường hợp: một collator dùng chung
const byName = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
campaigns.sort((a, b) => byName.compare(a.name, b.name));

// Cần thứ tự xác định, không phụ thuộc ICU, hoặc ID rất dài
import { naturalCompare } from './naturalSort';
orders.sort((a, b) => naturalCompare(a.code, b.code));
```

Bảng có cột sắp xếp: chỉ áp dụng sắp tự nhiên cho cột văn bản. Cột số và ngày sắp theo giá trị.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { compareDigitRuns, legacyCompare, memoizeLikeLegacy, naturalCompare } from './naturalSort';

describe('natural sort', () => {
  it('số trong tên so theo giá trị', () => {
    expect(['Ad 10', 'Ad 2', 'Ad 1'].sort(naturalCompare)).toEqual(['Ad 1', 'Ad 2', 'Ad 10']);
  });

  it('hoa thường không thắng con số', () => {
    expect(['ad 3', 'Ad 1'].sort(naturalCompare)).toEqual(['Ad 1', 'ad 3']);
    expect(legacyCompare('ad 3', 'Ad 1')).toBeLessThan(0); // bản gốc
  });

  it('dãy số dài không mất chính xác', () => {
    expect(compareDigitRuns('9007199254740993', '9007199254740992')).toBe(1);
    expect(legacyCompare('Đơn 9007199254740993', 'Đơn 9007199254740992')).toBe(0);
  });

  it('chỉ trả về 0 khi giống hệt', () => {
    expect(naturalCompare('Ad 02', 'Ad 2')).not.toBe(0);
    expect(naturalCompare('Ad 2', 'Ad 2')).toBe(0);
  });

  it('khoá cache của bản gốc có thể trùng', () => {
    const m = memoizeLikeLegacy(legacyCompare);
    m('b"."a', 'c');
    expect(m('b', 'a"."c')).not.toBe(legacyCompare('b', 'a"."c'));
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Intl.Collator({ numeric: true })`**: chuẩn ECMA-402, có ở mọi trình duyệt hiện đại và Node. Lựa chọn mặc định.
- **`natural-compare`, `natural-orderby`** (npm): bản JavaScript thuần, có tuỳ chọn cho số thập phân, ngày tháng, số âm. `natural-orderby` nhận diện cả số thực và phiên bản semver.
- **`ls -v`, `sort -V`** (GNU coreutils): "version sort", cùng ý tưởng cắt đoạn số và chữ, áp dụng cho tên file.
- **Windows Explorer** dùng `StrCmpLogicalW` để sắp tên file theo kiểu tự nhiên từ Windows XP; macOS Finder cũng vậy. Người dùng đã quen với thứ tự này từ trình quản lý file, nên họ chờ đợi nó trong ứng dụng web.
- **ICU collation với `kn`** (numeric ordering), có trong PostgreSQL (`CREATE COLLATION ... (provider = icu, locale = 'vi-u-kn')`) để server sắp cùng quy tắc với client.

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
- **#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10** (bài này)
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




