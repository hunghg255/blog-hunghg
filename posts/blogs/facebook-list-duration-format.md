---
title: 'Học từ Facebook #137: "Lan, Minh và Hoa" và "1 giờ và 5 phút", ghép chuỗi để dịch được'
description: 'intlList của Facebook ghép một danh sách bằng hai mẫu dịch: mẫu "giữa" ({previous items}, {following items}) và mẫu "cuối" ({list of items} và {last item}), gập từ trái sang phải, và mục có thể là phần tử React. DurationFormatter có ba kiểu thời lượng: "1:05:09" cho nhãn video, "1 giờ và 5 phút" bằng chữ và bản làm tròn xuống phút. Bài này đi qua cả hai, chỉ ra vì sao formatShort in ra "2:05.040000000000006" với giây lẻ, và so với Intl.ListFormat và Intl.DurationFormat.'
date: '2026-12-13T23:30'
series: facebook
seriesOrder: 137
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-list-duration-format.png
tags: ['facebook', 'i18n', 'intl', 'formatting', 'react']
---

"Lan, Minh và 3 người khác đã bày tỏ cảm xúc". "Video dài 1 giờ và 5 phút". Hai câu này trông như chỉ cần `join(', ')` và vài phép chia, nhưng giao diện Facebook chạy bằng hàng chục ngôn ngữ, và ở mỗi ngôn ngữ chữ nối, dấu câu, số nhiều đều khác. Tiếng Anh có "and" với dấu phẩy Oxford tuỳ văn phong; tiếng Nhật nối bằng dấu "、"; tiếng Việt không có số nhiều nhưng tiếng Anh thì "1 minute" khác "2 minutes".

Hai module nhỏ trong bundle giải bài này: `intlList` (danh sách) và `DurationFormatter` (`252.js`, thời lượng). Cả hai đều không tự viết chữ nối nào: mọi mẩu chữ là một chuỗi `fbt` mà dịch giả quyết định.

> [!TIP]
> **Tóm tắt**
> - **Danh sách = gập bằng hai mẫu**: mẫu "giữa" ghép phần đã có với mục tiếp theo, mẫu "cuối" ghép với mục cuối. Mỗi mẫu là một chuỗi dịch có hai chỗ trống. Dịch giả quyết định cả dấu phẩy lẫn chữ "và".
> - **Mục có thể là phần tử React**: `fbt` ghép tham số mà không ép thành chuỗi, nên "**Lan**, **Minh** và **Hoa**" với tên là link vẫn đúng.
> - **Thời lượng bằng chữ giữ tối đa hai đơn vị**: từ 1 giờ là "giờ và phút" (bỏ giây), từ 1 phút là "phút và giây", dưới đó là "giây". Số nhiều nằm trong chuỗi dịch (nhánh `_1` và `*`).
> - **`formatShort` không làm tròn giây**: 65.5 ra `1:05.5`, 125.04 ra `2:05.040000000000006`, số âm ra `-1:59:55`.
> - **Ngày nay**: `Intl.ListFormat` cho chuỗi, `Intl.DurationFormat` cho thời lượng (chưa có trong Node 22). Cần chèn phần tử React thì vẫn phải tự gập như bản gốc.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/list-duration" title="Demo list-duration" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/list-duration" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/listDuration.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/listDuration.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### intlList

`intlList(items, conjunction, delimiter)` nhận một mảng, một kiểu nối (`AND`, `OR`, `NONE`) và một kiểu phân cách (`COMMA`, `SEMICOLON`):

```js
// rút gọn từ intlList
let acc = items[0];
for (let i = 1; i < n - 1; i++)
  acc = fbt('{previous items}, {following items}', { 'previous items': acc, 'following items': items[i] });
return fbt('{list of items} và {last item}', { 'list of items': acc, 'last item': items[n - 1] });
```

Bản trong bundle là tiếng Việt vì `fbt` được biên dịch theo ngôn ngữ của người dùng: chuỗi nguồn tiếng Anh `"{list of items} and {last item}"` đã được thay bằng bản dịch ngay lúc build, và trình duyệt chỉ nhận bản dịch.

