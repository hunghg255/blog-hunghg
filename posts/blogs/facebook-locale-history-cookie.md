---
title: 'Học từ Facebook #307: Nhớ các ngôn ngữ đã chọn trong một cookie: xoá trùng chỉ khi hai mục kề nhau, slice(1, 5) bỏ kết quả nên danh sách không bao giờ ngắn lại, và tới 4096 byte thì lịch sử đứng yên'
description: 'IntlUtils.appendCookieLocaleHistory trong Facebook ghi thêm ngôn ngữ người dùng vừa chọn vào cookie lh, dự định giữ năm mục gần nhất. Bài này đọc vòng xoá trùng chỉ so hai mục kề nhau, dòng cắt bớt gọi slice rồi bỏ kết quả, và hệ quả: chuyển qua lại hai ngôn ngữ 683 lần là cookie chạm giới hạn 4096 byte, trình duyệt từ chối ghi, lịch sử không đổi nữa. Bản viết lại là danh sách gần đây đúng nghĩa, có giới hạn mục, ngân sách byte và kiểm định dạng khi đọc.'
date: '2026-12-24T20:50'
series: facebook
seriesOrder: 307
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-locale-history-cookie.png
tags: ['facebook', 'cookie', 'i18n', 'mru', 'javascript']
---

Trang đăng nhập của Facebook có một dòng ngôn ngữ ở cuối: "Tiếng Việt · English (US) · 日本語 · …". Chọn một ngôn ngữ, trang tải lại theo ngôn ngữ đó. Chưa đăng nhập thì không có tài khoản để lưu lựa chọn, nên trang ghi vào cookie: một cookie `locale` cho ngôn ngữ hiện tại, và một cookie `lh` (tôi đoán là "locale history") cho các ngôn ngữ đã chọn trước đó.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hàm `appendCookieLocaleHistory` trong module `IntlUtils` ghi cookie `lh`, dài chưa tới 15 dòng. Có một hằng số 5 và một lời gọi `slice(1, 5)`, nên ý định rõ ràng là giữ năm mục gần nhất. Nhưng kết quả của `slice` bị bỏ đi, và vòng xoá trùng chỉ so hai mục kề nhau, nên cookie phình mãi.

> [!TIP]
> **Tóm tắt**
> - Đọc `lh`, tách theo dấu phẩy, đẩy ngôn ngữ mới vào cuối, xoá trùng, cắt còn năm mục, ghi lại. Ghi cookie là việc duy nhất thật sự xảy ra đúng.
> - Vòng xoá trùng `if (e[d] == e[d + 1]) e.splice(d, 1)` chỉ bắt hai mục giống nhau đứng cạnh nhau, và vẫn tăng chỉ số sau `splice` nên bỏ sót mục kế tiếp. Chọn Tiếng Việt, English, Tiếng Việt, English… là mỗi lần thêm một mục.
> - `e.length >= 5 && e.slice(1, 5)`: `slice` trả mảng mới, không đổi `e`, kết quả không gán vào đâu.
> - Mỗi lần chọn thêm 6 byte. Tới lần thứ 683, cookie vượt 4096 byte, trình duyệt từ chối ghi, và mọi lần chọn sau đó không còn được ghi lại. Trước lúc đó, cookie đi kèm mọi request.
> - Bản viết lại: đọc có kiểm định dạng, xoá mọi lần xuất hiện cũ, giới hạn mục và ngân sách byte, và một kho cookie giả từ chối như trình duyệt để test.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/locale-history-cookie" title="Demo Lịch sử ngôn ngữ trong cookie" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/locale-history-cookie" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/localeHistory.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/localeHistory.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo giữ hai cookie trong bộ nhớ, một ghi theo bản gốc, một theo bản mới. Bấm "Tiếng Việt", "English (US)", "Tiếng Việt": dòng "Bản gốc" ghi `vi_VN,en_US,vi_VN`, dòng "Bản mới" ghi `en_US,vi_VN`, và ô "Mục trùng trong cookie gốc" lên 1. Bấm "Đổi qua lại 10 lần" để thấy cookie gốc dài ra mười mục còn cookie mới vẫn hai mục. Bấm "Đổi qua lại 700 lần": log ghi bản gốc bị từ chối từ một lần nào đó trong đợt (tổng cộng là lần thứ 683 nếu bắt đầu từ cookie trống), ô "Byte cookie (gốc / mới)" dừng ở khoảng 4091 cho bản gốc. Sau đó bấm "日本語": cookie gốc không đổi, cookie mới có `ja_JP` ở cuối. "Cookie bị sửa tay" ghi một giá trị có mảnh rỗng và một mảnh lạ, để xem bản mới bỏ những mảnh đó khi đọc.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// IntlUtils.appendCookieLocaleHistory (rút gọn, tên đặt lại)
function appendLocaleHistory(locale) {
  const NAME = 'lh', MAX = 5;
  const raw = Cookie.get(NAME);
  let list = [];
  if (raw != null && raw != '') {
    list = raw.split(',');
    list.push(locale);
    for (let i = 0; i < list.length - 1; i++)
      if (list[i] == list[i + 1]) list.splice(i, 1);       // chỉ so hai mục kề nhau
    list.length >= MAX && list.slice(1, MAX);              // kết quả bị bỏ
  } else {
    list.push(locale);
  }
  Cookie.set(NAME, list.toString());
}

