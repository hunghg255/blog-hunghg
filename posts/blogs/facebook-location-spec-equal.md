---
title: 'Học từ Facebook #294: So hai vùng nhắm quảng cáo để bật nút Lưu: so như tập hợp, ghim gom theo ô 0,001 độ, thiếu đơn vị khác có đơn vị, và danh sách rỗng một bên là bằng'
description: 'Trình chỉnh vùng nhắm quảng cáo của Facebook cần biết người dùng có thật sự đổi gì không. adsTargetingLocationAreLocationSpecEqual so quốc gia và vùng như tập hợp, thành phố theo bán kính, ghim toạ độ theo ô làm tròn. Bài này đọc cách so đó, ba chỗ nó thấy "không đổi" khi có đổi (và ngược lại), và viết lại với so bán kính theo mét, ghép ghim theo khoảng cách và giá trị mặc định rõ ràng.'
date: '2026-12-24T18:40'
series: facebook
seriesOrder: 294
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-location-spec-equal.png
tags: ['facebook', 'ads', 'equality', 'geo', 'forms']
---

Nút Lưu chỉ nên sáng khi có gì để lưu. Hộp thoại "Bạn có thay đổi chưa lưu" chỉ nên hiện khi thật sự có. Cả hai cần một phép so "hai cấu hình có như nhau không", và phép so đó khó hơn `JSON.stringify(a) === JSON.stringify(b)` ở chỗ: thứ tự không quan trọng, đơn vị có thể thiếu, và hai toạ độ lệch nhau một phần triệu độ vẫn là một chỗ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `adsTargetingLocationAreLocationSpecEqual` so hai cấu hình vùng nhắm mục tiêu (location spec) của quảng cáo: quốc gia, nhóm quốc gia, vùng, mã bưu chính, thành phố có bán kính, ghim toạ độ tuỳ chọn, loại vị trí ("sống ở", "gần đây", "đang du lịch tới") và cờ mở rộng vùng. Mỗi loại có một cách so riêng, viết trong một câu `switch`. Phần lớn đúng; ba chỗ thì không.

> [!TIP]
> **Tóm tắt**
> - Mỗi trường được đổi thành một object `{ khoá: giá trị }` rồi so bằng `areEqual`, nên thứ tự trong mảng không quan trọng. Đây là phần làm tốt.
> - Thành phố so cặp `[bán kính || 0, đơn vị]`, nên "10" và "10 dặm" khác nhau dù API hiểu là một.
> - Ghim toạ độ dùng khoá là vĩ độ, kinh độ làm tròn tới 0,001 độ. Hai ghim cùng ô (khoảng 110 m) thì ghim sau **đè** ghim trước; dời ghim trong ô cũng coi như không đổi.
> - `location_types` rỗng ở một bên thì coi như bằng, nên chuyển từ "mặc định" sang "đang du lịch tới" không bật nút Lưu.
> - Cờ mở rộng vùng so bằng `==`, nên `undefined` và `false` khác nhau.
> - Bản viết lại: so bán kính sau khi đổi ra mét với đơn vị mặc định, ghép ghim như một túi (multiset) theo khoảng cách, và thay "rỗng một bên" bằng giá trị mặc định cụ thể.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/location-spec-equal" title="Demo So hai vùng nhắm quảng cáo" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/location-spec-equal" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/locationSpecEqual.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/locationSpecEqual.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Cấu hình đã lưu trong demo: Việt Nam và Thái Lan, TP.HCM bán kính 10 dặm, một ghim "Cửa hàng Q1" bán kính 1 km. Mỗi nút áp một thay đổi lên bản đã lưu: "Đảo thứ tự quốc gia", "Thêm ghim thứ hai cách 55 m", "Dời ghim lên 78 m", 'Bỏ chữ "mile" ở bán kính thành phố', 'Chọn "đang du lịch tới"'. Dòng "Thật ra: …" nói thay đổi đó có thật không và mỗi bản thấy gì. Ô "Nút Lưu" là bật hay tắt, "Trường khác" là các trường bị coi là đổi. Bản mới bật nút Lưu đúng ba lần (hai thay đổi ghim và loại vị trí); bấm "Bật lỗi gốc" thì nút chỉ bật khi bỏ chữ "mile", tức đúng lần không có gì đổi.

## Facebook làm thế nào?

Mỗi loại trường có một cách đổi sang object rồi so. Rút gọn, tên đặt lại:

```js
// adsTargetingLocationAreLocationSpecEqual (rút gọn, tên đặt lại)
function areLocationSpecsEqual(a, b) {
  if (a === b) return true;
  return FIELDS.every((field) => {
    switch (field) {
      case 'location_expansion':
        return (a[field] || {}).allowed == (b[field] || {}).allowed;
      case 'location_types': {
        const A = toSet(a[field] || []), B = toSet(b[field] || []);
        return !Object.keys(A).length || !Object.keys(B).length || areEqual(A, B);
      }
      case 'countries':
        return areEqual(toSet(a[field] || []), toSet(b[field] || []));
      case 'regions': case 'zips': /* ...và nhiều loại vùng khác */
        return areEqual(toSet((a[field] || []).map((x) => x.key)), toSet((b[field] || []).map((x) => x.key)));
      case 'cities':
        return areEqual(byKey(a[field], (c) => [c.radius || 0, c.distance_unit]),
                        byKey(b[field], (c) => [c.radius || 0, c.distance_unit]));
      case 'custom_locations':
        return areEqual(byPinCell(a[field]), byPinCell(b[field]));
    }
  });
}
```

Khoá của ghim là toạ độ làm tròn:

```js
function byPinCell(list = []) {
  const out = {};
  for (const p of list) {
    const key = isMultiCity(p) ? multiCityKey(p)
      : keyFromCoordinates(Math.round(p.latitude * 1e3), Math.round(p.longitude * 1e3));
    out[key] = [p.radius, p.distance_unit, p.min_population, p.max_population];
  }
  return out;
}
```

## Bên trong: khoá của object quyết định cái gì là "một"

Cách đổi mảng thành `{ khoá: true }` biến so mảng thành so tập hợp: thứ tự mất đi, phần tử trùng gộp lại. Với quốc gia và mã vùng, đó đúng là nghĩa mong muốn. Với ghim, gộp phần tử trùng là sai: hai cửa hàng cách nhau 55 m làm tròn ra cùng một khoá, và ghim thứ hai đè ghim thứ nhất trong object. Cấu hình có hai ghim và cấu hình có một ghim trông giống hệt nhau, nên thêm ghim thứ hai không bật nút Lưu.

Làm tròn tới 0,001 độ là ô khoảng 111 m theo chiều bắc nam (và hẹp hơn theo chiều đông tây khi xa xích đạo). Ô có biên cố định, nên hai điểm cách nhau 1 m ở hai bên biên thuộc hai ô, còn hai điểm cách nhau 100 m giữa ô thì chung ô. Dời ghim 78 m về phía bắc trong demo vẫn ở cùng ô và bị coi là không đổi.

Thành phố so `[radius || 0, distance_unit]`. Bán kính không ghi đơn vị được API hiểu theo đơn vị mặc định (theo tôi biết, Marketing API dùng dặm cho `cities`), nhưng phép so không biết điều đó: `[10, undefined]` khác `[10, 'mile']`. Kết quả ngược với ghim: thay đổi chỉ là cách viết lại bật nút Lưu.

`location_types` rỗng nghĩa là "dùng mặc định", nên tác giả cho rỗng một bên là bằng để cấu hình cũ không ghi loại vị trí không bị coi là khác. Nhưng điều đó cũng làm mọi lựa chọn mới so với cấu hình cũ đều "bằng", kể cả lựa chọn khác hẳn mặc định như "đang du lịch tới".

## Viết lại