Với `NONE` thì mẫu cuối giống mẫu giữa (`{list of items}, {last item}`), với `SEMICOLON` thì đổi dấu phẩy thành chấm phẩy. Danh sách rỗng trả chuỗi rỗng, một mục trả chính mục đó, kiểu nối lạ thì `invariant` ném lỗi.

### DurationFormatter

Ba hàm công khai:

- **`formatShort(sec)`**: `"5:09"`, `"1:05:09"`. Giờ chỉ hiện khi có, phút đệm 0 chỉ khi có giờ. Dùng cho nhãn thời lượng trên ảnh thu nhỏ video (`VideoDuration.react` gọi `formatShort(this.props.duration)`).
- **`formatTime(sec)`**: bằng chữ. Từ 3600 trở lên gọi `_formatHours` ("1 giờ và 5 phút"), từ 60 trở lên gọi `_formatMinutes` ("2 phút và 3 giây"), dưới đó `_formatSeconds`. Đơn vị nhỏ bằng 0 thì bỏ: 3600 là "1 giờ".
- **`formatTimeWithMinuteGranularity(sec)`**: như trên nhưng dưới 1 giờ thì chỉ phút, làm tròn xuống.

Mỗi câu là một chuỗi `fbt` có hai tham số số nhiều. Bản dịch tiếng Việt vẫn giữ đủ bốn nhánh (`1 giờ và 1 phút`, `1 giờ và {minute} phút`, ...) vì cấu trúc nhánh đến từ chuỗi nguồn tiếng Anh, nơi "hour" và "hours" khác nhau.

## Bên trong: vì sao gập bằng mẫu, không nối chuỗi

Cách dễ nhất là `items.slice(0, -1).join(', ') + ' và ' + last`. Nó sai ở ba chỗ:

1. **Chữ "và" và dấu phẩy là văn bản cần dịch.** Viết cứng trong code thì dịch giả không thấy. Đưa vào chuỗi dịch có chỗ trống thì người dịch tiếng Anh tự thêm dấu phẩy Oxford nếu văn phong cần, người dịch tiếng Nhật đổi thành "、" và "と".
2. **Thứ tự có thể đảo.** Mẫu `{list of items} và {last item}` cho phép một ngôn ngữ viết `{last item}` trước nếu ngữ pháp đòi hỏi. Nối chuỗi thì thứ tự bị khoá trong code.
3. **Mục không phải lúc nào cũng là chuỗi.** Trong hộp thoại cảm xúc, mỗi tên là một link tới trang cá nhân. `join` biến phần tử React thành `"[object Object]"`. `fbt` nhận tham số là node React và trả về một fragment có chữ nối xen giữa.

Gập từ trái sang phải với mẫu "giữa" có thêm một lợi ích: với ba mục, kết quả là `fbt(fbt(A, B), C)`, mỗi lớp chỉ có hai chỗ trống. Dịch giả không phải dịch riêng "danh sách 3 mục", "danh sách 4 mục".

## Bên trong: giây lẻ và số âm trong formatShort

Thân hàm, viết lại cho dễ đọc:

```js
const h = Math.floor(sec / 3600); sec -= h * 3600;
const m = Math.floor(sec / 60);   sec -= m * 60;
sec = sec % 60;                    // không làm tròn
return (h ? h + ':' : '') + (!h || m >= 10 ? m : '0' + m) + ':' + (sec >= 10 ? sec : '0' + sec);
```

Không có chỗ nào làm tròn giây. Thời lượng từ thẻ `<video>` (`video.duration`) gần như luôn có phần lẻ. Chạy nguyên văn công thức trong Node:

| Đầu vào | Kết quả |
|---|---|
| `65.5` | `1:05.5` |
| `125.04` | `2:05.040000000000006` |
| `-5` | `-1:59:55` |
| `NaN` | `NaN:0NaN` |