function setCookieLocale(locale, oldLocale, uri, referrer = 'unknown', index = null) {
  Cookie.setWithoutCheckingUserConsent_DANGEROUS('locale', locale);
  this.appendLocaleHistory(locale);
  logLocaleSwitch({ newLocale: locale, oldLocale, index, referrer });
  goURI(uri);
}
```

Hàm ghi cookie `locale` bỏ qua bước kiểm đồng ý cookie, với cái tên cố ý báo động. Tôi đoán cookie ngôn ngữ được xếp vào loại thiết yếu (không có nó trang không hiển thị đúng ngôn ngữ người dùng vừa chọn). `lh` thì đi qua `Cookie.set` thường.

## Bên trong: ba dòng, ba chỗ hụt

**Ý định.** Một danh sách "gần đây" (MRU, most recently used) có năm mục: chọn một ngôn ngữ thì nó lên vị trí mới nhất, mục cũ nhất rơi ra khi đủ năm. Tôi đoán máy chủ đọc `lh` để đưa các ngôn ngữ người dùng hay chọn lên đầu dòng ngôn ngữ ở trang đăng nhập; phần đọc không có trong bundle tôi đọc.

**1. Xoá trùng chỉ cho mục kề nhau.** Mục mới luôn ở cuối, nên vòng lặp chỉ bắt được trường hợp chọn lại đúng ngôn ngữ vừa chọn (`…,vi_VN,vi_VN`). Một ngôn ngữ đã có ở đầu danh sách không bị xoá khi được chọn lại. Đổi qua lại hai ngôn ngữ, mỗi lần thêm một mục, và danh sách thành `vi_VN,en_US,vi_VN,en_US,…`.

**2. `splice` trong vòng `for` tăng dần.** Sau `list.splice(i, 1)`, phần tử ở `i + 1` dồn về `i`, nhưng vòng lặp tăng `i`, nên phần tử đó không được so với phần tử kế nó. Với `en_US,en_US,en_US` thêm `en_US`, vòng lặp xoá hai lần và để lại `en_US,en_US`. Trong dùng bình thường, mỗi lần chỉ thêm một mục, nên tối đa có một cặp trùng ở cuối và lỗi này không lộ; nó chỉ lộ với cookie đã có sẵn trùng (do lỗi khác, hay do bị sửa tay). Cách thường dùng là duyệt ngược, hoặc không `splice` trong vòng lặp mà lọc ra mảng mới.

**3. `slice` không đổi mảng.** `slice(1, 5)` trả bốn mục từ vị trí 1 tới 4, mảng `list` giữ nguyên. Dòng này nằm trong một biểu thức `&&` không gán vào đâu, nên linter cũng khó bắt (biểu thức có dạng "gọi hàm nếu điều kiện đúng", một kiểu viết hay gặp sau khi nén code). Kể cả nếu gán lại, `slice(1, 5)` giữ bốn mục cũ nhất sau mục đầu, bỏ mất chính mục vừa thêm ở cuối; ý đúng là `slice(-5)`.

**Hệ quả: 4096 byte.** Mã ngôn ngữ dạng `vi_VN` dài 5 byte, cộng dấu phẩy là 6. Trình duyệt giới hạn một cookie (tên, dấu bằng và giá trị) ở 4096 byte. Sau 682 lần đổi, giá trị dài 4091 byte; lần thứ 683 vượt giới hạn, và trình duyệt bỏ qua lệnh ghi một cách im lặng, không ném lỗi. Từ đó trở đi, `lh` không bao giờ đổi nữa: lịch sử đứng yên ở 682 mục đầu tiên. Trước khi chạm giới hạn, cookie vài KB đi kèm mọi request tới tên miền mà nó thuộc về (nếu cookie đặt cho đường dẫn gốc, như cách thường làm), kể cả request ảnh và script.

## Viết lại

::: spoiler `src/lib/localeHistory.ts`: danh sách ngôn ngữ gần đây trong cookie, có giới hạn và kiểm định dạng
```ts /**
 * Lịch sử ngôn ngữ đã chọn, lưu trong một cookie: bản viết lại ý tưởng của
 * IntlUtils.appendCookieLocaleHistory (Facebook). Viết lại từ đầu.
 * Hàm `legacyAppend` mô phỏng hành vi bản gốc để so sánh.
 */