::: spoiler `src/lib/locationSpecEqual.ts`: so vùng nhắm theo nghĩa, có dung sai và giá trị mặc định
```ts /**
 * So hai cấu hình vùng nhắm mục tiêu quảng cáo theo nghĩa, không theo thứ tự:
 * dùng để biết người dùng có thật sự đổi gì không (bật/tắt nút Lưu, cảnh báo khi rời trang).
 *
 * Viết lại từ adsTargetingLocationAreLocationSpecEqual. `legacy: true` giữ cách cũ:
 * ghim toạ độ gom theo ô làm tròn 3 chữ số thập phân (hai ghim chung ô thì ghim sau đè ghim trước),
 * thiếu đơn vị khác với có đơn vị, `location_types` rỗng một bên là coi như bằng.
 */

export type DistanceUnit = 'mile' | 'kilometer';

export interface KeyedLocation {
  key: string;
  name?: string;
  radius?: number;
  distance_unit?: DistanceUnit;
}

export interface CustomLocation {
  latitude: number;
  longitude: number;
  radius?: number;
  distance_unit?: DistanceUnit;
  name?: string;
}

export interface LocationSpec {
  countries?: string[];
  regions?: KeyedLocation[];
  zips?: KeyedLocation[];
  cities?: KeyedLocation[];
  custom_locations?: CustomLocation[];
  location_types?: string[];
  location_expansion?: { allowed?: boolean };
}

export interface CompareOptions {
  legacy?: boolean;
  /** Đơn vị khi bán kính không ghi đơn vị. Đặt theo API bạn dùng. */
  defaultUnit?: DistanceUnit;
  /** Hai ghim cách nhau không quá chừng này mét thì coi là một chỗ. */
  pinToleranceMeters?: number;
  /** Bán kính chênh không quá chừng này mét thì coi là bằng (sau khi đổi đơn vị). */
  radiusToleranceMeters?: number;
  /** Danh sách rỗng nghĩa là dùng giá trị này (tôi đoán bản gốc cũng hiểu như vậy). */
  defaultLocationTypes?: string[];
  defaultExpansionAllowed?: boolean;
}

const MILE = 1609.344;
const EARTH = 6_371_000;

export function toMeters(radius: number | undefined, unit: DistanceUnit | undefined, defaultUnit: DistanceUnit): number {
  const r = radius ?? 0;
  return (unit ?? defaultUnit) === 'mile' ? r * MILE : r * 1000;
}

/** Khoảng cách xấp xỉ (equirectangular), đủ chính xác cho vài trăm mét. */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.hypot(x, y) * EARTH;
}

/** Khoá ô của bản cũ: làm tròn vĩ độ, kinh độ tới 0,001 độ (khoảng 110 m theo vĩ độ). */
export function legacyCellKey(c: CustomLocation): string {
  return `${Math.round(c.latitude * 1e3)}:${Math.round(c.longitude * 1e3)}`;
}

const sameSet = (a: Iterable<string>, b: Iterable<string>) => {
  const A = new Set(a);
  const B = new Set(b);
  if (A.size !== B.size) return false;
  for (const x of A) if (!B.has(x)) return false;
  return true;
};

const sameRecord = (a: Record<string, unknown[]>, b: Record<string, unknown[]>) => {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k in b && a[k].length === b[k].length && a[k].every((v, i) => v === b[k][i]));
};

function legacyDiff(a: LocationSpec, b: LocationSpec): string[] {
  const out: string[] = [];
  if ((a.location_expansion ?? {}).allowed != (b.location_expansion ?? {}).allowed) out.push('location_expansion');
  const ta = a.location_types ?? [];
  const tb = b.location_types ?? [];
  if (ta.length && tb.length && !sameSet(ta, tb)) out.push('location_types');
  if (!sameSet(a.countries ?? [], b.countries ?? [])) out.push('countries');
  for (const f of ['regions', 'zips'] as const) {
    if (!sameSet((a[f] ?? []).map((x) => x.key), (b[f] ?? []).map((x) => x.key))) out.push(f);
  }
  const cityMap = (list: KeyedLocation[] = []) => {
    const m: Record<string, unknown[]> = {};
    for (const c of list) m[c.key] = [c.radius || 0, c.distance_unit];
    return m;
  };
  if (!sameRecord(cityMap(a.cities), cityMap(b.cities))) out.push('cities');
  const pinMap = (list: CustomLocation[] = []) => {
    const m: Record<string, unknown[]> = {};
    for (const c of list) m[legacyCellKey(c)] = [c.radius, c.distance_unit];
    return m;
  };
  if (!sameRecord(pinMap(a.custom_locations), pinMap(b.custom_locations))) out.push('custom_locations');
  return out;
}

/** Ghép từng ghim bên này với một ghim còn trống bên kia (cùng chỗ, cùng bán kính). Đếm cả ghim trùng. */
function samePins(a: CustomLocation[], b: CustomLocation[], o: Required<Omit<CompareOptions, 'legacy'>>): boolean {
  if (a.length !== b.length) return false;
  const used = new Array<boolean>(b.length).fill(false);
  for (const p of a) {
    const rp = toMeters(p.radius, p.distance_unit, o.defaultUnit);
    const j = b.findIndex(
      (q, k) =>
        !used[k] &&
        distanceMeters(p, q) <= o.pinToleranceMeters &&
        Math.abs(toMeters(q.radius, q.distance_unit, o.defaultUnit) - rp) <= o.radiusToleranceMeters,
    );
    if (j === -1) return false;
    used[j] = true;
  }
  return true;
}

/** Trả về tên các trường khác nhau; mảng rỗng nghĩa là hai cấu hình như nhau. */
export function diffLocationSpecs(a: LocationSpec, b: LocationSpec, opts: CompareOptions = {}): string[] {
  if (a === b) return [];
  if (opts.legacy) return legacyDiff(a, b);
  const o = {
    defaultUnit: opts.defaultUnit ?? 'mile',
    pinToleranceMeters: opts.pinToleranceMeters ?? 5,
    radiusToleranceMeters: opts.radiusToleranceMeters ?? 1,
    defaultLocationTypes: opts.defaultLocationTypes ?? ['home', 'recent'],
    defaultExpansionAllowed: opts.defaultExpansionAllowed ?? false,
  };
  const out: string[] = [];
  const exp = (s: LocationSpec) => s.location_expansion?.allowed ?? o.defaultExpansionAllowed;
  if (exp(a) !== exp(b)) out.push('location_expansion');
  const types = (s: LocationSpec) => (s.location_types?.length ? s.location_types : o.defaultLocationTypes);
  if (!sameSet(types(a), types(b))) out.push('location_types');
  if (!sameSet(a.countries ?? [], b.countries ?? [])) out.push('countries');
  for (const f of ['regions', 'zips'] as const) {
    if (!sameSet((a[f] ?? []).map((x) => x.key), (b[f] ?? []).map((x) => x.key))) out.push(f);
  }
  const cityMeters = (list: KeyedLocation[] = []) => {
    const m = new Map<string, number>();
    for (const c of list) m.set(c.key, toMeters(c.radius, c.distance_unit, o.defaultUnit));
    return m;
  };
  const ca = cityMeters(a.cities);
  const cb = cityMeters(b.cities);
  if (ca.size !== cb.size || [...ca].some(([k, r]) => !cb.has(k) || Math.abs(cb.get(k)! - r) > o.radiusToleranceMeters)) out.push('cities');
  if (!samePins(a.custom_locations ?? [], b.custom_locations ?? [], o)) out.push('custom_locations');
  return out;
}

export function areLocationSpecsEqual(a: LocationSpec, b: LocationSpec, opts: CompareOptions = {}): boolean {
  return diffLocationSpecs(a, b, opts).length === 0;
}
```
:::

