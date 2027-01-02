---
title: 'Học từ Telegram #85: Tìm link trong tin nhắn: bắt đầu từ dấu chấm'
description: 'Một regex tìm link trông vô hại sẽ thử lại ở từng chữ cái, và đứng máy một giây rưỡi trước 50.000 chữ a. TDLib nhảy thẳng tới dấu chấm rồi mới nhìn sang hai bên. Viết lại bằng TypeScript, kèm số đo.'
date: '2027-01-02T01:11'
series: telegram
seriesOrder: 85
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-link-scan.png
tags: ['telegram', 'performance', 'regex', 'text', 'algorithms']
---

Mỗi tin nhắn hiện ra đều phải quét xem có link không. Ai cũng bắt đầu bằng một regex như thế này:

```ts
/(?:https?:\/\/)?(?:[\w-]+\.)+(?:com|org|net|vn)…/gi
```

Nó đúng, và với tin nhắn thường thì đủ nhanh. Giờ dán vào một chuỗi dài không có dấu cách: một khoá mã hoá, một ảnh base64, hay 50.000 chữ `a`. Trang đứng **một giây rưỡi**.

Lý do là regex không biết mình đang tìm gì. Nó thử ở chữ thứ nhất: nuốt hết 50.000 chữ, không thấy dấu chấm, bỏ. Rồi thử ở chữ thứ hai.

> [!TIP]
> **Tóm tắt**
> - Tìm ký tự **hiếm** mà kết quả nào cũng phải có. Link có dấu chấm, nhắc tên có `@`, hashtag có `#`.
> - Nhảy tới nó bằng `indexOf`, một hàm viết bằng mã máy, rồi mới lan sang hai bên.
> - Dấu chấm theo sau bởi dấu cách là cuối câu: loại ngay.
> - Không bao giờ nhìn lại phần đã xét, nên chuỗi nào cũng xong trong thời gian tỉ lệ với độ dài.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-link-scan" title="Demo tg-link-scan" loading="lazy" style="height: 470px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-link-scan" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgLinkScan.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgLinkScan.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Gõ vào ô trên để xem bộ quét bắt được gì. Rồi đo với **20.000 chữ không có dấu cách**.

## Telegram làm thế nào?