/** Mã ngôn ngữ kiểu Facebook: "vi_VN", "en_US", "ja_JP". Chỉ chấp nhận đúng dạng này. */
export const LOCALE_TAG = /^[a-z]{2,3}_[A-Z]{2}$/;

export interface HistoryOptions {
  /** Giữ tối đa bao nhiêu mục. Mặc định 5. */
  max?: number;
  /** Ngân sách byte cho giá trị cookie. Mặc định 200, xa giới hạn 4096 của trình duyệt. */
  maxBytes?: number;
}

export interface ParsedHistory {
  list: string[];
  /** Những mảnh bị bỏ vì sai dạng (cookie bị sửa tay, phiên bản cũ ghi dạng khác…). */
  dropped: string[];
}

/** Đọc giá trị cookie thành danh sách sạch: bỏ mảnh rỗng, sai dạng và trùng (giữ lần mới nhất). */
export function parseHistory(raw: string | null | undefined): ParsedHistory {
  const dropped: string[] = [];
  const list: string[] = [];
  if (!raw) return { list, dropped };
  for (const piece of raw.split(',')) {
    const tag = piece.trim();
    if (tag === '') continue;
    if (!LOCALE_TAG.test(tag)) {
      dropped.push(tag);
      continue;
    }
    const at = list.indexOf(tag);
    if (at !== -1) list.splice(at, 1);
    list.push(tag);
  }
  return { list, dropped };
}

const byteLength = (s: string) => new TextEncoder().encode(s).length;

/**
 * Thêm một ngôn ngữ: xoá mọi lần xuất hiện cũ, đẩy vào cuối (cuối = mới nhất, giữ đúng thứ tự
 * của cookie cũ để server đọc không phải đổi), rồi cắt còn `max` mục mới nhất và vừa ngân sách byte.
 */
export function pushLocale(list: readonly string[], locale: string, options: HistoryOptions = {}): string[] {
  const { max = 5, maxBytes = 200 } = options;
  if (!LOCALE_TAG.test(locale)) throw new RangeError(`Mã ngôn ngữ không hợp lệ: ${JSON.stringify(locale)}`);
  const next = list.filter((x) => x !== locale);
  next.push(locale);
  let out = next.slice(-max);
  while (out.length > 1 && byteLength(out.join(',')) > maxBytes) out = out.slice(1);
  return out;
}

/** Mới nhất trước, để hiện "Gần đây: Tiếng Việt · English…". */
export const recentFirst = (list: readonly string[]) => [...list].reverse();

export interface CookieJar {
  get(name: string): string | null;
  /** Trả về false khi trình duyệt từ chối (quá lớn). */
  set(name: string, value: string): boolean;
}

