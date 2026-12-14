---
title: 'Học từ Facebook #324: Kiểm link, email và số trong form bán hàng, regex từ chối %20 nhưng nhận a..b.com'
description: 'CommerceStringUtils là bộ kiểm chuỗi của Facebook cho các form thương mại: rỗng, số nguyên, URL, email, mã chỉ gồm chữ số và gạch nối. Bài này chạy thử từng regex trên các giá trị thật, chỉ ra link có mã hoá phần trăm và tên miền tiếng Việt bị từ chối, trong khi host có hai dấu chấm liền nhau hay nhãn bắt đầu bằng gạch nối lại được nhận, rồi viết lại bằng new URL, kiểm từng nhãn tên miền và đổi tên miền Unicode sang punycode.'
date: '2026-12-24T23:40'
series: facebook
seriesOrder: 324
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-commerce-string-checks.png
tags: ['facebook', 'validation', 'regex', 'url', 'email']
---

Người bán dán link sản phẩm vào form: `https://shop.vn/t%C3%BAi-x%C3%A1ch`. Trình duyệt mở link đó bình thường, đó là cách trình duyệt chép link có dấu tiếng Việt từ thanh địa chỉ. Form báo "URL không hợp lệ". Người bán thử gõ tay `https://shop.vn/túi-xách`, form lại nhận. Lỗi nằm ở một regex viết cho URL mà quên mất ký tự `%`.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `CommerceStringUtils` có năm hàm kiểm chuỗi cho form thương mại, bốn trong số đó là một regex. Module nhỏ, và bài này không đọc nó bằng mắt mà chạy thử, vì regex dài khó đoán bằng cách đọc.

> [!TIP]
> **Tóm tắt**
> - `isEmpty`: null, undefined hoặc chỉ có khoảng trắng.
> - `isInteger`: `^\d+$`. Nhận "007", không nhận "-5", không giới hạn độ dài nên "12345678901234567890" cũng nhận dù vượt số nguyên an toàn của JavaScript.
> - `isValidURI`: bắt buộc `http://` hoặc `https://` viết thường, host phải có dấu chấm, phần sau chỉ nhận một tập ký tự cố định. Từ chối `%20`, tên miền tiếng Việt, `localhost`, IPv6 và "HTTPS://". Nhận `https://a..b.com/x` và `https://-x.com`.
> - `isValidEmail`: regex phổ biến trên mạng. Từ chối "a@b.c" và chuỗi có khoảng trắng đầu cuối; nhận "a@-x.com", phần trước @ có dấu tiếng Việt, và tên miền Unicode.
> - `isDigitAlphaDash`: `^[0-9A-Za-z\-]+$`, dùng được.
> - Bản viết lại đưa URL qua `new URL` rồi kiểm từng nhãn host, kiểm email theo phần và trả dạng nên lưu (đã cắt khoảng trắng, tên miền ở dạng punycode), và cho số nguyên tuỳ chọn dấu, số 0 đứng đầu, giới hạn an toàn.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/commerce-string-checks" title="Demo Kiểm link, email và số trong form bán hàng" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/commerce-string-checks" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/commerceStrings.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/commerceStrings.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có ba ô kiểm: 'Link sản phẩm', 'Email liên hệ' và 'Số lượng'. Gõ vào ô nhập để thấy kết quả của 'Bản gốc' và 'Bản mới', hoặc bấm 'Thử' cạnh một giá trị mẫu; dòng mẫu nào hai bản cho kết quả khác nhau thì có màu cảnh báo. Với link, `https://shop.vn/t%C3%BAi-x%C3%A1ch` bị bản gốc từ chối, còn `https://a..b.com/x` thì được nhận. Với email, bản mới hiện thêm dạng nên lưu: " lan@shop.vn " thành "lan@shop.vn", "lan@cửahàng.vn" thành tên miền punycode bắt đầu bằng "xn--". Với số lượng, "007" và số hai mươi chữ số được bản gốc nhận.

