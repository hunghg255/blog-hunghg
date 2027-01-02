---
title: 'Học từ Telegram #84: Đo trước, ghi sau: vùng nhớ vừa khít từ lần đầu'
description: 'TDLib chạy cùng một hàm ghi hai lần, lần đầu chỉ để cộng độ dài. Nghe phí công, nhưng không phải nới vùng nhớ lần nào. Viết lại bằng TypeScript và đo thật, kể cả trường hợp nó chậm hơn.'
date: '2027-01-02T01:09'
series: telegram
seriesOrder: 84
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-exact-write.png
tags: ['telegram', 'performance', 'binary', 'memory', 'serialization']
---

Bạn cần đổi một tin nhắn thành byte để gửi đi. Trước hết phải xin một vùng nhớ. Bao nhiêu byte?

Chưa biết, vì chưa ghi. Cách quen là xin 256 byte, thiếu thì xin gấp đôi rồi chép sang, xong thì cắt phần thừa. `Array.push`, `std::vector`, `StringBuilder` đều làm thế.

TDLib chọn cách khác: chạy hàm ghi **hai lần**. Lần đầu không ghi gì, chỉ cộng độ dài.

> [!TIP]
> **Tóm tắt**
> - Viết một hàm `store(sink)`. `sink` đầu chỉ đếm, `sink` sau mới ghi.
> - Vùng nhớ được xin đúng một lần, đúng kích thước. Không chép, không thừa.
> - Rất lợi khi ghi **nhiều gói nhỏ**. Với một gói lớn nó **chậm hơn** cách nới gấp đôi, đổi lại tốn ít bộ nhớ hơn nhiều.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-exact-write" title="Demo tg-exact-write" loading="lazy" style="height: 400px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-exact-write" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgExactWrite.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgExactWrite.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Thử cả ba cỡ dữ liệu. Kết quả không nghiêng về một phía, và đó là phần hay nhất của bài này.

## Telegram làm thế nào?

