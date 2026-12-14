---
title: 'Học từ Facebook #135: Regex hashtag cho mọi hệ chữ, và một lời gọi fromCharCode làm lệch cả dải chữ Hán'
description: 'Facebook nhận diện hashtag bằng một regex ghép từ hàng trăm dải ký tự viết tay: Latin có dấu, Cyrillic, Ả Rập, Hangul, chữ Hán, chữ số của mười mấy hệ chữ. Quy tắc gọn: trước # không được là chữ, số, & hay /; sau # phải có ít nhất một chữ cái. Nhưng phần chữ Hán mở rộng được thêm bằng String.fromCharCode(0x2A700), hàm chỉ giữ 16 bit thấp, nên regex bỏ sót các chữ đó và lại nhận nhầm vùng Private Use. Bài này đi qua quy tắc, lỗi, và bản viết lại bằng \p{L} với cờ u.'
date: '2026-12-13T23:10'
series: facebook
seriesOrder: 135
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-hashtag-unicode-regex.png
tags: ['facebook', 'regex', 'unicode', 'i18n', 'javascript']
---

Hashtag trông đơn giản: một dấu `#` rồi một từ. Nhưng "từ" là gì khi người dùng viết bằng tiếng Việt, tiếng Hàn, tiếng Ả Rập, tiếng Hindi? Và khi nào `#` **không** mở đầu một hashtag: `C#`, `a#b`, mã HTML `&#39;`, đường dẫn `/trang/#muc`?

Code Facebook trả lời bằng bốn module nhỏ: `getHashtagRegexStringChars` liệt kê các dải ký tự, `getHashtagRegexString` ghép chúng thành mẫu, `getHashtagRegex` và `getHashtagRegexForTypeahead` tạo hai biến thể cho việc hiển thị và gợi ý khi gõ.

> [!TIP]
> **Tóm tắt**
> - **Trước `#`** là đầu chuỗi, hoặc một ký tự **không** phải chữ, số, gạch dưới, `&` hay `/`. Vì vậy `a#b`, `&#39;` và `/trang/#muc` không phải hashtag.
> - **Sau `#`** là chuỗi chữ/số/gạch dưới có **ít nhất một chữ cái**: `#2024` không phải tag, `#2024vn` thì phải.
> - **`#` toàn khổ** (`＃`, U+FF03) của bàn phím CJK cũng được nhận.
> - **"Chữ" là gì** được liệt kê tay: hàng trăm dải Unicode, kể cả dấu kết hợp (nên tiếng Việt gõ kiểu NFD vẫn khớp) và ZWNJ cho tiếng Ba Tư.
> - **Lỗi**: dải chữ Hán mở rộng (U+2A700 trở lên) được thêm bằng `String.fromCharCode`, hàm chỉ giữ **16 bit thấp**. Kết quả: các chữ đó không khớp, còn U+A700–U+B81F và U+F800–U+FA1F (có cả vùng Private Use) thì lọt vào.
> - **Viết lại**: `\p{L}\p{M}\p{Nd}` với cờ `u`, lookbehind thay cho nhóm "ăn" ký tự đứng trước.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/hashtags" title="Demo hashtags" loading="lazy" style="height: 820px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/hashtags" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/hashtags.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/hashtags.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

`getHashtagRegexStringChars` trả về ba chuỗi để đặt trong `[...]`:

- `alpha`: các dải chữ cái. Gồm khoảng hai trăm dải cho Latin (A-Z, Latin-1, Latin Extended, Latin Extended Additional nơi có `ạ ả ấ ầ`), Hy Lạp, Cyrillic, Armenia, Do Thái, Ả Rập, Syriac, Thaana, các hệ chữ Ấn Độ (Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam, Sinhala), Thái, Lào, Tây Tạng, Myanmar, Georgia, Hangul, Kana, chữ Hán. Thêm vào đó là các dấu kết hợp (U+0300–U+036F và tương đương ở từng hệ chữ).
- `alphanumeric`: `alpha` cộng chữ số của từng hệ chữ (0-9, chữ số Ả Rập-Ấn, Devanagari, Thái, toàn khổ...) và `_`.
- `hashChars`: `#` và `＃`.

