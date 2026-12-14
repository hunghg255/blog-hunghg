---
title: 'Học từ Facebook #271: Biến props thành khoá cache, mảng so theo nội dung, object so theo danh tính'
description: 'Selector có cache cần một khoá cho mỗi bộ props. JSON.stringify thì chậm, mất undefined và NaN, và coi hai object khác nhau là một. So danh tính thì một mảng mới cùng nội dung làm trượt cache. makeStringifier của Facebook đứng giữa: số, chuỗi, boolean dùng chính giá trị; mảng một tầng thành JSON của khoá từng phần tử; object khác nhận một số thứ tự nhớ trong LRU. Bài này đọc nó, ba chỗ nhỏ (case NaN không bao giờ khớp, "1" và 1 cùng khoá, sửa mảng tại chỗ không đổi khoá), và viết lại có test.'
date: '2026-12-18T17:50'
series: facebook
seriesOrder: 271
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-props-stringifier-key.png
tags: ['facebook', 'memoization', 'cache', 'selector', 'javascript']
---

Một selector tốn kém (lọc vài nghìn chiến dịch quảng cáo theo trạng thái, gom số liệu theo ngày) thường được cache theo props: cùng props thì trả kết quả cũ. Câu hỏi là "cùng props" nghĩa là gì.

- So **danh tính** (`===`): nhanh, đúng với dữ liệu bất biến, nhưng component cha tạo `ids={[1, 2, 3]}` mới mỗi lần render là trượt cache mỗi lần.
- So **nội dung** (`JSON.stringify` hoặc so sâu): bắt được mảng mới cùng nội dung, nhưng chậm với object lớn, làm mất `undefined`, biến `NaN` thành `null`, và coi hai object khác nhau có cùng nội dung là một.