## Đi qua code

**Trả về danh sách trường khác thay vì một boolean.** `diffLocationSpecs` trả `['custom_locations', 'location_types']`, đủ để vừa bật nút Lưu vừa đánh dấu phần nào đã sửa. `areLocationSpecsEqual` chỉ kiểm danh sách rỗng.

**`CompareOptions` cho mọi giá trị mặc định.** `defaultUnit` (mặc định dặm), `defaultLocationTypes` (mặc định home và recent, tôi đoán đó cũng là ý của bản gốc khi coi danh sách rỗng là bằng), `defaultExpansionAllowed` (false). Trường thiếu được thay bằng mặc định trước khi so, nên "thiếu" và "đúng bằng mặc định" là một, còn "khác mặc định" là khác.

**`toMeters`** đổi bán kính ra mét với đơn vị mặc định. Thành phố so bán kính theo mét với dung sai `radiusToleranceMeters` (1 m), nên "10" và "10 mile" bằng nhau, "16,09 km" và "10 mile" cũng bằng nhau.

**`samePins` ghép như túi.** Hai danh sách phải cùng độ dài. Với mỗi ghim bên trái, tìm một ghim bên phải **chưa dùng**, cách không quá `pinToleranceMeters` (5 m) và bán kính chênh không quá 1 m. Không còn ô cố định, không còn đè. Độ phức tạp O(n²), không đáng kể với vài chục ghim.

**`distanceMeters`** dùng xấp xỉ equirectangular: nhân hiệu kinh độ với cos của vĩ độ trung bình. Với khoảng cách vài trăm mét, sai số không đáng kể so với Haversine.

**`legacy: true`** dựng lại đúng cách gom ô, cặp `[radius || 0, unit]`, luật "rỗng một bên" và `==`.

## Tại sao không làm cách khác?

- **`JSON.stringify` hai bên.** Nhạy với thứ tự mảng và thứ tự khoá; đảo hai quốc gia là "có đổi".
- **So sâu (deep equal) có sắp xếp mảng.** Đúng thứ tự nhưng vẫn sai đơn vị, sai toạ độ lệch số thực, sai giá trị mặc định.
- **Giữ cờ "đã chạm vào" (dirty flag) cho mỗi trường.** Đơn giản và nhanh, nhưng sửa rồi sửa lại về như cũ vẫn bật nút Lưu. Nhiều form dùng cờ dirty cho cảnh báo rời trang và phép so cho nút Lưu.
- **Làm tròn ít hơn (1e5, khoảng 1 m).** Giảm lỗi gộp ghim nhưng vẫn có biên ô; dung sai theo khoảng cách không có biên.

## Edge case và cạm bẫy