## Facebook làm thế nào?

Rút gọn, tên đặt lại (regex giữ hành vi, viết lại cho dễ đọc):

```js
// CommerceStringUtils (rút gọn, tên đặt lại)
const EMAIL = /^(([^<>()[\].,;:\s@"]+(\.[^<>()[\].,;:\s@"]+)*)|(".+"))@(([^<>()[\].,;:\s@"]+\.)+[^<>()[\].,;:\s@"]{2,})$/;
const DIGITS = /^\d+$/;
const URI = /^(?:https?:\/\/)[\w.-]+(?:\.[\w.-]+)+[\w\-._~:/?#[\]@!$&'()*+,;=]+$/;
const CODE = /^[0-9A-Za-z-]+$/;

export const isEmpty = (s) => s == null || s.trim() === '';
export const isInteger = (s) => s != null && DIGITS.test(s);
export const isValidURI = (s) => s != null && URI.test(s);
export const isDigitAlphaDash = (s) => s != null && CODE.test(s);
export const isValidEmail = (s) => s != null && EMAIL.test(s);
```

## Bên trong: chạy thử từng regex

**URL.** Regex có ba phần: scheme `https?://` (chỉ chữ thường vì không có cờ `i`), host `[\w.-]+(\.[\w.-]+)+` (chữ, số, gạch dưới, chấm, gạch nối, ít nhất một dấu chấm), và đuôi `[...]+` gồm các ký tự được phép trong URL theo RFC 3986, trừ `%`. Chạy thử:

| Giá trị | Kết quả | Vì sao |
| --- | --- | --- |
| `https://shop.vn/sp?id=1` | nhận | đúng dạng |
| `https://shop.vn/a%20b` | từ chối | `%` không có trong tập ký tự đuôi |
| `https://cửahàng.vn/sp` | từ chối | `\w` chỉ là ASCII |
| `HTTPS://shop.vn` | từ chối | không có cờ `i` |
| `http://localhost:3000` | từ chối | host không có dấu chấm |
| `https://a..b.com/x` | nhận | `[\w.-]+` nhận dấu chấm liền nhau |
| `https://-x.com` | nhận | không kiểm đầu nhãn |

Phần đuôi bắt buộc có ít nhất một ký tự sau phần host, nên host ba ký tự như `a.b` không qua: `a` ăn phần đầu, `.b` ăn phần chấm, và không còn gì cho đuôi. `fb.co` qua được vì regex lùi lại cho `o` vào đuôi.

**Email.** Phần trước @ là chuỗi không chứa ký tự đặc biệt và không có dấu chấm liền nhau, hoặc một chuỗi trong ngoặc kép. Phần sau @ là các nhãn nối bằng chấm, nhãn cuối ít nhất hai ký tự. Các lớp ký tự viết bằng phủ định (`[^...]`), nên mọi ký tự không bị cấm đều được nhận, kể cả chữ có dấu và gạch nối ở đầu nhãn. "a@b.c" bị từ chối vì nhãn cuối một ký tự. Không có `trim`, nên email dán từ chỗ khác kèm dấu cách bị từ chối thay vì được làm sạch.

**Số nguyên.** `^\d+$` trả lời "chỉ toàn chữ số?", không phải "là số nguyên?". Với ô số lượng thì đủ (số lượng không âm), nhưng "007" được nhận và `Number('12345678901234567890')` cho ra 12345678901234567000, mất chính xác. `\d` trong JavaScript chỉ là 0–9 (kể cả khi có cờ `u`), nên chữ số Ả Rập "١٢" bị từ chối, đúng mong đợi.

**Ai dùng.** Tôi không lần ra hết các form gọi module này. Tên module và tên hàm (`isDigitAlphaDash` hợp với mã SKU) cho thấy nó dùng trong luồng tạo và sửa sản phẩm, nơi người bán dán link trang sản phẩm của họ.

## Viết lại