/** Kho cookie trong bộ nhớ, từ chối giá trị quá 4096 byte như trình duyệt (tính cả tên). */
export function memoryJar(limit = 4096): CookieJar & { dump(): Record<string, string>; rejected: number } {
  const store = new Map<string, string>();
  const jar = {
    rejected: 0,
    get: (name: string) => store.get(name) ?? null,
    set(name: string, value: string) {
      if (byteLength(name) + 1 + byteLength(value) > limit) {
        jar.rejected++;
        return false;
      }
      store.set(name, value);
      return true;
    },
    dump: () => Object.fromEntries(store),
  };
  return jar;
}

/** Đọc, thêm, ghi lại. Trả về danh sách đã ghi và những mảnh đã bỏ khi đọc. */
export function recordLocale(jar: CookieJar, locale: string, options: HistoryOptions = {}, name = 'lh') {
  const { list, dropped } = parseHistory(jar.get(name));
  const next = pushLocale(list, locale, options);
  const saved = jar.set(name, next.join(','));
  return { list: next, dropped, saved };
}

// ---------- Mô phỏng bản gốc ----------

/**
 * Hành vi bản gốc (rút gọn): tách bằng dấu phẩy, push vào cuối, xoá trùng chỉ khi hai phần tử
 * KỀ NHAU, và vòng lặp vẫn tăng chỉ số sau splice nên bỏ sót phần tử kế. Dòng cắt bớt gọi
 * `slice` nhưng bỏ kết quả, nên danh sách không bao giờ ngắn lại.
 */
export function legacyAppend(raw: string | null, locale: string): string {
  let e: string[] = [];
  if (raw !== null && raw !== undefined && raw != '') {
    e = raw.split(',');
    e.push(locale);
    for (let d = 0; d < e.length - 1; d++) if (e[d] == e[d + 1]) e.splice(d, 1);
    if (e.length >= 5) e.slice(1, 5); // kết quả bị bỏ
  } else e.push(locale);
  return e.toString();
}

/** Ghi bằng hành vi bản gốc vào một kho cookie. */
export function legacyRecord(jar: CookieJar, locale: string, name = 'lh') {
  const value = legacyAppend(jar.get(name), locale);
  const saved = jar.set(name, value);
  return { value, saved };
}