`getHashtagRegexString` ghép thành:

```js
// rút gọn
"(^|$|[^&/" + alnum + "])([" + hash + "])([" + alnum + "]*[" + alpha + "][" + alnum + "]*)"
```

`getHashtagRegex` thêm cờ `ig`; `getHashtagRegexForTypeahead` thêm `$` vào cuối để hỏi "văn bản trước con trỏ có kết thúc bằng một hashtag đang gõ dở không". Composer dùng biến thể thứ hai để bật danh sách gợi ý.

`getHashtagMatches` duyệt bằng `exec` và tính vị trí bắt đầu là `match.index + match[1].length`: nhóm 1 là ký tự đứng trước `#` (hoặc chuỗi rỗng ở đầu dòng), bị "ăn" vào match nên phải cộng lại.

## Bên trong: vì sao chặn `&` và `/`

Ba ký tự đứng trước bị loại có lý do riêng:

- **Chữ và số**: `a#b`, `C#`, `issue#12` không phải hashtag. Đây là quy tắc chung của Twitter, Instagram, Facebook.
- **`&`**: văn bản đôi khi chứa mã HTML chưa giải, như `&#39;` (dấu nháy đơn) hay `&#x1F600;`. Không chặn thì `#39` bị bỏ vì toàn số, nhưng `&#x1F600` sẽ thành hashtag `#x1F600`.
- **`/`**: đường dẫn có fragment như `example.com/docs/#install`. URL thường đã được auto-link trước đó (xem [#73](/blogs/facebook-autolink-safe-truncate)), nhưng regex hashtag chạy trên văn bản thô thì không biết.

Nhánh `$` trong nhóm 1 là thừa: vị trí cuối chuỗi không thể có `#` theo sau.

## Bên trong: lỗi fromCharCode

Phần chữ Hán trong `alpha` kết thúc như sau (viết lại cho dễ đọc):

```js
const c = String.fromCharCode;
cjk = "..." + c(173824) + "-" + c(177983)    // muốn: U+2A700–U+2B73F (CJK Ext C)
            + c(177984) + "-" + c(178207)    // muốn: U+2B740–U+2B81F (CJK Ext D)
            + c(194560) + "-" + c(195103);   // muốn: U+2F800–U+2FA1F (CJK Compat. Supplement)
```

`String.fromCharCode` nhận **code unit** 16 bit, không phải code point. Đối số lớn hơn 0xFFFF bị cắt về 16 bit thấp: 0x2A700 thành 0xA700, 0x2F800 thành 0xF800. Chạy thử trong Node:

```js
String.fromCharCode(0x2A700).codePointAt(0).toString(16)   // "a700"
String.fromCodePoint(0x2A700).codePointAt(0).toString(16)  // "2a700"
```

Ba hệ quả, kiểm tra bằng cách chạy nguyên chuỗi ký tự của bản gốc:

1. **Chữ Hán ngoài BMP không khớp.** Ngay cả khi ghi đúng bằng `fromCodePoint`, một regex không có cờ `u` coi ký tự ngoài BMP là hai nửa surrogate, và lớp ký tự không chứa surrogate. `#𠀀字` (U+20000 đứng đầu) không ra hashtag nào; `#字𠀀` bị cắt còn `#字`.
2. **Lọt dải không định thêm.** Lớp ký tự nhận thêm U+A700–U+B81F: Latin Extended-D, Phags-pa, Saurashtra, Javanese, Cham... và một phần Hangul (vốn đã có).
3. **Lọt vùng Private Use.** U+F800–U+F8FF là ký tự tự định nghĩa. U+F8FF hiển thị thành logo Apple trên máy Apple. Với bản gốc, `#` theo sau đúng ký tự đó là một hashtag hợp lệ.

Hệ quả thứ ba ít gây hại, hệ quả thứ nhất thì người dùng thấy: tên người, địa danh dùng chữ Hán hiếm (phổ biến trong tên riêng tiếng Trung, tiếng Quảng Đông) không thành hashtag.

## Viết lại

::: spoiler `src/lib/hashtags.ts`: findHashtags, hashtagBeforeCaret, normalizeTag, bản tái hiện lỗi
```ts
/**
 * Tìm hashtag trong văn bản nhiều ngôn ngữ: "#xinchào", "#Đà_Nẵng",
 * "＃全角", nhưng không bắt "a#b", "&#39;" hay "/#mục".
 *
 * Viết lại từ ý tưởng của getHashtagRegexStringChars, getHashtagRegexString,
 * getHashtagMatches và getHashtagRegexForTypeahead trong code Facebook.
 * Bản gốc liệt kê tay hàng trăm dải ký tự; ở đây dùng Unicode property
 * escapes (\p{L}, \p{M}, \p{Nd}) với cờ `u`.
 */

/** Chữ cái + dấu kết hợp (để tiếng Việt gõ kiểu NFD vẫn khớp). */
const ALPHA = String.raw`\p{L}\p{M}`;
/** Chữ, số thập phân của mọi hệ chữ, gạch dưới và ZWNJ (cần cho tiếng Ba Tư). */
const ALNUM = String.raw`\p{L}\p{M}\p{Nd}_\u200c`;
/** Dấu # thường và # toàn khổ của bàn phím CJK. */
const HASH = String.raw`#\uFF03`;

/**
 * Quy tắc giống bản gốc:
 * - trước dấu # là đầu chuỗi hoặc một ký tự KHÔNG phải chữ/số, "&" hay "/";
 *   "&" để bỏ "&#39;", "/" để bỏ "trang/#mục", chữ/số để bỏ "a#b";
 * - sau # có ít nhất một chữ cái: "#2024" không phải hashtag, "#2024vn" thì phải.
 *
 * Bản gốc ăn luôn ký tự đứng trước vào nhóm 1 rồi cộng độ dài để tính vị trí;
 * ở đây dùng lookbehind nên không phải cộng trừ gì.
 */
const BODY = `[${ALNUM}]*[${ALPHA}][${ALNUM}]*`;
/**
 * Ký tự đứng trước, bỏ qua các dấu kết hợp ở cuối. Bản gốc (và cách viết
 * ngây thơ `(?<![&/${ALNUM}])`) coi dấu kết hợp là "chữ", mà FE0F (biến thể
 * hiển thị emoji) lại thuộc nhóm dấu, nên "👍\uFE0F#tag" không ra hashtag.
 * Ở đây chỉ chặn khi trước các dấu đó là chữ/số thật.
 */
const LETTER_NUM = String.raw`\p{L}\p{Nd}_\u200c`;
const PREFIX = `(?<![&/${LETTER_NUM}]\\p{M}*)`;

export function hashtagRegex(): RegExp {
  // Tạo mới mỗi lần: regex cờ g có lastIndex, dùng chung giữa các lời gọi rất dễ hỏng.
  return new RegExp(`${PREFIX}[${HASH}](${BODY})`, 'gu');
}

export interface HashtagMatch {
  /** Chuỗi như người dùng gõ, kể cả dấu #. */
  text: string;
  /** Phần sau dấu #. */
  tag: string;
  /** Vị trí theo đơn vị UTF-16 (dùng cho slice/selection của DOM). */
  start: number;
  end: number;
  /** Vị trí theo code point (dùng khi server đếm theo code point). */
  cpStart: number;
  cpEnd: number;
}

const cpLength = (s: string) => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};

export function findHashtags(text: string): HashtagMatch[] {
  const out: HashtagMatch[] = [];
  let cpCursor = 0;
  let u16Cursor = 0;
  for (const m of text.matchAll(hashtagRegex())) {
    const start = m.index!;
    const end = start + m[0].length;
    cpCursor += cpLength(text.slice(u16Cursor, start));
    const cpStart = cpCursor;
    const cpEnd = cpStart + cpLength(m[0]);
    cpCursor = cpEnd;
    u16Cursor = end;
    out.push({ text: m[0], tag: m[1], start, end, cpStart, cpEnd });
  }
  return out;
}

/**
 * Dạng so sánh: chuẩn hoá NFC (macOS gõ tiếng Việt ra NFD) rồi viết thường.
 * "#ĐàNẵng" và "#đànẵng" là một tag.
 */
export function normalizeTag(tag: string): string {
  return tag.replace(/^[#\uFF03]/, '').normalize('NFC').toLowerCase();
}

/**
 * Cho typeahead: phần văn bản trước con trỏ có kết thúc bằng một hashtag
 * đang gõ dở không? Bản gốc lấy cùng chuỗi regex rồi thêm "$".
 * Trả về tag (không có #) hoặc null.
 */
export function hashtagBeforeCaret(textBeforeCaret: string): string | null {
  const m = new RegExp(`${PREFIX}[${HASH}](${BODY})$`, 'u').exec(textBeforeCaret);
  return m ? m[1] : null;
}

/**
 * Tái hiện lỗi của bản gốc ở phần chữ Hán mở rộng, để demo và test so sánh.
 *
 * Bản gốc viết `String.fromCharCode(173824) + "-" + String.fromCharCode(177983)`
 * với ý định thêm khối CJK Extension B/C/D (U+2A700–U+2B81F) và CJK
 * Compatibility Supplement (U+2F800–U+2FA1F). Nhưng fromCharCode chỉ giữ
 * 16 bit thấp: 0x2A700 thành 0xA700, 0x2F800 thành 0xF800. Kết quả:
 * - các dải mong muốn không có trong regex (và không có cờ `u` thì một
 *   ký tự ngoài BMP vốn là hai nửa surrogate, không lọt vào lớp ký tự);
 * - thay vào đó lớp ký tự nhận thêm U+A700–U+B81F và U+F800–U+FA1F, gồm
 *   cả vùng Private Use (U+F800–U+F8FF).
 */
export function legacyCjkHashtagRegex(): RegExp {
  const c = String.fromCharCode;
  const cjk = '\u30a1-\u30fa\u3041-\u3096\u3400-\u4dbf\u4e00-\u9fff' + c(173824) + '-' + c(177983) + c(177984) + '-' + c(178207) + c(194560) + '-' + c(195103);
  // Chỉ giữ phần Latin, dấu kết hợp, Hangul và CJK của bản gốc; đủ để thấy lỗi.
  const alpha = 'A-Za-z\u00c0-\u00ff\u0100-\u024f\u0300-\u036f\u1e00-\u1eff\uac00-\ud7af' + cjk;
  const alnum = alpha + '0-9_';
  return new RegExp(`(^|[^&/${alnum}])([#\\uFF03])([${alnum}]*[${alpha}][${alnum}]*)`, 'g');
}

export function legacyFindHashtags(text: string): string[] {
  return [...text.matchAll(legacyCjkHashtagRegex())].map((m) => m[2] + m[3]);
}
```
:::

## Đi qua code

- **`\p{L}\p{M}`** thay cho danh sách tay: mọi chữ cái và dấu kết hợp của Unicode, kể cả ngoài BMP, miễn là có cờ `u`. **`\p{Nd}`** là chữ số thập phân của mọi hệ chữ.
- **Lookbehind** `(?<![&/chữ số]\p{M}*)` thay cho nhóm 1 "ăn" ký tự trước. `match.index` là vị trí của `#` luôn, không phải cộng trừ. Phần `\p{M}*` bỏ qua các dấu kết hợp đứng ngay trước `#` để nhìn vào ký tự gốc (lý do ở mục Edge case). Lookbehind có trong mọi trình duyệt lớn từ Safari 16.4 (2023).
- **`findHashtags`** trả vị trí theo cả UTF-16 (cho `slice`, `setSelectionRange`) lẫn code point (khi server đếm theo code point, xem [#99](/blogs/facebook-codepoint-offset-bugs)).
- **Regex tạo mới mỗi lần.** Bản gốc giữ một regex cờ `g` ở cấp module cho `getHashtagMatches`. Vòng `while (exec)` luôn chạy tới khi trả `null` nên `lastIndex` về 0, nhưng chỉ cần một `break` sớm là lần gọi sau bắt đầu giữa chuỗi.
- **`normalizeTag`** gộp các cách viết của cùng một tag: NFC (macOS gõ tiếng Việt ra NFD), chữ thường, bỏ dấu `#`.
- **`legacyCjkHashtagRegex`** tái hiện phần Latin, Hangul và chữ Hán của bản gốc, kể cả lỗi, để demo và test so sánh.

## Tại sao không làm cách khác?

**Chỉ dùng `\w`.** `\w` là `[A-Za-z0-9_]`, kể cả khi có cờ `u`. `#ĐàLạt` thành `#` không khớp gì, `#xinchào` thành `#xinch`. Đây là lỗi kinh điển của các regex hashtag tự viết, và cũng là lỗi của regex mention trong [#116](/blogs/facebook-mention-strategies).

**Liệt kê tay như bản gốc.** Code viết trước khi `\p{...}` có mặt trong trình duyệt (Chrome 64, Firefox 78, Safari 11.1). Danh sách tay đóng băng ở một phiên bản Unicode; mỗi lần Unicode thêm chữ mới, danh sách cũ không biết. `\p{L}` đi theo dữ liệu Unicode của engine.

**Tách từ bằng `Intl.Segmenter`.** Segmenter cho ranh giới từ đúng hơn với tiếng Thái hay tiếng Nhật (không có dấu cách), nhưng hashtag không theo ranh giới từ: `#ĐàLạt2024` là một tag dù gồm ba "từ". Regex với tập ký tự cho phép là mô hình đúng.

**Cho phép mọi ký tự trừ dấu cách.** Một số nền tảng làm vậy, và `#xin-chào!` thành một tag kèm dấu chấm than. Danh sách ký tự cho phép giữ được dấu câu ở ngoài.

## Edge case và cạm bẫy

- **Emoji.** `\p{L}` không gồm emoji, nên `#😀` không phải tag, giống bản gốc. Instagram cho phép emoji trong hashtag; nếu muốn, thêm `\p{Extended_Pictographic}` và nhớ xử lý ZWJ, FE0F (xem [#121](/blogs/facebook-emoji-skin-tone)).
- **Hai tag dính nhau.** `#abc#def` chỉ ra `#abc`, vì `#def` đứng sau chữ `c`. Giống Twitter; nếu muốn tách, bỏ chữ cái khỏi lookbehind.
- **Gạch dưới ở đầu.** `#_` không phải tag (không có chữ cái), `#_vn` thì phải.
- **Chữ số không phải Latin.** `#٢٠٢٤` (chữ số Ả Rập-Ấn) toàn số nên không phải tag, đúng với quy tắc "ít nhất một chữ cái".
- **NFD không đổi độ dài như bạn nghĩ.** `chào` kiểu NFD dài 5 code unit, kiểu NFC dài 4. Vị trí trả về là vị trí trong chuỗi gốc; đừng chuẩn hoá chuỗi rồi dùng vị trí đó trên chuỗi chưa chuẩn hoá.
- **Emoji có FE0F đứng ngay trước `#`.** FE0F (chọn kiểu hiển thị emoji) thuộc nhóm dấu kết hợp, và bản gốc xếp U+FE00–U+FE0F vào nhóm "chữ/số". Kết quả: `👍#tag` ra hashtag nhưng `👍️#tag` (có FE0F, cách nhiều bàn phím chèn emoji) thì không. Viết ngây thơ `(?<![&/\p{L}\p{M}...])` cũng mắc đúng lỗi này; bản viết lại bỏ qua dấu kết hợp rồi mới xét ký tự đứng trước.

## Dùng trong dự án

```tsx
import { findHashtags, hashtagBeforeCaret, normalizeTag } from './hashtags';

function renderWithTags(text: string) {
  const out: React.ReactNode[] = [];
  let cur = 0;
  for (const m of findHashtags(text)) {
    out.push(text.slice(cur, m.start));
    out.push(<a key={m.start} href={`/hashtag/${encodeURIComponent(normalizeTag(m.tag))}`}>{m.text}</a>);
    cur = m.end;
  }
  out.push(text.slice(cur));
  return out;
}

// Composer: bật gợi ý khi người dùng đang gõ dở một tag
textarea.addEventListener('input', () => {
  const partial = hashtagBeforeCaret(textarea.value.slice(0, textarea.selectionStart));
  partial ? suggest.open(partial) : suggest.close();
});
```

Server nên chạy cùng quy tắc (Unicode property escapes có trong PCRE2, Java, .NET, Python với gói `regex`) để tag người dùng thấy được tô màu cũng là tag tìm kiếm được.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { findHashtags, hashtagBeforeCaret, legacyFindHashtags, normalizeTag } from './hashtags';

const tags = (s: string) => findHashtags(s).map((m) => m.text);

describe('hashtag', () => {
  it('nhận tiếng Việt, bỏ tag toàn số', () => {
    expect(tags('#xinchào #Đà_Nẵng #2024 #2024vn')).toEqual(['#xinchào', '#Đà_Nẵng', '#2024vn']);
  });

  it('không bắt a#b, mã HTML và fragment URL', () => {
    expect(tags('a#b &#39; x/#y')).toEqual([]);
  });

  it('chữ Hán ngoài BMP: bản viết lại khớp, bản gốc thì không', () => {
    expect(tags('#𠀀字')).toEqual(['#𠀀字']);
    expect(legacyFindHashtags('#𠀀字')).toEqual([]);
    expect(legacyFindHashtags('#字𠀀')).toEqual(['#字']);
  });

  it('vị trí theo UTF-16 và theo code point', () => {
    const [m] = findHashtags('😀 #ok');
    expect([m.start, m.end, m.cpStart, m.cpEnd]).toEqual([3, 6, 2, 5]);
  });

  it('gợi ý khi gõ và gộp tag', () => {
    expect(hashtagBeforeCaret('đi chơi #Hà_Nộ')).toBe('Hà_Nộ');
    expect(hashtagBeforeCaret('a#b')).toBeNull();
    expect(normalizeTag('#Cha\u0300o')).toBe(normalizeTag('#chào'));
  });

  it('FE0F trước dấu # không chặn tag', () => {
    expect(tags('👍\uFE0F#tag')).toEqual(['#tag']);
    expect(tags('a\u0301#b')).toEqual([]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`twitter-text`** là thư viện mã nguồn mở của Twitter cho đúng bài toán này, có bộ test dùng chung cho nhiều ngôn ngữ. Regex hashtag của nó cùng ý tưởng: chặn `&` đứng trước, nhận `＃` toàn khổ, yêu cầu ít nhất một chữ cái.
- **Unicode property escapes** (`\p{L}`, `\p{Script=Han}`, `\p{Nd}`) có từ ES2018. **Cờ `v`** (ES2024) cho phép phép trừ lớp ký tự, ví dụ `[\p{L}--\p{Script=Latin}]`.
- **`String.fromCodePoint`** (ES2015) là hàm đúng cho code point; `fromCharCode` chỉ dành cho code unit.
- **UAX #31** (Unicode Identifier and Pattern Syntax) định nghĩa "ký tự có thể bắt đầu và nằm trong định danh", là nền tảng hợp lý cho hashtag nếu muốn theo chuẩn.
- Trong series: [#73](/blogs/facebook-autolink-safe-truncate) (auto-link URL), [#99](/blogs/facebook-codepoint-offset-bugs) (offset code point và UTF-16), [#116](/blogs/facebook-mention-strategies) (mention và regex chỉ hiểu A-Z).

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
- **#135 Regex hashtag cho mọi hệ chữ** (bài này)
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