::: spoiler `src/lib/commerceStrings.ts`: regex của bản gốc để so, và các hàm kiểm theo phần
```ts /**
 * Kiểm tra chuỗi trong form bán hàng: rỗng, số nguyên, URL, email, mã chỉ gồm chữ số và gạch nối
 * (ý tưởng từ CommerceStringUtils của Facebook).
 *
 * Bản gốc dùng bốn regex. Chạy thử thì thấy:
 *  - URL: bắt buộc `http(s)://` viết thường, host phải có dấu chấm, phần đuôi chỉ nhận một tập ký tự
 *    cố định không có `%`, nên link đã mã hoá `%20` hay `%E1%BA%A1` bị từ chối; `localhost`, IPv6,
 *    tên miền tiếng Việt bị từ chối; nhưng `https://a..b.com/x` lại được nhận;
 *  - email: không nhận `a@b.c`, nhận `a@-x.com` (nhãn bắt đầu bằng gạch nối) và phần trước @ có dấu
 *    tiếng Việt; khoảng trắng đầu cuối thì từ chối thay vì cắt;
 *  - số nguyên: `^\d+$`, nhận `007`, không nhận số âm, không giới hạn độ dài.
 * Khác bản gốc: URL đi qua `new URL` rồi kiểm từng nhãn host; email kiểm theo nhãn và đổi tên miền
 * Unicode sang punycode; số nguyên có tuỳ chọn dấu, số 0 đứng đầu và giới hạn an toàn.
 */