/** Đếm trùng trong một giá trị cookie: số mục trừ số mục khác nhau. */
export function duplicateCount(raw: string | null) {
  if (!raw) return 0;
  const parts = raw.split(',');
  return parts.length - new Set(parts).size;
}
```
:::

## Đi qua code

**`parseHistory(raw)`** tách theo dấu phẩy, bỏ mảnh rỗng, bỏ mảnh không khớp `/^[a-z]{2,3}_[A-Z]{2}$/` (ghi vào `dropped`), và xoá trùng bằng cách giữ lần xuất hiện cuối. Cookie là dữ liệu người dùng sửa được; mọi thứ đọc từ cookie phải được kiểm như dữ liệu từ ngoài vào. Đọc qua hàm này, một cookie đã phình (`vi_VN,en_US,vi_VN,…`) cũng thu về đúng hai mục, nên bản viết lại sửa luôn cookie cũ ở lần ghi đầu tiên.

**`pushLocale(list, locale, { max, maxBytes })`** lọc bỏ mọi lần xuất hiện của `locale`, đẩy vào cuối, rồi `slice(-max)`. Thứ tự "cuối là mới nhất" giữ nguyên như cookie cũ, để phía máy chủ đọc không phải đổi. Sau đó bỏ mục cũ nhất cho tới khi giá trị vừa `maxBytes` (mặc định 200, xa giới hạn 4096): ngân sách byte là chốt chặn thứ hai, phòng khi định dạng mục sau này dài hơn. Mã ngôn ngữ sai định dạng thì ném `RangeError` ngay ở chỗ ghi.

**`recentFirst(list)`** đảo lại để hiển thị, mới nhất trước.

**`memoryJar(limit)`** là kho cookie trong bộ nhớ, từ chối giá trị vượt 4096 byte (tính cả tên) và đếm số lần từ chối, đúng như trình duyệt. Không có nó, test chạy với kho không giới hạn và không bao giờ thấy được hệ quả lớn nhất của lỗi.

**`recordLocale(jar, locale)`** gói đọc, thêm, ghi; trả cả `saved` để người gọi biết lần ghi có thành công không.

**`legacyAppend`, `legacyRecord`, `duplicateCount`** giữ hành vi bản gốc và đếm mục trùng cho demo.

## Tại sao không làm cách khác?

**`localStorage` thay cho cookie.** Nếu chỉ phía trình duyệt cần lịch sử, `localStorage` hợp hơn: không đi kèm request, giới hạn vài MB. Nhưng ở đây máy chủ cần biết ngôn ngữ để render trang đăng nhập trước khi JavaScript chạy, nên cookie là đúng chỗ. Cái sai không phải là chọn cookie, mà là để cookie không có giới hạn.

**`Set` để xoá trùng.** `[...new Set([...list, locale])]` giữ lần xuất hiện đầu tiên, nên ngôn ngữ chọn lại không được đưa lên mới nhất. Muốn MRU thì phải xoá rồi thêm, như `pushLocale`.

**Mã hoá giá trị.** Mã ngôn ngữ chỉ có chữ và gạch dưới, đều hợp lệ trong giá trị cookie. Nếu sau này mục có ký tự khác (dấu phẩy, dấu chấm phẩy, khoảng trắng), dùng `encodeURIComponent` cho từng mục và kiểm định dạng khi đọc, không tách tay.

**Ghi cả object JSON.** `JSON.stringify` cho cookie dễ mở rộng nhưng dài hơn, và dấu phẩy, ngoặc kép cần mã hoá. Với một danh sách mã ngắn, chuỗi phân tách bằng dấu phẩy là đủ.

## Edge case và cạm bẫy

- **Ghi cookie thất bại im lặng.** `document.cookie = …` không báo lỗi khi bị từ chối (quá lớn, bị chặn bởi cài đặt, thuộc tính sai). Muốn chắc, đọc lại ngay sau khi ghi và so.
- **Tổng dung lượng cookie theo tên miền.** Ngoài giới hạn mỗi cookie, trình duyệt còn giới hạn số cookie mỗi tên miền và tổng kích thước header (máy chủ thường từ chối header quá 8 hay 16 KB). Một cookie phình có thể làm cả trang trả lỗi 400 với một số máy chủ hay CDN.
- **Hai tab cùng ghi.** Tab A đọc, tab B đọc, A ghi, B ghi: lần ghi của A mất. Với lịch sử ngôn ngữ thì chấp nhận được; với dữ liệu quan trọng hơn thì cần khoá hoặc máy chủ làm nguồn sự thật.
- **Mã ngôn ngữ kiểu BCP 47.** Nếu hệ thống chuyển sang `vi-VN` hay `zh-Hant-TW`, regex phải đổi theo; `Intl.getCanonicalLocales` là cách kiểm chuẩn cho dạng có gạch ngang.
- **Dọn cookie cũ đã phình.** Cookie đã chạm 4096 byte vẫn đọc được bình thường, chỉ không ghi được giá trị dài hơn. Bản viết lại đọc nó, thu về vài mục, rồi ghi giá trị ngắn, nên lần ghi thành công và cookie tự lành.

## Dùng trong dự án

```ts
import { parseHistory, recentFirst, recordLocale, type CookieJar } from './lib/localeHistory';