- **Dung sai không bắc cầu.** A cách B 4 m, B cách C 4 m, nhưng A cách C 8 m. Với ghép tham lam, thứ tự duyệt có thể làm một cặp đáng ghép bị bỏ lỡ khi các ghim dày đặc. Với ghim cách nhau ít nhất vài chục mét (trường hợp thật), điều này không xảy ra; nếu cần chắc chắn, dùng ghép cặp hai phía (bipartite matching).
- **Ghim gần kinh tuyến 180°** cho hiệu kinh độ gần 360°. Vùng nhắm ở Fiji hay Alaska cần chuẩn hoá hiệu về [-180, 180].
- **Ghim nhiều thành phố** (multi-city) ở bản gốc dùng khoá riêng; bản viết lại không mô phỏng loại này.
- **Đơn vị mặc định phụ thuộc API.** Đặt `defaultUnit` theo tài liệu của API bạn dùng, đừng đoán.
- **Server mới là nguồn sự thật.** Phép so phía client chỉ để bật tắt nút và cảnh báo; sau khi lưu, đọc lại cấu hình từ server làm mốc so mới.

## Dùng trong dự án

```ts
import { diffLocationSpecs } from './locationSpecEqual';

const changed = diffLocationSpecs(saved, draft, { defaultUnit: 'mile' });
saveButton.disabled = changed.length === 0;
for (const field of changed) highlightSection(field); // đánh dấu phần đã sửa

window.onbeforeunload = changed.length ? () => true : null;
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { diffLocationSpecs, distanceMeters, type LocationSpec } from './locationSpecEqual';

const PIN = { latitude: 10.7766, longitude: 106.7009, radius: 1, distance_unit: 'kilometer' as const };
const SAVED: LocationSpec = {
  countries: ['VN', 'TH'],
  cities: [{ key: 'hcm', radius: 10, distance_unit: 'mile' }],
  custom_locations: [PIN],
};
const both = (b: LocationSpec) => [diffLocationSpecs(SAVED, b, { legacy: true }), diffLocationSpecs(SAVED, b)];

describe('locationSpecEqual', () => {
  it('đảo thứ tự quốc gia không phải là đổi', () => {
    expect(both({ ...SAVED, countries: ['TH', 'VN'] })).toEqual([[], []]);
  });

  it('ghim thứ hai cùng ô không bị đè', () => {
    const second = { ...PIN, latitude: 10.777, longitude: 106.7012 };
    expect(distanceMeters(PIN, second)).toBeGreaterThan(50);
    expect(both({ ...SAVED, custom_locations: [PIN, second] })).toEqual([[], ['custom_locations']]);
  });

  it('dời ghim 78 m là có đổi', () => {
    expect(both({ ...SAVED, custom_locations: [{ ...PIN, latitude: 10.7773 }] })).toEqual([[], ['custom_locations']]);
  });

  it('thiếu đơn vị dùng đơn vị mặc định', () => {
    expect(both({ ...SAVED, cities: [{ key: 'hcm', radius: 10 }] })).toEqual([['cities'], []]);
    expect(diffLocationSpecs(SAVED, { ...SAVED, cities: [{ key: 'hcm', radius: 16.09344, distance_unit: 'kilometer' }] })).toEqual([]);
  });

  it('chọn loại vị trí khác mặc định là có đổi', () => {
    expect(both({ ...SAVED, location_types: ['travel_in'] })).toEqual([[], ['location_types']]);
    expect(diffLocationSpecs(SAVED, { ...SAVED, location_types: ['recent', 'home'] })).toEqual([]);
  });
});
```
:::

## So với thư viện và chuẩn web

- **React Hook Form** và **Formik** có `isDirty` dựa trên so sâu giá trị hiện tại với giá trị ban đầu; với dữ liệu có đơn vị và toạ độ, bạn vẫn phải chuẩn hoá trước khi so.
- **Turf.js** có `distance` (Haversine) và `booleanEqual` cho hình học GeoJSON; `booleanEqual` so chính xác toạ độ, không có dung sai.
- **Meta Marketing API** (theo tài liệu công khai) mô tả các trường `geo_locations` như `cities`, `custom_locations`, `location_types`; tôi không kiểm lại giá trị mặc định cụ thể ở bản API hiện tại.
- Trong series: [vòng tròn mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles), [so sâu và so có thứ tự](/blogs/facebook-deep-equals-vs-compare), [bit "đã xem" khi sửa hàng loạt](/blogs/facebook-bulk-edit-seen-bits).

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
- **#294 So hai vùng nhắm quảng cáo** (bài này)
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