`125.04 - 120` ra `5.040000000000006` vì sai số dấu phẩy động. Số âm thì `Math.floor(-5 / 3600)` là `-1`, rồi `-5 - (-3600)` là `3595` giây, ra "-1 giờ 59 phút 55 giây". Nơi gọi trong Facebook có lẽ đã làm tròn trước khi truyền vào; nhưng hàm không tự bảo vệ, và người dùng lại sẽ không tự làm tròn.

## Viết lại

::: spoiler `src/lib/listDuration.ts`: ghép danh sách bằng mẫu, nhãn thời lượng, thời lượng bằng chữ
```ts
/**
 * "Lan, Minh và Hoa", "1 giờ và 5 phút", "1:05:09": ghép danh sách và
 * thời lượng theo ngôn ngữ, mỗi mẩu là một chuỗi dịch riêng.
 *
 * Viết lại từ ý tưởng của intlList và DurationFormatter trong code Facebook.
 * Bản gốc dùng fbt (mỗi mẫu như "{list of items} và {last item}" là một
 * chuỗi được dịch); ở đây thay bằng bảng mẫu nhỏ cho vi và en.
 */

export type Conjunction = 'and' | 'or' | 'none';
export type Delimiter = 'comma' | 'semicolon';

export interface ListMessages {
  /** Ghép phần đầu với một mục ở giữa. */
  middle: Record<Delimiter, string>;
  /** Ghép phần đầu với mục cuối. */
  last: Record<Conjunction, string> & { noneSemicolon: string };
}

/** Mẫu có {a} và {b}. Bản gốc cũng là mẫu hai chỗ trống, dịch được từng cái. */
export const LIST_MESSAGES: Record<'vi' | 'en', ListMessages> = {
  vi: {
    middle: { comma: '{a}, {b}', semicolon: '{a}; {b}' },
    last: { and: '{a} và {b}', or: '{a} hoặc {b}', none: '{a}, {b}', noneSemicolon: '{a}; {b}' },
  },
  en: {
    middle: { comma: '{a}, {b}', semicolon: '{a}; {b}' },
    last: { and: '{a} and {b}', or: '{a} or {b}', none: '{a}, {b}', noneSemicolon: '{a}; {b}' },
  },
};

/** Điền mẫu nhưng giữ nguyên kiểu của a và b (chuỗi, phần tử React...). */
function fill<T>(tpl: string, a: Array<T | string>, b: T | string): Array<T | string> {
  const out: Array<T | string> = [];
  for (const piece of tpl.split(/(\{a\}|\{b\})/)) {
    if (piece === '{a}') out.push(...a);
    else if (piece === '{b}') out.push(b);
    else if (piece) out.push(piece);
  }
  return out;
}

/**
 * Ghép danh sách thành mảng các mẩu. Mục có thể là phần tử React: hàm không
 * nối chuỗi, chỉ chèn chữ nối vào giữa.
 *
 * Cách ghép giống bản gốc: gập từ trái sang phải bằng mẫu "giữa", rồi ghép
 * mục cuối bằng mẫu "cuối". Vì vậy dịch giả quyết định cả dấu phẩy lẫn chữ
 * "và"; tiếng Anh muốn có dấu phẩy Oxford thì sửa mẫu, không sửa code.
 */
export function formatListParts<T>(items: readonly T[], opts: { conjunction?: Conjunction; delimiter?: Delimiter; locale?: 'vi' | 'en' } = {}): Array<T | string> {
  const msg = LIST_MESSAGES[opts.locale ?? 'vi'];
  const conj = opts.conjunction ?? 'and';
  const delim = opts.delimiter ?? 'comma';
  if (items.length === 0) return [];
  if (items.length === 1) return [items[0]];
  let acc: Array<T | string> = [items[0]];
  for (let i = 1; i < items.length - 1; i++) acc = fill(msg.middle[delim], acc, items[i]);
  const lastTpl = conj === 'none' && delim === 'semicolon' ? msg.last.noneSemicolon : msg.last[conj];
  return fill(lastTpl, acc, items[items.length - 1]);
}

export function formatList(items: readonly string[], opts?: Parameters<typeof formatListParts>[1]): string {
  return formatListParts(items, opts).join('');
}

/** Dùng API chuẩn khi có: Intl.ListFormat (không ghép được phần tử React). */
export function formatListIntl(items: readonly string[], locale: string, conjunction: Exclude<Conjunction, 'none'> = 'and'): string {
  return new Intl.ListFormat(locale, { type: conjunction === 'and' ? 'conjunction' : 'disjunction' }).format(items);
}

// ------------------------------------------------------------------ thời lượng

/**
 * "1:05:09" cho nhãn thời lượng video. Giờ chỉ hiện khi có; phút chỉ đệm 0
 * khi có giờ ("5:09" nhưng "1:05:09").
 *
 * Bản gốc lấy giây bằng `a % 60` mà không làm tròn, nên số giây lẻ đi thẳng
 * vào chuỗi: 65.5 thành "1:05.5", 125.04 thành "2:05.040000000000006". Số âm
 * thì Math.floor(-5 / 3600) = -1 và ra "-1:59:55". Ở đây làm tròn xuống và
 * đặt dấu trừ ở ngoài.
 */
export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '--:--';
  const sign = totalSeconds < 0 ? '-' : '';
  let s = Math.floor(Math.abs(totalSeconds));
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const mm = h && m < 10 ? '0' + m : String(m);
  const ss = s < 10 ? '0' + s : String(s);
  return sign + (h ? `${h}:` : '') + `${mm}:${ss}`;
}

/** Bản đúng nguyên văn công thức gốc, để demo và test so sánh. */
export function legacyFormatShort(a: number): string {
  const b = Math.floor(a / 3600);
  a -= b * 3600;
  const c = Math.floor(a / 60);
  a -= c * 60;
  a = a % 60;
  let d = b ? b + ':' : '';
  d += !b || c >= 10 ? String(c) : '0' + c;
  d += ':';
  d += a >= 10 ? String(a) : '0' + a;
  return d;
}

type Unit = 'hour' | 'minute' | 'second';

const UNIT_WORDS: Record<'vi' | 'en', Record<Unit, { one: string; other: string }>> = {
  vi: { hour: { one: 'giờ', other: 'giờ' }, minute: { one: 'phút', other: 'phút' }, second: { one: 'giây', other: 'giây' } },
  en: { hour: { one: 'hour', other: 'hours' }, minute: { one: 'minute', other: 'minutes' }, second: { one: 'second', other: 'seconds' } },
};

function unit(n: number, u: Unit, locale: 'vi' | 'en'): string {
  // Tiếng Việt không có số nhiều; tiếng Anh có "one"/"other". Bản gốc để fbt
  // lo việc này bằng nhánh "_1" và "*" cho từng tham số.
  const form = new Intl.PluralRules(locale).select(n) === 'one' ? 'one' : 'other';
  return `${n} ${UNIT_WORDS[locale][u][form]}`;
}

const AND: Record<'vi' | 'en', string> = { vi: 'và', en: 'and' };

/**
 * Thời lượng bằng chữ, giữ tối đa hai đơn vị lớn nhất như bản gốc:
 * từ 1 giờ: "giờ và phút" (bỏ giây); từ 1 phút: "phút và giây"; dưới đó: "giây".
 * Đơn vị bằng 0 thì bỏ: 3600 là "1 giờ", không phải "1 giờ và 0 phút".
 */
export function formatDurationWords(totalSeconds: number, locale: 'vi' | 'en' = 'vi', opts: { minuteGranularity?: boolean } = {}): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pair = (a: string, b?: string) => (b ? `${a} ${AND[locale]} ${b}` : a);
  if (h > 0) return pair(unit(h, 'hour', locale), m ? unit(m, 'minute', locale) : undefined);
  if (opts.minuteGranularity) return unit(m, 'minute', locale);
  if (m > 0) return pair(unit(m, 'minute', locale), s ? unit(s, 'second', locale) : undefined);
  return unit(s, 'second', locale);
}
```
:::