`makeStringifier` trong code quảng cáo của Facebook chọn đường giữa, và trả về một chuỗi để làm khoá cho bất kỳ cache nào. [#68](/blogs/facebook-multikey-memo-interning) đã đọc cách cache theo nhiều khoá bằng cây Map; bài này đọc một cách khác: gói nhiều khoá thành một chuỗi.

> [!TIP]
> **Tóm tắt**
> - `makeStringifier(hash)` trả một hàm `props => chuỗi`. `hash` chọn phần props cần cho khoá, ví dụ `p => [p.ids, p.filter]`.
> - `undefined`, `null`, `Infinity`, `-Infinity` (và lẽ ra cả `NaN`) có chuỗi canh gác riêng với tiền tố ngẫu nhiên.
> - Số, chuỗi, boolean dùng `toString()`.
> - Mảng ở tầng đầu thành JSON của khoá từng phần tử, nên `[1, 2]` tạo mới vẫn cùng khoá.
> - Object khác (và mảng ở tầng sâu hơn) nhận một số thứ tự theo danh tính, nhớ trong LRU 1000 phần tử.
> - Ba chỗ nhỏ: `case NaN` không bao giờ khớp; `"1"` và `1` cùng khoá; khoá của mảng được nhớ theo danh tính nên sửa mảng tại chỗ không đổi khoá.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/props-stringifier" title="Demo khoá cache từ props" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/props-stringifier" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/propsStringifier.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/propsStringifier.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một selector nhận `{ ids, filter }` và cache theo khoá; nhật ký in khoá (tiền tố được rút thành `#`). Bấm "Cùng props" hai lần: lần đầu tính, lần sau trúng cache. Bấm "Mảng mới cùng nội dung": vẫn trúng, vì demo so mảng theo nội dung tới tầng hai. Bấm "Object mới cùng nội dung": trượt, vì object được so theo danh tính. Bấm "Sửa mảng tại chỗ" rồi "Cùng props": mảng đã có thêm phần tử nhưng khoá cũ vẫn được trả, kết quả cũ bị dùng lại. Ba nút "['1']", "[1]", "[NaN]" cho thấy khoá của từng loại; bấm "Bật lỗi gốc" để thấy `['1']` và `[1]` cùng khoá và `NaN` thành chữ "NaN". "Kho: LRU 1000" đổi sang "WeakMap". "Lần tính lại" và "Lần trúng cache" đếm số lần.

## Facebook làm thế nào?

Rút gọn, đặt lại tên:

```js
// makeStringifier (rút gọn, tên đặt lại)
const PREFIX = '<chuỗi ngẫu nhiên 16 ký tự>';
const UNDEF = PREFIX + '-1', NUL = PREFIX + '-2', NAN = PREFIX + '-3',
      INF = PREFIX + '-4', NEG_INF = PREFIX + '-5';

function makeStringifier(hash = (p) => p) {
  let next = 6;
  const cache = new LRUKeyedCache((o) => o);        // khoá theo danh tính, mặc định 1000 phần tử

  function key(v, depth) {
    switch (v) {
      case undefined: return UNDEF;
      case null:      return NUL;
      case NaN:       return NAN;                    // không bao giờ khớp
      case Infinity:  return INF;
      case -Infinity: return NEG_INF;
      default:
        switch (typeof v) {
          case 'boolean': case 'string': case 'number':
            return v.toString();
          default: {
            let k = cache.get(v);
            if (k == null) {
              if (typeof v === 'object' && depth > 0 && Array.isArray(v)) {
                k = JSON.stringify(v.map((x) => key(x, depth - 1)));
              }
              if (k == null) k = PREFIX + '-' + next++;
              cache.set(v, k);
            }
            return k;
          }
        }
    }
  }
  return (props) => key(hash(props), 1);
}
```

Nơi dùng là các hàm tạo selector cho trình quản lý quảng cáo: chúng nhận một tuỳ chọn `hashProps`, và dùng `makeStringifier(hashProps)` để có khoá cache cho kết quả của selector. LRU ở đây là cấu trúc đã đọc ở [#258](/blogs/facebook-lru-generation-clear).

## Bên trong: chuỗi khoá có cấu trúc

Khoá cuối cùng là một chuỗi, nhưng có cấu trúc. Hãy xem `hash = p => [p.ids, p.filter]`. Mỗi lần gọi, `hash` tạo một mảng ngoài **mới**, nên nếu mảng được so theo danh tính thì không bao giờ trúng cache. Độ sâu 1 của bản gốc có đúng mục đích đó: mảng ngoài cùng được JSON hoá từ khoá của hai phần tử, `["<PREFIX>-6","<PREFIX>-7"]`. Còn `ids` và `filter` ở tầng hai được coi như object theo danh tính. Muốn `ids` cũng được so theo nội dung thì cần độ sâu 2; bản gốc cố định ở 1, bản viết lại cho chỉnh `arrayDepth`, và demo đặt 2.

Ba loại giá trị, ba cách:

1. **Giá trị nguyên thuỷ** dùng chính nó. Rẻ, và hai giá trị bằng nhau cho cùng khoá.
2. **Mảng nông** dùng nội dung. Đây là trường hợp hay gặp nhất của props mới mỗi lần render.
3. **Mọi thứ khác** dùng danh tính, qua một số thứ tự. Không phải duyệt object lớn, và hai object khác nhau luôn khác khoá.

Các chuỗi canh gác và số thứ tự đều bắt đầu bằng một tiền tố 16 ký tự ngẫu nhiên. Mục đích là để một chuỗi người dùng nhập (`"null"`, `"6"`) không trùng với khoá của `null` hay của một object. Nhưng vì chuỗi dùng `toString()` không tiền tố, một chuỗi có đúng giá trị `PREFIX + "-6"` vẫn trùng với object đầu tiên. Xác suất rất thấp, trừ khi ai đó cố ý.

Khoá của mảng cũng được nhớ trong LRU theo danh tính. Lần sau gặp đúng mảng đó, khoá được lấy ra mà không duyệt lại. Đó là lý do sửa mảng tại chỗ không đổi khoá: hàm giả định dữ liệu bất biến.

### Ba chỗ nhỏ

- **`case NaN`.** `switch` so bằng `===`, và `NaN === NaN` là `false`, nên nhánh này không bao giờ chạy. `NaN` rơi xuống nhánh số và thành chuỗi `"NaN"`. Kết quả vẫn ổn định, chỉ là chuỗi canh gác `-3` không bao giờ được dùng, và `NaN` trùng khoá với chuỗi `"NaN"`.
- **Chuỗi và số trùng khoá.** `"1"` và `1`, `"true"` và `true` cho cùng `toString()`. Với props cùng một chỗ thì hiếm khi đổi kiểu, nhưng `[1]` và `['1']` là cùng khoá.
- **Sửa tại chỗ.** Như trên. Đúng với code dùng dữ liệu bất biến, sai lặng lẽ với code không.

## Viết lại

Bản viết lại sửa ba chỗ trên (có `legacy` để giữ cách cũ), thêm tiền tố kiểu cho giá trị nguyên thuỷ, cho chọn độ sâu mảng và chọn kho nhớ là LRU hay `WeakMap`, và đánh số symbol theo danh tính.

::: spoiler `src/lib/propsStringifier.ts`: biến props thành chuỗi khoá cache
```ts /**
 * Biến một giá trị bất kỳ (thường là props) thành chuỗi để làm khoá cache.
 *
 * - `undefined`, `null`, `NaN`, `Infinity`, `-Infinity` có chuỗi canh gác riêng, có tiền tố khó trùng.
 * - Chuỗi, số, boolean dùng `toString()`. Bản gốc để `"1"` và `1`, `"true"` và `true` cho cùng khoá; ở đây thêm
 *   tiền tố kiểu (`legacy: true` giữ cách gốc).
 * - Mảng (tới độ sâu `arrayDepth`, mặc định 1) thành JSON của khoá từng phần tử, nên `[1, 'a']` tạo hai lần vẫn
 *   cùng khoá. Object khác và mảng sâu hơn nhận một số thứ tự theo danh tính: cùng object thì cùng khoá, hai
 *   object giống hệt nhau vẫn khác khoá.
 * - Khoá của object và mảng được nhớ theo danh tính trong một LRU (mặc định 1000, như bản gốc), nên sửa mảng tại
 *   chỗ sau lần đầu không đổi khoá. `store: 'weak'` dùng WeakMap: không giữ object sống, không cần giới hạn.
 * - Symbol được đánh số theo danh tính như object, vì hai symbol cùng mô tả có cùng `String(v)`.
 * - `case NaN` trong `switch` của bản gốc không bao giờ khớp (`NaN !== NaN`), nên NaN thành chuỗi "NaN". Ở đây
 *   dùng `Number.isNaN`.
 *
 * Ý tưởng từ makeStringifier của Facebook. Đây là bản viết lại.
 */

const PREFIX = '⁣k7Qp';

export interface StringifierOptions {
  capacity?: number;
  arrayDepth?: number;
  store?: 'lru' | 'weak';
  legacy?: boolean;
}

class Lru<K, V> {
  private m = new Map<K, V>();
  private cap: number;
  constructor(cap: number) {
    this.cap = cap;
  }
  get(k: K) {
    const v = this.m.get(k);
    if (v !== undefined) {
      this.m.delete(k);
      this.m.set(k, v);
    }
    return v;
  }
  set(k: K, v: V) {
    this.m.delete(k);
    this.m.set(k, v);
    if (this.m.size > this.cap) this.m.delete(this.m.keys().next().value as K);
  }
  get size() {
    return this.m.size;
  }
}

export function makeStringifier<P>(hash: (p: P) => unknown = (p) => p, o: StringifierOptions = {}) {
  let next = 6;
  const cap = o.capacity ?? 1000;
  const cache: { get(k: object): string | undefined; set(k: object, v: string): void } =
    o.store === 'weak' ? new WeakMap<object, string>() : new Lru<object, string>(cap);

  // Symbol không làm khoá WeakMap được trong mọi trường hợp, nên giữ riêng theo danh tính
  const symbols = new Map<symbol, string>();

  function key(v: unknown, depth: number): string {
    if (v === undefined) return PREFIX + '-1';
    if (v === null) return PREFIX + '-2';
    if (typeof v === 'number') {
      if (!o.legacy && Number.isNaN(v)) return PREFIX + '-3';
      if (v === Infinity) return PREFIX + '-4';
      if (v === -Infinity) return PREFIX + '-5';
    }
    switch (typeof v) {
      case 'boolean':
      case 'string':
      case 'number':
        return o.legacy ? String(v) : (typeof v).charAt(0) + ':' + String(v);
      case 'object':
      case 'function': {
        const obj = v as object;
        let k = cache.get(obj);
        if (k == null) {
          if (depth > 0 && Array.isArray(obj)) k = JSON.stringify(obj.map((x) => key(x, depth - 1)));
          if (k == null) k = PREFIX + '-' + next++;
          cache.set(obj, k);
        }
        return k;
      }
      case 'symbol': {
        let k = symbols.get(v as symbol);
        if (k == null) symbols.set(v as symbol, (k = PREFIX + '-' + next++));
        return k;
      }
      default:
        return PREFIX + '-' + typeof v + ':' + String(v);
    }
  }

  return (props: P) => key(hash(props), o.arrayDepth ?? 1);
}
```
:::

## Đi qua code

**Canh gác** kiểm `undefined`, `null`, rồi với số: `Number.isNaN`, `Infinity`, `-Infinity`. Không dùng `switch (v)` để tránh lỗi `NaN`.

**Nguyên thuỷ** thành `n:1`, `s:1`, `b:true` (hoặc `String(v)` khi `legacy`).

**Object và hàm** tra kho trước. Chưa có thì: mảng còn độ sâu thì JSON của khoá từng phần tử, còn lại thì số thứ tự; rồi cất vào kho.

**Symbol** có Map riêng, vì hai symbol cùng mô tả có cùng `String(v)`. Map này giữ symbol sống, nhưng symbol trong props rất hiếm.

**Kho** là một LRU nhỏ trên `Map` (xoá rồi đặt lại để đưa xuống cuối, đầy thì xoá phần tử đầu) hoặc một `WeakMap`.

## Tại sao không làm cách khác?

- **`JSON.stringify(props)`.** Chậm với object lớn, phụ thuộc thứ tự khoá, làm mất `undefined` và hàm, biến `NaN` và `Infinity` thành `null`, và ném lỗi với vòng tham chiếu.
- **So nông kiểu `shallowEqual`** (như `React.memo`). Chỉ cho biết "có giống lần trước không", không cho một khoá để cache nhiều kết quả.
- **Cây Map nhiều tầng** ([#68](/blogs/facebook-multikey-memo-interning)). Không phải tạo chuỗi, giải phóng được theo `WeakMap`, nhưng cần biết trước số khoá và thứ tự.
- **So sâu** (`deepEqual`). Đúng nhất về nội dung, nhưng phải giữ props cũ để so và phải duyệt mỗi lần.
- **`hash` do người gọi tự viết.** Chính `makeStringifier` cũng nhận `hash`; nó chỉ lo phần chuyển thành chuỗi một cách an toàn.

## Edge case và cạm bẫy

- **LRU quên object.** Khi kho đầy và một object bị đẩy ra, lần sau gặp lại nó nhận số thứ tự **mới**. Không sai (không trùng khoá), nhưng cache phía sau trượt. Với `WeakMap` thì không có giới hạn này, và object được giải phóng khi không còn ai giữ.
- **LRU giữ object sống.** Ngược lại, 1000 object cuối cùng không được thu gom dù không còn dùng. Với props chứa dữ liệu lớn, đây là bộ nhớ thật.
- **Mỗi stringifier một bộ số riêng.** Số thứ tự bắt đầu từ 6 ở mỗi lần gọi `makeStringifier`. Khoá của hai stringifier khác nhau không so được với nhau.
- **Độ sâu.** Mặc định chỉ mảng ngoài cùng (thường là mảng do `hash` trả về) được so theo nội dung. `ids` bên trong là object theo danh tính, trừ khi tăng `arrayDepth`.
- **Object mới mỗi lần render.** `filter={{ status: 'active' }}` là object mới mỗi lần, luôn trượt. Đưa nó ra ngoài component, `useMemo`, hoặc để `hash` lấy các trường nguyên thuỷ (`p => [p.ids, p.filter.status]`).
- **Số âm 0.** `(-0).toString()` là `"0"`, nên `-0` và `0` cùng khoá. Thường là điều bạn muốn.

## Dùng trong dự án

Một `createSelector` nhỏ với cache theo khoá chuỗi:

```ts
import { makeStringifier } from './propsStringifier';

export function createCachedSelector<S, P, R>(
  compute: (state: S, props: P) => R,
  hashProps: (p: P) => unknown,
  max = 50,
) {
  const keyOf = makeStringifier(hashProps, { arrayDepth: 2, store: 'weak' });
  let lastState: S | undefined;
  const results = new Map<string, R>();
  return (state: S, props: P): R => {
    if (state !== lastState) {
      results.clear(); // state đổi thì mọi kết quả cũ hết hạn
      lastState = state;
    }
    const k = keyOf(props);
    if (results.has(k)) return results.get(k)!;
    const r = compute(state, props);
    if (results.size >= max) results.delete(results.keys().next().value!);
    results.set(k, r);
    return r;
  };
}

const selectCampaigns = createCachedSelector(
  (s: AdsState, p: { ids: number[]; status: string }) => p.ids.map((id) => s.campaigns[id]).filter((c) => c.status === p.status),
  (p) => [p.ids, p.status],
);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { makeStringifier } from './propsStringifier';

describe('makeStringifier', () => {
  it('mảng tầng đầu so theo nội dung, object so theo danh tính', () => {
    const key = makeStringifier<unknown>();
    expect(key([1, 'a'])).toBe(key([1, 'a']));
    const o = { a: 1 };
    expect(key(o)).toBe(key(o));
    expect(key(o)).not.toBe(key({ a: 1 }));
  });

  it('độ sâu mảng chỉnh được', () => {
    const deep = makeStringifier<unknown>(undefined, { arrayDepth: 2 });
    expect(deep([[1]])).toBe(deep([[1]]));
    const shallow = makeStringifier<unknown>();
    expect(shallow([[1]])).not.toBe(shallow([[1]]));
  });

  it('canh gác cho undefined, null, NaN, vô cực', () => {
    const key = makeStringifier<unknown>();
    const all = [undefined, null, NaN, Infinity, -Infinity].map(key);
    expect(new Set(all).size).toBe(5);
    expect(key(NaN)).not.toBe(key('NaN'));
    expect(key(null)).not.toBe(key('null'));
  });

  it('bản gốc: chuỗi và số trùng khoá, NaN thành chữ', () => {
    const legacy = makeStringifier<unknown>(undefined, { legacy: true });
    expect(legacy(['1'])).toBe(legacy([1]));
    expect(legacy(NaN)).toBe('NaN');
    const fixed = makeStringifier<unknown>();
    expect(fixed(['1'])).not.toBe(fixed([1]));
  });

  it('sửa mảng tại chỗ không đổi khoá', () => {
    const key = makeStringifier<unknown>();
    const a = [1, 2];
    const before = key(a);
    a.push(3);
    expect(key(a)).toBe(before);
    expect(key([1, 2, 3])).not.toBe(before);
  });

  it('hai symbol cùng mô tả khác khoá', () => {
    const key = makeStringifier<unknown>();
    const s = Symbol('x');
    expect(key(s)).toBe(key(s));
    expect(key(Symbol('x'))).not.toBe(key(s));
  });

  it('dùng hash để chọn phần props; mảng ở tầng hai cần độ sâu 2', () => {
    const ids = [1];
    const key = makeStringifier<{ ids: number[]; noise: number }>((p) => [p.ids]);
    expect(key({ ids, noise: 1 })).toBe(key({ ids, noise: 2 }));
    expect(key({ ids: [1], noise: 1 })).not.toBe(key({ ids: [1], noise: 1 }));
    const deep = makeStringifier<{ ids: number[] }>((p) => [p.ids], { arrayDepth: 2 });
    expect(deep({ ids: [1] })).toBe(deep({ ids: [1] }));
  });

  it('LRU quên object thì cấp số mới', () => {
    const key = makeStringifier<unknown>(undefined, { capacity: 2 });
    const a = {};
    const first = key(a);
    key({});
    key({});
    expect(key(a)).not.toBe(first);
    const weak = makeStringifier<unknown>(undefined, { store: 'weak' });
    const b = {};
    const wb = weak(b);
    weak({});
    weak({});
    expect(weak(b)).toBe(wb);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Reselect** (`createSelector`) cache một kết quả theo danh tính đầu vào; `weakMapMemoize` (từ Reselect 5) cache nhiều kết quả bằng cây `WeakMap`.
- **re-reselect** thêm `keySelector` trả chuỗi để cache nhiều bộ props, đúng vai của `makeStringifier`.
- **TanStack Query** băm `queryKey` bằng JSON có sắp khoá object: so theo nội dung hoàn toàn, hợp với khoá nhỏ.
- **Records và Tuples** (đề xuất TC39, đã bị rút lại theo tôi biết) từng hứa so `#[1, 2] === #[1, 2]` theo nội dung, thứ sẽ làm việc này thừa.
- Trong series: [#68 memo nhiều khoá và interning](/blogs/facebook-multikey-memo-interning), [#258 LRU với hai nút canh](/blogs/facebook-lru-generation-clear), [#87 tái dùng node trong Relay](/blogs/facebook-relay-recycle-nodes).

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
- **#271 Khoá cache từ props** (bài này)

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