[match_urls](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageEntity.cpp#L755-L974) trong TDLib không dùng regex. Vòng lặp chính mở đầu thế này:

```cpp
while (true) {
  auto dot_pos = str.find('.');
  if (dot_pos > str.size() || dot_pos + 1 == str.size()) {
    break;
  }
  if (str[dot_pos + 1] == ' ') {
    // fast path
    str = str.substr(dot_pos + 2);
    begin = str.ubegin();
    continue;
  }
```

Tin không có dấu chấm thì xong ngay ở dòng đầu. Dấu chấm hết câu thì bỏ qua ở dòng thứ hai. Chỉ khi vượt qua cả hai, nó mới đi **lùi** tìm đầu tên miền và đi **tới** tìm cuối, cổng, đường dẫn.

[match_mentions](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageEntity.cpp#L275-L317) cùng kiểu, và để lại hẳn regex gốc trong comment cho người đọc đối chiếu:

```cpp
// '/(?<=\B)@([a-zA-Z0-9_]{2,32})(?=\b)/u'
while (true) {
  ptr = static_cast<const unsigned char *>(std::memchr(ptr, '@', …));
```

`memchr` so nhiều byte trong một lệnh máy. `indexOf` với một ký tự trong V8 cũng vậy.

## Cơ chế bên dưới

Đo trong Node 22.24, máy ảo Xeon 2,1 GHz:

| | nhảy tới dấu chấm | regex |
| --- | --- | --- |
| 5.000 tin nhắn, 368 KB | 1,4 ms | 5,1 ms |
| 1.000 chữ `a` | 0,01 ms | 0,6 ms |
| 10.000 chữ `a` | dưới 0,01 ms | 58 ms |
| 50.000 chữ `a` | dưới 0,01 ms | 1.504 ms |

Dòng đầu là đời thường: nhanh gấp ba bốn lần, tiết kiệm vài mili giây. Ba dòng sau mới là lý do thật. Dài gấp mười thì regex chậm gấp **một trăm**: chữ thứ `i` phải nuốt `n − i` chữ phía sau, cộng lại thành `n² / 2`.

Đây không phải kiểu "regex nổ theo cấp số nhân" hay được cảnh báo. Nó chỉ là bình phương, nên lọt qua mọi công cụ dò lỗi quen thuộc, và lọt qua cả lần thử với tin nhắn ngắn.

## Viết lại

```ts title=src/lib/tgLinkScan.ts
export function findLinks(text: string): Found[] {
  const found: Found[] = [];
  /** không bao giờ lùi quá mốc này, nên mỗi ký tự bị xem tối đa vài lần */
  let floor = 0;
  for (let dot = text.indexOf('.'); dot !== -1; dot = text.indexOf('.', Math.max(floor, dot + 1))) {
    // dấu chấm cuối câu: loại ngay, không cần nhìn gì thêm
    if (dot + 1 === text.length || isSpace(text.charCodeAt(dot + 1))) continue;
    let start = dot;
    while (start > floor && isHost(text.charCodeAt(start - 1))) start--;
    let end = dot;
    while (end < text.length && isHost(text.charCodeAt(end))) end++;
    floor = end;
    while (end > dot && text[end - 1] === '.') end--;
    const host = text.slice(start, end);
    if (start === dot || !TLDS.has(host.slice(host.lastIndexOf('.') + 1).toLowerCase())) continue;
    if (text[start - 1] === '@') continue; // email, để bước khác lo

    const scheme = /https?:\/\/$/i.exec(text.slice(Math.max(0, start - 8), start));
    if (scheme) start -= scheme[0].length;
    const port = /^:\d{1,5}(?!\d)/.exec(text.slice(end, end + 7));
    if (port) end += port[0].length;
    if ('/?#'.includes(text[end] || ' ')) {
      while (end < text.length && !isSpace(text.charCodeAt(end)) && !'<>"«»'.includes(text[end])) end++;
      while (BAD_TAIL.includes(text[end - 1])) end--;
    }
    floor = Math.max(floor, end);
    found.push({ start, end });
  }
  return found;
}
```

::: spoiler Xem toàn bộ src/lib/tgLinkScan.ts

```ts title=src/lib/tgLinkScan.ts
/**
 * Tìm link bằng cách nhảy tới dấu chấm rồi mới nhìn sang hai bên.
 * Theo ý tưởng match_urls và match_mentions của TDLib (td/telegram/MessageEntity.cpp). Viết lại từ đầu, luật đơn giản hơn nhiều.
 */
export interface Found {
  start: number;
  end: number;
}

const isHost = (code: number) =>
  (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 45 || code === 46 || code === 95 || code >= 0xc0;
const isSpace = (code: number) => code <= 32 || code === 0xa0 || code === 0x3000;
const BAD_TAIL = '.:;,(\'?!`")»';
const TLDS = new Set(['com', 'org', 'net', 'io', 'dev', 'me', 'vn', 'app', 'co', 'ai', 'info', 'edu', 'gov']);

export function findLinks(text: string): Found[] {
  const found: Found[] = [];
  /** không bao giờ lùi quá mốc này, nên mỗi ký tự bị xem tối đa vài lần */
  let floor = 0;
  for (let dot = text.indexOf('.'); dot !== -1; dot = text.indexOf('.', Math.max(floor, dot + 1))) {
    // dấu chấm cuối câu: loại ngay, không cần nhìn gì thêm
    if (dot + 1 === text.length || isSpace(text.charCodeAt(dot + 1))) continue;
    let start = dot;
    while (start > floor && isHost(text.charCodeAt(start - 1))) start--;
    let end = dot;
    while (end < text.length && isHost(text.charCodeAt(end))) end++;
    floor = end;
    while (end > dot && text[end - 1] === '.') end--;
    const host = text.slice(start, end);
    if (start === dot || !TLDS.has(host.slice(host.lastIndexOf('.') + 1).toLowerCase())) continue;
    if (text[start - 1] === '@') continue; // email, để bước khác lo

    const scheme = /https?:\/\/$/i.exec(text.slice(Math.max(0, start - 8), start));
    if (scheme) start -= scheme[0].length;
    const port = /^:\d{1,5}(?!\d)/.exec(text.slice(end, end + 7));
    if (port) end += port[0].length;
    if ('/?#'.includes(text[end] || ' ')) {
      while (end < text.length && !isSpace(text.charCodeAt(end)) && !'<>"«»'.includes(text[end])) end++;
      while (BAD_TAIL.includes(text[end - 1])) end--;
    }
    floor = Math.max(floor, end);
    found.push({ start, end });
  }
  return found;
}

/** Nhắc tên: nhảy tới từng dấu @. */
export function findMentions(text: string): Found[] {
  const found: Found[] = [];
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    if (at && /[\p{L}\p{N}_]/u.test(text[at - 1])) continue; // email
    const name = /^[a-z0-9_]{2,32}(?![\p{L}\p{N}_])/iu.exec(text.slice(at + 1, at + 35));
    if (name) found.push({ start: at, end: at + 1 + name[0].length });
  }
  return found;
}

/** Cách quen: một regex thử ở mọi ký tự. Để so sánh. */
export const LINK_REGEX = /(?:https?:\/\/)?(?:[\w\u00c0-\uffff-]+\.)+(?:com|org|net|io|dev|me|vn|app|co|ai|info|edu|gov)(?![\w\u00c0-\uffff-])(?::\d{1,5})?(?:[/?#][^\s<>"«»]*)?/gi;
export const findLinksByRegex = (text: string): Found[] => Array.from(text.matchAll(LINK_REGEX), (m) => ({ start: m.index, end: m.index + m[0].length }));
```

:::

## Đi qua code

- **`floor`** là điểm chốt. Lần lan sang trái không bao giờ vượt qua chỗ lần trước đã lan tới, nên mỗi ký tự được xem tối đa vài lần. Thiếu nó thì chuỗi `a.a.a.a…` lại thành bình phương.
- **Kiểm TLD sau khi đã có tên miền**, bằng một `Set`. Danh sách thật có hơn nghìn mục, và `Set` không chậm đi.
- **Dấu câu ở cuối.** "Xem blog.vn/a." thì dấu chấm cuối thuộc về câu, không thuộc về link.
- **Regex vẫn có mặt**, cho giao thức và cổng, nhưng chạy trên một lát dài 8 ký tự. Regex không xấu. Chỉ là đừng thả nó vào cả văn bản.

**Khác bản gốc:** TDLib xử lý thêm `user:pass@host`, tên miền Unicode, giao thức lạ, địa chỉ IP, và một danh sách dài những thứ trông giống link mà không phải. Nó cũng trả về cả địa chỉ email từ cùng lượt quét này, còn bản này chỉ bỏ qua. Bản này chỉ đủ để thấy cách làm.

## Edge case và cạm bẫy

- **"rồi...", "3.14", "v2.5", "file.txt"** đều có dấu chấm đứng giữa chữ. Danh sách TLD lo phần này, và cũng là lý do không thể bỏ nó.
- **`.me`, `.ai`, `.so`** là tên miền thật và cũng là lỗi quên dấu cách sau dấu chấm. Không có luật nào đúng mọi lần.
- **Ngoặc đóng.** Link Wikipedia có `)` ở cuối thật. Bản này cắt mất. Muốn đúng thì phải đếm ngoặc.
- **Tên miền giả** dùng chữ nhìn giống nhau là chuyện khác, xem [bài WhatsApp về homograph](/blogs/whatsapp-homograph-rtlo-guard).

## Dùng trong dự án

Trước khi viết một regex chạy trên dữ liệu của người khác, hỏi: có ký tự nào bắt buộc phải có không? Nếu có, một dòng đã cứu được phần lớn:

```ts
if (!text.includes('.')) return []; // đa số tin nhắn dừng ở đây
```

Cùng cách nghĩ cho: `://` khi tìm giao thức, `{{` trong mẫu chữ, `\u001b` trong log có màu, `<` khi dò HTML.

## Kiểm thử

Ba loại: các câu có bẫy, đối chiếu với regex trên câu thường, và một chuỗi dài vô lý có giới hạn thời gian.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgLinkScan.test.ts
import { expect, it } from 'vitest';
import { findLinks, findLinksByRegex, findMentions } from './tgLinkScan';

const words = (text: string, find = findLinks) => find(text).map(({ start, end }) => text.slice(start, end));

it('lấy đúng link và bỏ dấu câu dính theo', () => {
  expect(words('Xem https://blog.hunghg.me/blogs?x=1#a, hoặc telegram.org. Hết.')).toEqual(['https://blog.hunghg.me/blogs?x=1#a', 'telegram.org']);
  expect(words('(vd.vn:8080/a) v2.5 rồi... 3.14 file.txt a.b.com')).toEqual(['vd.vn:8080/a', 'a.b.com']);
  expect(words('')).toEqual([]);
});

it('trùng kết quả với regex trên các câu thường gặp', () => {
  for (const text of ['ghé hunghg.me nhé', 'http://a.com và b.org/x y', 'không có gì ở đây', 'tên miền bücher.com', 'x.com/a?b=c&d=e f'])
    expect(words(text)).toEqual(words(text, findLinksByRegex));
});

it('một chuỗi dài không dấu cách không làm đứng máy', () => {
  const start = performance.now();
  findLinks('a'.repeat(1e6));
  findLinks('a.'.repeat(5e5));
  expect(performance.now() - start).toBeLessThan(500);
});

it('nhắc tên: bỏ email và tên quá ngắn', () => {
  expect(words('chào @hunghg, mail a@b.com, @x và (@lan_2)', findMentions)).toEqual(['@hunghg', '@lan_2']);
});
```

:::

## So với thư viện và chuẩn web

- **`linkify-it`** (trong markdown-it) và **`linkifyjs`** lo đầy đủ trường hợp. Dùng chúng, và vẫn đặt dòng `includes('.')` ở trước.
- **RE2** bảo đảm thời gian tuyến tính cho **một** lần thử khớp, nhưng tìm mọi kết quả trong một chuỗi vẫn có thể thử lại nhiều lần.
- **[Facebook #73](/blogs/facebook-autolink-safe-truncate)** nói về phía sau của việc này: tô link, cắt ngắn, chặn địa chỉ xấu.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- **#85 Tìm link bắt đầu từ dấu chấm** (bài này)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