## Đi qua code

- **`LIST_MESSAGES`** là bảng mẫu nhỏ cho `vi` và `en`, thay cho `fbt`. Mỗi mẫu có `{a}` và `{b}`.
- **`fill(tpl, a, b)`** tách mẫu theo `{a}` và `{b}` rồi chèn **mảng** thay vì nối chuỗi, nên giữ nguyên kiểu của từng mục.
- **`formatListParts`** gập giống bản gốc và trả về mảng các mẩu. Trong React chỉ cần `<>{parts}</>` (thêm `key` nếu cần). **`formatList`** là bản nối thành chuỗi.
- **`formatListIntl`** gọi `Intl.ListFormat` khi chỉ có chuỗi. Chuẩn này không có kiểu "không chữ nối"; gần nhất là `type: 'unit'` (ví dụ "A, B, C" trong tiếng Anh), nên bản viết lại chỉ nhận `and` và `or`.
- **`formatClock`** làm tròn xuống giây, đặt dấu trừ ở ngoài và trả `--:--` cho `NaN` hoặc vô cực. **`legacyFormatShort`** là công thức nguyên văn để demo so sánh.
- **`formatDurationWords`** giữ tối đa hai đơn vị như `formatTime`, dùng `Intl.PluralRules` để chọn "minute" hay "minutes". Tuỳ chọn `minuteGranularity` cho hành vi của `formatTimeWithMinuteGranularity`, kể cả chỗ dưới 60 giây ra "0 phút".