Mọi thứ TDLib ghi xuống đĩa đều đi qua [serialize](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/tl_helpers.h#L317-L329):

```cpp
TlStorerCalcLength calc_length;
store(object, calc_length);
size_t length = calc_length.get_length();

string key(length, '\0');
MutableSlice data = key;
TlStorerUnsafe storer(data.ubegin());
store(object, storer);
CHECK(storer.get_buf() == data.uend());
```

`store(object, …)` là cùng một khuôn mẫu, được gọi với hai kiểu khác nhau:

- [TlStorerCalcLength](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/tl_storers.h#L95-L141): `store_int` chỉ là `length += 4`.
- [TlStorerUnsafe](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/tl_storers.h#L18-L93): ghi thẳng vào con trỏ, **không kiểm tra tràn**. Chữ *Unsafe* trong tên là thật. Nó an toàn vì lượt đầu đã đo, và dòng `CHECK` cuối bắt ngay nếu hai lượt lệch nhau.

Với C++, trình biên dịch biết kiểu cụ thể ở mỗi lượt, nên lượt đếm của một bản ghi toàn số rút gọn thành một hằng số. Lượt đầu gần như miễn phí. JavaScript thì không được món quà đó.

## Cơ chế bên dưới

Đo trong Node 22.24, máy ảo Xeon 2,1 GHz. Mỗi tin có một số, một ngày, một tên và khoảng 20 từ:

| | đo trước | tự nới | `JSON` rồi mã hoá |
| --- | --- | --- | --- |
| 2.000 gói, mỗi gói 1 tin | **4,1 ms** | 16,2 ms | 5,9 ms |
| 1 gói, 2.000 tin | 1,4 ms | **0,7 ms** | 1,6 ms |
| 1 gói, 20.000 tin | 9,5 ms | **6,5 ms** | 16,0 ms |
| 1 gói, 200 tin rất dài | 5,4 ms | **3,4 ms** | 8,4 ms |

Hai chuyện xảy ra cùng lúc:

- **Gói nhỏ:** xin vùng nhớ là việc đắt nhất. Cách tự nới xin 256 byte, thường phải nới một lần, rồi chép phần thật ra. Ba lần xin cho 131 byte. Đo trước chỉ xin một lần.
- **Gói lớn:** nới gấp đôi chỉ xảy ra vài lần, và chép bộ nhớ liền mạch thì cực nhanh. Còn đo trước phải duyệt từng ký tự của mọi chuỗi để biết độ dài UTF-8, và đó là một vòng lặp JavaScript.

Bù lại là bộ nhớ. Với 20.000 tin, kết quả nặng 2,5 MB. Đo trước xin đúng 2,5 MB. Cách tự nới xin tổng cộng 10,9 MB.

## Viết lại

```ts title=src/lib/tgExactWrite.ts
/** Số byte UTF-8 của một chuỗi, không tạo mảng nào. */
export function utf8Length(text: string) {
  let bytes = text.length;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) continue;
    if (unit < 0x800) bytes += 1;
    else if (unit >= 0xd800 && unit < 0xdc00 && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 2; // cặp thay thế: 2 đơn vị thành 4 byte
      i++;
    } else bytes += 2;
  }
  return bytes;
}

/** `store` được gọi hai lần với cùng dữ liệu, nên nó phải ghi y hệt nhau ở cả hai lần. */
export function encodeExact(store: (sink: Sink) => void, allocate = (length: number) => new Uint8Array(length)) {
  const measure = new Measure();
  store(measure);
  const bytes = allocate(measure.length);
  const writer = new Writer(bytes);
  store(writer);
  if (writer.at !== measure.length) throw new Error(`hai lượt lệch nhau: ${measure.length} và ${writer.at}`);
  return bytes;
}
```

::: spoiler Xem toàn bộ src/lib/tgExactWrite.ts

```ts title=src/lib/tgExactWrite.ts
/**
 * Ghi nhị phân hai lượt: lượt đầu chỉ cộng độ dài, lượt sau ghi vào đúng một vùng nhớ vừa khít.
 * Theo ý tưởng TlStorerCalcLength và TlStorerUnsafe của TDLib (tdutils/td/utils/tl_storers.h). Viết lại từ đầu.
 */
export interface Sink {
  u32(value: number): void;
  f64(value: number): void;
  text(value: string): void;
}

/** Số byte UTF-8 của một chuỗi, không tạo mảng nào. */
export function utf8Length(text: string) {
  let bytes = text.length;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) continue;
    if (unit < 0x800) bytes += 1;
    else if (unit >= 0xd800 && unit < 0xdc00 && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 2; // cặp thay thế: 2 đơn vị thành 4 byte
      i++;
    } else bytes += 2;
  }
  return bytes;
}

class Measure implements Sink {
  length = 0;
  u32() {
    this.length += 4;
  }
  f64() {
    this.length += 8;
  }
  text(value: string) {
    this.length += 4 + utf8Length(value);
  }
}

const encoder = new TextEncoder();

class Writer implements Sink {
  at = 0;
  private view: DataView;
  constructor(private bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u32(value: number) {
    this.view.setUint32(this.at, value, true);
    this.at += 4;
  }
  f64(value: number) {
    this.view.setFloat64(this.at, value, true);
    this.at += 8;
  }
  text(value: string) {
    const { written } = encoder.encodeInto(value, this.bytes.subarray(this.at + 4));
    this.u32(written);
    this.at += written;
  }
}

/** `store` được gọi hai lần với cùng dữ liệu, nên nó phải ghi y hệt nhau ở cả hai lần. */
export function encodeExact(store: (sink: Sink) => void, allocate = (length: number) => new Uint8Array(length)) {
  const measure = new Measure();
  store(measure);
  const bytes = allocate(measure.length);
  const writer = new Writer(bytes);
  store(writer);
  if (writer.at !== measure.length) throw new Error(`hai lượt lệch nhau: ${measure.length} và ${writer.at}`);
  return bytes;
}

/** Cách quen: vùng nhớ tự nới gấp đôi, xong thì cắt phần thừa. Để so sánh. */
export class GrowingWriter implements Sink {
  private bytes = new Uint8Array(256);
  private view = new DataView(this.bytes.buffer);
  private at = 0;
  /** tổng số byte đã xin cấp phát, để đo */
  allocated = 256;

  private reserve(extra: number) {
    if (this.at + extra <= this.bytes.length) return;
    const next = new Uint8Array(Math.max(this.bytes.length * 2, this.at + extra));
    next.set(this.bytes.subarray(0, this.at));
    this.allocated += next.length;
    this.bytes = next;
    this.view = new DataView(next.buffer);
  }
  u32(value: number) {
    this.reserve(4);
    this.view.setUint32(this.at, value, true);
    this.at += 4;
  }
  f64(value: number) {
    this.reserve(8);
    this.view.setFloat64(this.at, value, true);
    this.at += 8;
  }
  text(value: string) {
    this.reserve(4 + value.length * 3); // không biết trước nên phải chừa chỗ cho trường hợp xấu nhất
    const { written } = encoder.encodeInto(value, this.bytes.subarray(this.at + 4));
    this.view.setUint32(this.at, written, true);
    this.at += 4 + written;
  }
  finish() {
    this.allocated += this.at;
    return this.bytes.slice(0, this.at);
  }
}
```

:::

## Đi qua code

- **`Sink` là hợp đồng chung.** Hàm `store` không biết mình đang được đếm hay được ghi.
- **`utf8Length` không tạo mảng.** `new TextEncoder().encode(text).length` cho cùng con số, nhưng xin rồi vứt một vùng nhớ cho mỗi chuỗi, mất luôn phần lợi.
- **Cặp thay thế.** Emoji là hai đơn vị UTF-16 và bốn byte. Nửa cặp đứng lẻ thì `TextEncoder` thay bằng ký tự `U+FFFD` dài ba byte, và hàm đếm phải khớp đúng như vậy.
- **So độ dài ở cuối** là dòng `CHECK` của TDLib. Có nó thì một hàm `store` viết sai lộ ra ngay, không âm thầm gửi đi byte rác.
- **`allocate` truyền từ ngoài.** Đây là lý do thực tế nhất để dùng cách này trên web: ghi thẳng vào bộ nhớ WASM hoặc `SharedArrayBuffer`, nơi bạn **buộc** phải biết độ dài trước khi xin.

**Khác bản gốc:** TDLib ghi độ dài chuỗi theo kiểu TL (một hoặc bốn byte, đệm cho tròn 4). Bản này dùng bốn byte cho gọn.

## Edge case và cạm bẫy

- **`store` phải cho kết quả y hệt ở hai lần.** `Date.now()`, số ngẫu nhiên, hay đọc một object đang bị sửa là lệch. Chốt giá trị trước khi gọi.
- **Việc nặng nằm trong `store`** sẽ chạy hai lần. Nén hay băm thì làm trước, cất kết quả lại.
- **Gói quá lớn.** Biết trước 300 MB thì bạn có cơ hội từ chối trước khi xin. Cách tự nới chỉ biết khi đã hết bộ nhớ.

## Dùng trong dự án

Chọn theo hình dạng dữ liệu: nhiều gói nhỏ, hoặc đích là vùng nhớ cố định, thì đo trước. Một gói lớn gửi đi rồi bỏ thì cứ nới gấp đôi. Và nếu chưa có lý do rõ ràng để dùng nhị phân, `JSON.stringify` không chậm như nhiều người nghĩ: nhìn lại cột cuối.

## Kiểm thử

Ghi cùng dữ liệu bằng hai cách rồi so từng byte. Nhớ thử nửa cặp thay thế, đó là chỗ hàm đếm hay sai nhất.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgExactWrite.test.ts
import { expect, it } from 'vitest';
import { encodeExact, GrowingWriter, utf8Length, type Sink } from './tgExactWrite';

it('đếm đúng số byte UTF-8, kể cả emoji và nửa cặp thay thế', () => {
  for (const text of ['', 'abc', 'Tiếng Việt', '日本語', '👍🏽 ok', 'a\ud800b', '\udc00\ud83d', '\ud83d\ud83d\ude00'])
    expect(utf8Length(text)).toBe(new TextEncoder().encode(text).length);
});

it('ra đúng các byte mà cách nới dần cho ra', () => {
  const store = (sink: Sink) => {
    sink.u32(3);
    for (const text of ['một', 'hai 👍', 'x'.repeat(5000)]) sink.text(text);
    sink.f64(Math.PI);
  };
  const growing = new GrowingWriter();
  store(growing);
  expect(Array.from(encodeExact(store))).toEqual(Array.from(growing.finish()));
});

it('báo lỗi khi hai lượt ghi khác nhau', () => {
  let round = 0;
  expect(() => encodeExact((sink) => sink.text(round++ ? 'ab' : 'abc'))).toThrow('hai lượt lệch nhau');
});
```

:::

## So với thư viện và chuẩn web

- **`protobufjs`** cũng làm hai bước: dựng một chuỗi thao tác kèm tổng độ dài, rồi mới xin vùng nhớ và ghi.
- **`Buffer.byteLength(text)`** của Node đếm độ dài UTF-8 bằng mã máy, nhanh hơn vòng lặp ở đây với chuỗi dài. Trình duyệt chưa có hàm tương đương.
- **`ArrayBuffer.prototype.resize`** cho nới tại chỗ tới một trần khai báo trước, và `transfer` đổi kích thước mà không phải tự chép. Cả hai làm cách tự nới bớt tệ hơn nữa.
- **[Bài 76](/blogs/telegram-lazy-record)** là chiều ngược lại: đọc bản ghi nhị phân mà không parse hết.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- **#84 Đo trước rồi ghi vào đúng một vùng nhớ** (bài này)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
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