const browserJar: CookieJar = {
  get: (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? null,
  set(name, value) {
    document.cookie = `${name}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
    return browserJar.get(name) === value; // đọc lại để biết trình duyệt có nhận không
  },
};

export function switchLocale(locale: string) {
  document.cookie = `locale=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  const { saved } = recordLocale(browserJar, locale, { max: 5 });
  if (!saved) console.warn('Không ghi được lịch sử ngôn ngữ');
  location.reload();
}

export const recentLocales = () => recentFirst(parseHistory(browserJar.get('lh')).list);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { duplicateCount, legacyAppend, legacyRecord, memoryJar, parseHistory, pushLocale, recordLocale } from './localeHistory';

describe('localeHistory', () => {
  it('bản gốc chỉ xoá trùng kề nhau và bỏ sót sau splice', () => {
    expect(legacyAppend('vi_VN,en_US,vi_VN', 'en_US')).toBe('vi_VN,en_US,vi_VN,en_US');
    expect(legacyAppend('en_US,en_US,en_US', 'en_US')).toBe('en_US,en_US');
  });

  it('bản gốc không bao giờ cắt bớt', () => {
    let raw: string | null = null;
    for (let i = 0; i < 10; i++) raw = legacyAppend(raw, i % 2 ? 'en_US' : 'vi_VN');
    expect(raw!.split(',')).toHaveLength(10);
    expect(duplicateCount(raw)).toBe(8);
  });

  it('danh sách gần đây đúng nghĩa: chọn lại thì lên mới nhất, tối đa 5', () => {
    let list: string[] = [];
    for (const l of ['vi_VN', 'en_US', 'ja_JP', 'fr_FR', 'de_DE', 'th_TH', 'en_US']) list = pushLocale(list, l);
    expect(list).toEqual(['ja_JP', 'fr_FR', 'de_DE', 'th_TH', 'en_US']);
    expect(() => pushLocale(list, 'vi')).toThrow(RangeError);
  });

  it('đọc cookie bỏ mảnh rỗng, mảnh lạ và trùng', () => {
    expect(parseHistory('vi_VN,,<x>,en_US,vi_VN, ja_JP ')).toEqual({ list: ['en_US', 'vi_VN', 'ja_JP'], dropped: ['<x>'] });
  });

  it('bản gốc chạm 4096 byte ở lần thứ 683 rồi đứng yên', () => {
    const jar = memoryJar();
    let n = 0;
    while (legacyRecord(jar, n % 2 ? 'en_US' : 'vi_VN').saved) n++;
    expect(n + 1).toBe(683);
    const frozen = jar.get('lh');
    legacyRecord(jar, 'ja_JP');
    expect(jar.get('lh')).toBe(frozen);
  });

  it('bản mới chạy mãi vẫn nhỏ, và chữa được cookie đã phình', () => {
    const jar = memoryJar();
    jar.set('lh', Array.from({ length: 600 }, (_, i) => (i % 2 ? 'en_US' : 'vi_VN')).join(','));
    const r = recordLocale(jar, 'ja_JP');
    expect(r.saved).toBe(true);
    expect(jar.get('lh')).toBe('vi_VN,en_US,ja_JP');
    for (let i = 0; i < 2000; i++) recordLocale(jar, i % 2 ? 'en_US' : 'vi_VN');
    expect(jar.rejected).toBe(0);
  });
});
```
:::

## So với thư viện và chuẩn web

- **RFC 6265** (cookie) khuyến nghị trình duyệt hỗ trợ ít nhất 4096 byte mỗi cookie; các trình duyệt lớn dùng đúng con số đó làm giới hạn trên, nên không có chỗ dư.
- **Cookie Store API** (`cookieStore.set`) trả Promise và báo lỗi khi ghi thất bại, khác `document.cookie` im lặng; theo tôi biết đã có ở Chromium và gần đây ở các trình duyệt khác, cần kiểm tra lại.
- **`js-cookie`** là thư viện đọc ghi cookie phổ biến, lo phần mã hoá; giới hạn kích thước vẫn là việc của bạn.
- **Header `Accept-Language`** và `navigator.languages` cho biết ngôn ngữ trình duyệt ưu tiên, không cần cookie, nhưng không phản ánh lựa chọn người dùng vừa bấm trên trang.
- Trong series: [danh sách "gần đây" không nhảy](/blogs/facebook-sticker-picker), [cookie theo bảng chính sách](/blogs/facebook-small-infra-cookie-hash-idle), [DPR vào cookie cho ảnh @2x](/blogs/facebook-dpr-cookie-secret-redaction).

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
- **#307 Lịch sử ngôn ngữ trong cookie** (bài này)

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