## Tại sao không làm cách khác?

**`Intl.ListFormat`.** Đúng cho chuỗi thuần và có sẵn dữ liệu cho mọi ngôn ngữ CLDR: `new Intl.ListFormat('vi').format(['A','B','C'])` ra `"A, B và C"`, bản `en` ra `"A, B, and C"`. Có cả `formatToParts`, trả về các mẩu `element` và `literal`, từ đó có thể ghép lại với phần tử React bằng cách thay từng `element` theo thứ tự. Facebook không dùng vì có trước khi API này phổ biến (Safari 14.1, năm 2021), và vì `fbt` cho dịch giả kiểm soát từng câu.

**`Intl.DurationFormat`.** `new Intl.DurationFormat('vi', { style: 'long' }).format({ hours: 1, minutes: 5 })` cho thời lượng bằng chữ theo CLDR. Đã có ở Chrome và Safari mới, nhưng Node 22 chưa có, nên code chạy cả ở server cần đường lùi.

**Thư viện như `pretty-ms`, `humanize-duration`.** Gọn, nhiều ngôn ngữ, nhưng mỗi thư viện có bảng dịch riêng. Đặt câu đó cạnh các câu khác trong ứng dụng thì giọng văn có thể không khớp với bản dịch của đội.

## Edge case và cạm bẫy

- **"0 phút".** `formatTimeWithMinuteGranularity(45)` ra "0 phút". Có thể là chủ ý ("chưa tới 1 phút"), nhưng nên hiện "dưới 1 phút" thì rõ hơn.
- **Giây lẻ vào nhãn.** Luôn làm tròn trước khi hiển thị. Làm tròn xuống hay làm tròn gần nhất thì chọn một cách và dùng khắp nơi, nếu không thanh tiến trình có thể ghi "1:00" trong khi nhãn ghi "0:59".
- **Danh sách hai mục.** Vòng lặp mẫu giữa không chạy, chỉ dùng mẫu cuối: "A và B". Đúng với tiếng Việt; tiếng Anh với dấu phẩy Oxford thì "A and B" không có dấu phẩy, và mẫu cuối đúng ở 2 mục sẽ sai ở 3 mục nếu dịch giả viết cứng ", and". `Intl.ListFormat` có mẫu riêng cho 2 mục (`pair` trong CLDR) để tránh chuyện này; bản gập hai mẫu thì không.
- **"Và 3 người khác".** Danh sách rút gọn có mục cuối là một cụm số nhiều, cần mẫu có tham số số nhiều riêng, không phải `intlList`.
- **Thời lượng âm.** Tua ngược hoặc đếm ngược có thể truyền số âm. Quyết định trước: hiện dấu trừ, hiện 0, hay ném lỗi.