/** Ba regex của bản gốc, viết lại cho dễ đọc (cùng hành vi khi chạy thử). */
export const LEGACY_EMAIL =
  /^(([^<>()[\].,;:\s@"]+(\.[^<>()[\].,;:\s@"]+)*)|(".+"))@(([^<>()[\].,;:\s@"]+\.)+[^<>()[\].,;:\s@"]{2,})$/;
export const LEGACY_URL = /^(?:https?:\/\/)[\w.-]+(?:\.[\w.-]+)+[\w\-._~:/?#[\]@!$&'()*+,;=]+$/;
export const LEGACY_INT = /^\d+$/;

export const legacy = {
  isEmpty: (s: string | null | undefined) => s == null || s.trim() === '',
  isInteger: (s: string | null | undefined) => s != null && LEGACY_INT.test(s),
  isValidUrl: (s: string | null | undefined) => s != null && LEGACY_URL.test(s),
  isValidEmail: (s: string | null | undefined) => s != null && LEGACY_EMAIL.test(s),
};

export interface IntOptions {
  allowSign?: boolean;
  allowLeadingZero?: boolean;
  /** Mặc định chặn số vượt Number.MAX_SAFE_INTEGER. */
  safe?: boolean;
}

export function isInteger(s: string | null | undefined, opts: IntOptions = {}): boolean {
  if (s == null) return false;
  const re = opts.allowLeadingZero ? /^[+-]?\d+$/ : /^[+-]?(0|[1-9]\d*)$/;
  if (!re.test(s)) return false;
  if (!opts.allowSign && /^[+-]/.test(s)) return false;
  if (opts.safe !== false && !Number.isSafeInteger(Number(s))) return false;
  return true;
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Kiểm tên miền đã ở dạng ASCII (punycode): nhãn không rỗng, không đầu/cuối gạch nối, TLD có chữ. */
export function isValidHostname(host: string): boolean {
  if (host.length === 0 || host.length > 253) return false;
  const labels = host.split('.');
  if (labels.length < 2) return false;
  if (!labels.every((l) => LABEL.test(l))) return false;
  const tld = labels[labels.length - 1];
  return /^[a-z]{2,63}$/.test(tld) || /^xn--[a-z0-9-]+$/.test(tld);
}

/** Đổi tên miền Unicode sang punycode bằng chính trình phân tích URL; hỏng thì null. */
export function toAsciiDomain(domain: string): string | null {
  if (domain.length === 0 || /[\s/?#@:[\]\\]/.test(domain)) return null;
  try {
    return new URL(`http://${domain}`).hostname;
  } catch {
    return null;
  }
}

export interface UrlOptions {
  allowLocalhost?: boolean;
  allowIp?: boolean;
}

export function isValidUrl(input: string | null | undefined, opts: UrlOptions = {}): boolean {
  if (input == null) return false;
  const s = input.trim();
  if (s === '' || /\s/.test(s)) return false;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname;
  if (host === 'localhost') return opts.allowLocalhost === true;
  if (host.startsWith('[')) return opts.allowIp === true; // IPv6
  if (/^\d+(\.\d+){3}$/.test(host)) return opts.allowIp === true;
  return isValidHostname(host);
}

export interface EmailOptions {
  /** Phần trước @ có ký tự ngoài ASCII (cần máy chủ hỗ trợ SMTPUTF8). Mặc định không nhận. */
  allowUnicodeLocal?: boolean;
}

export interface EmailCheck {
  ok: boolean;
  /** Dạng nên lưu: đã cắt khoảng trắng, tên miền viết thường và ở dạng punycode. */
  normalized?: string;
  reason?: string;
}

export function checkEmail(input: string | null | undefined, opts: EmailOptions = {}): EmailCheck {
  if (input == null) return { ok: false, reason: 'trống' };
  const s = input.trim();
  const at = s.lastIndexOf('@');
  if (at <= 0 || at === s.length - 1) return { ok: false, reason: 'thiếu phần trước hoặc sau @' };
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (local.includes('@')) return { ok: false, reason: 'có nhiều hơn một @' };
  if (local.length > 64) return { ok: false, reason: 'phần trước @ dài quá 64 ký tự' };
  if (/\s|[<>()[\]\\,;:"]/.test(local)) return { ok: false, reason: 'phần trước @ có ký tự không hợp lệ' };
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return { ok: false, reason: 'dấu chấm đặt sai chỗ' };
  if (!opts.allowUnicodeLocal && /[^\x20-\x7e]/.test(local)) return { ok: false, reason: 'phần trước @ có ký tự ngoài ASCII' };
  const ascii = toAsciiDomain(domain);
  if (ascii == null || !isValidHostname(ascii)) return { ok: false, reason: 'tên miền không hợp lệ' };
  return { ok: true, normalized: `${local}@${ascii}` };
}

export const isValidEmail = (s: string | null | undefined, opts?: EmailOptions) => checkEmail(s, opts).ok;

export const isEmpty = legacy.isEmpty;
export const isDigitAlphaDash = (s: string | null | undefined) => s != null && /^[0-9A-Za-z-]+$/.test(s);
```
:::

## Đi qua code

**`LEGACY_*` và `legacy`** giữ ba regex với hành vi như bản gốc (đã chạy so trên một tập giá trị thử, kết quả trùng khớp), để demo và test so được.

**`isInteger(s, opts)`** mặc định không nhận dấu, không nhận số 0 đứng đầu (trừ chính "0"), và chặn số vượt `Number.MAX_SAFE_INTEGER`. Cả ba là tuỳ chọn, vì mã bưu chính hay mã sản phẩm có thể cần số 0 đứng đầu, khi đó nên coi nó là chuỗi chữ số chứ không phải số.

**`isValidHostname(host)`** nhận host đã ở dạng ASCII: tối đa 253 ký tự, ít nhất hai nhãn, mỗi nhãn 1–63 ký tự chữ thường, số hoặc gạch nối, không bắt đầu hay kết thúc bằng gạch nối; nhãn cuối là chữ cái (ít nhất hai) hoặc dạng punycode `xn--`.

**`toAsciiDomain(domain)`** nhờ `new URL('http://' + domain).hostname` đổi tên miền Unicode sang punycode và chữ hoa sang chữ thường. Chặn trước các ký tự có nghĩa trong URL (`/ ? # @ :` ...) để "x.com/evil" không bị hiểu thành host "x.com".

**`isValidUrl(input, opts)`**: cắt khoảng trắng đầu cuối, từ chối khoảng trắng ở giữa, `new URL` phải thành công, scheme là http hoặc https (không phân biệt hoa thường vì `URL` đã chuẩn hoá), rồi kiểm host. `localhost` và địa chỉ IP chỉ nhận khi bật tuỳ chọn. Phần đường dẫn không kiểm thêm: `URL` đã mã hoá những gì cần.

**`checkEmail(input, opts)`** tách ở `@` cuối cùng, kiểm phần trước (không rỗng, tối đa 64 ký tự, không có ký tự đặc biệt, dấu chấm không ở đầu, cuối hay liền nhau, ASCII trừ khi bật `allowUnicodeLocal`), đổi phần sau sang punycode và kiểm như host. Trả `{ ok, normalized, reason }` để giao diện báo lỗi cụ thể và lưu dạng đã chuẩn hoá.

## Tại sao không làm cách khác?

**Sửa regex URL cho có `%`.** Thêm `%` vào tập ký tự đuôi và cờ `i` là sửa nhỏ nhất, đáng làm nếu không muốn đụng nhiều. Nhưng regex vẫn không biết `%` phải theo sau bởi hai chữ số hex, vẫn nhận `a..b.com`, vẫn từ chối tên miền tiếng Việt. Trình duyệt đã có sẵn một trình phân tích URL theo chuẩn WHATWG; dùng nó thì kết quả khớp với cách trình duyệt sẽ mở link.

**Regex email theo RFC 5322 đầy đủ.** Có những regex dài hàng nghìn ký tự làm việc này, và chúng nhận cả những địa chỉ không hộp thư nào dùng, như chuỗi có ngoặc kép và chú thích. Thứ form cần là "có vẻ gõ đúng", còn "có tồn tại" chỉ biết được khi gửi thư xác nhận. Bản viết lại cố ý không nhận phần trước @ trong ngoặc kép.

**Kiểm bằng `<input type="email">` và `type="url"`.** Trình duyệt có sẵn kiểm tra cho hai loại ô này, và với `type="email"` thuật toán được viết trong chuẩn HTML. Nhưng nó chỉ chạy trên trình duyệt; server và ứng dụng di động cần cùng một quy tắc, nên vẫn cần một hàm viết bằng code. `type="url"` của trình duyệt nhận cả `foo:bar`, rộng hơn mong muốn cho link sản phẩm.

**Chuẩn hoá email thành chữ thường hết.** Phần trước @ về lý thuyết phân biệt hoa thường (tuỳ máy chủ thư), nên bản viết lại chỉ hạ chữ thường phần tên miền.

## Edge case và cạm bẫy

- **Phân biệt kiểm và chuẩn hoá.** Kiểm trên chuỗi đã cắt khoảng trắng mà lưu chuỗi gốc thì dữ liệu vẫn bẩn. Lưu `normalized`.
- **Tên miền đồng hình.** "раypal.com" với chữ Kirin trông như "paypal.com". Punycode làm lộ ra (`xn--...`), nên hiển thị dạng punycode khi tên miền trộn nhiều hệ chữ.
- **Tên miền cấp cao mới.** `.shop`, `.online`, `.xn--...` đều hợp lệ; đừng kiểm theo danh sách đuôi cố định.
- **IDN trong phần trước @.** Địa chỉ như "nguyễn@x.vn" hợp lệ theo chuẩn SMTPUTF8 nhưng nhiều hệ thống gửi thư chưa hỗ trợ; bật `allowUnicodeLocal` chỉ khi hệ thống của bạn gửi được.
- **`new URL` khác nhau giữa môi trường.** Node và các trình duyệt hiện đại theo chuẩn WHATWG; môi trường cũ có thể khác ở các trường hợp hiếm.

## Dùng trong dự án

```ts
import { checkEmail, isInteger, isValidUrl } from './lib/commerceStrings';

function validateProduct(form: { link: string; contact: string; stock: string }) {
  const errors: Record<string, string> = {};
  if (!isValidUrl(form.link)) errors.link = 'Link cần bắt đầu bằng http:// hoặc https:// và có tên miền đầy đủ';
  const email = checkEmail(form.contact);
  if (!email.ok) errors.contact = `Email chưa đúng: ${email.reason}`;
  if (!isInteger(form.stock)) errors.stock = 'Số lượng là số nguyên không âm';
  return { errors, clean: { ...form, link: form.link.trim(), contact: email.normalized ?? form.contact } };
}
```

Chạy cùng hàm này ở server để client và server không lệch nhau.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { checkEmail, isInteger, isValidUrl, legacy } from './commerceStrings';

describe('commerceStrings', () => {
  it('URL có mã hoá phần trăm: bản gốc từ chối, bản mới nhận', () => {
    expect(legacy.isValidUrl('https://shop.vn/a%20b')).toBe(false);
    expect(isValidUrl('https://shop.vn/a%20b')).toBe(true);
    expect(isValidUrl('HTTPS://shop.vn')).toBe(true);
  });

  it('host sai: bản gốc nhận, bản mới từ chối', () => {
    for (const u of ['https://a..b.com/x', 'https://-x.com']) {
      expect(legacy.isValidUrl(u)).toBe(true);
      expect(isValidUrl(u)).toBe(false);
    }
  });

  it('tên miền tiếng Việt và localhost', () => {
    expect(isValidUrl('https://cửahàng.vn/sp')).toBe(true);
    expect(isValidUrl('http://localhost:5173')).toBe(false);
    expect(isValidUrl('http://localhost:5173', { allowLocalhost: true })).toBe(true);
  });

  it('email: cắt khoảng trắng, punycode, chặn nhãn bắt đầu bằng gạch nối', () => {
    expect(checkEmail(' lan@shop.vn ')).toEqual({ ok: true, normalized: 'lan@shop.vn' });
    expect(checkEmail('lan@cửahàng.vn').normalized?.startsWith('lan@xn--')).toBe(true);
    expect(legacy.isValidEmail('a@-x.com')).toBe(true);
    expect(checkEmail('a@-x.com').ok).toBe(false);
    expect(checkEmail('lan..tran@shop.vn').ok).toBe(false);
  });

  it('số nguyên: số 0 đứng đầu, dấu, giới hạn an toàn', () => {
    expect(legacy.isInteger('007')).toBe(true);
    expect(isInteger('007')).toBe(false);
    expect(isInteger('007', { allowLeadingZero: true })).toBe(true);
    expect(isInteger('-5', { allowSign: true })).toBe(true);
    expect(legacy.isInteger('12345678901234567890')).toBe(true);
    expect(isInteger('12345678901234567890')).toBe(false);
  });
});
```
:::

## So với thư viện và chuẩn web

- **WHATWG URL Standard** là thuật toán mà `new URL` cài đặt; `URL.canParse(s)` kiểm nhanh mà không cần `try/catch` trên môi trường mới.
- **Chuẩn HTML** định nghĩa "valid email address" cho `<input type="email">` bằng một regex cố ý chặt hơn RFC 5322; `input.checkValidity()` dùng nó.
- **`validator.js`** có `isEmail`, `isURL`, `isFQDN` với nhiều tuỳ chọn (cho phép localhost, bắt buộc TLD, cho phép UTF-8 phần trước @), được dùng rộng rãi ở cả client và server.
- **Zod, Valibot** có `.email()`, `.url()`; theo tôi biết `.url()` của Zod dựa vào `new URL`, nên nhận cả scheme như `mailto:` nếu không giới hạn thêm.
- Trong series: [Validate số thẻ với BIN, Luhn và sửa lỗi gõ](/blogs/facebook-card-validation), [Code point hay UTF-16](/blogs/facebook-codepoint-offset-bugs), [Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities).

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
- **#324 Kiểm link, email và số trong form bán hàng** (bài này)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