## Dùng trong dự án

```tsx
import { formatListParts, formatClock, formatDurationWords } from './listDuration';

function ReactorsLine({ users }: { users: { id: string; name: string }[] }) {
  const parts = formatListParts(
    users.map((u) => <a key={u.id} href={`/u/${u.id}`}>{u.name}</a>),
  );
  return <p>{parts} đã thích bài viết này.</p>;
}

function VideoBadge({ duration }: { duration: number }) {
  return (
    <span className="badge" aria-label={formatDurationWords(duration)}>
      {formatClock(duration)}
    </span>
  );
}
```

Nhãn ngắn `1:05:09` cho mắt, câu bằng chữ cho trình đọc màn hình: "một giờ không năm phút không chín giây" khó nghe hơn nhiều so với "1 giờ và 5 phút".

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { formatList, formatListParts, formatClock, legacyFormatShort, formatDurationWords } from './listDuration';

describe('ghép danh sách', () => {
  it('gập bằng mẫu giữa và mẫu cuối', () => {
    expect(formatList(['Lan', 'Minh', 'Hoa'])).toBe('Lan, Minh và Hoa');
    expect(formatList(['Lan', 'Minh'], { conjunction: 'or' })).toBe('Lan hoặc Minh');
    expect(formatList(['a', 'b', 'c'], { conjunction: 'none', delimiter: 'semicolon' })).toBe('a; b; c');
    expect(formatList([])).toBe('');
  });

  it('giữ nguyên mục không phải chuỗi', () => {
    const a = { id: 1 };
    const b = { id: 2 };
    expect(formatListParts([a, b])).toEqual([a, ' và ', b]);
  });
});

describe('thời lượng', () => {
  it('nhãn ngắn làm tròn và xử lý số lạ', () => {
    expect(formatClock(65.5)).toBe('1:05');
    expect(formatClock(3909)).toBe('1:05:09');
    expect(formatClock(-5)).toBe('-0:05');
    expect(formatClock(NaN)).toBe('--:--');
  });

  it('công thức gốc để lọt giây lẻ', () => {
    expect(legacyFormatShort(125.04)).toBe('2:05.040000000000006');
    expect(legacyFormatShort(-5)).toBe('-1:59:55');
  });

  it('bằng chữ, tối đa hai đơn vị', () => {
    expect(formatDurationWords(3725)).toBe('1 giờ và 2 phút');
    expect(formatDurationWords(3725, 'en')).toBe('1 hour and 2 minutes');
    expect(formatDurationWords(61, 'en')).toBe('1 minute and 1 second');
    expect(formatDurationWords(3600)).toBe('1 giờ');
    expect(formatDurationWords(45, 'vi', { minuteGranularity: true })).toBe('0 phút');
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Intl.ListFormat`**: kiểu `conjunction`, `disjunction`, `unit`; độ dài `long`, `short`, `narrow`; có `formatToParts`. Dữ liệu CLDR có mẫu riêng cho 2 mục, mục đầu, giữa và cuối.
- **`Intl.DurationFormat`**: chuẩn ECMA-402 cho thời lượng, nhận object `{ hours, minutes, seconds }`, có kiểu `digital` ("1:05:09") và `long`. Chưa có ở Node 22.
- **`fbt`** là mã nguồn mở (facebook/fbt), làm i18n bằng cách biên dịch chuỗi có tham số và số nhiều tại lúc build. Các thư viện cùng ý tưởng: ICU MessageFormat (`{count, plural, one {...} other {...}}`) qua `formatjs`/`react-intl`, `i18next`.
- Trong series: [#104](/blogs/facebook-locale-validation-bugs) (lỗi định dạng số theo locale), [#117](/blogs/facebook-relative-timestamp) ("5 phút trước"), [#124](/blogs/facebook-compact-number) (rút gọn số "1,2K"), [#128](/blogs/facebook-video-thumbnails) (ảnh thu nhỏ video, nơi nhãn thời lượng xuất hiện).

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
- **#137 Ghép danh sách và thời lượng để dịch được** (bài này)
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




