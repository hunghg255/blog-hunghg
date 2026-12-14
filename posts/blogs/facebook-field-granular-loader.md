---
title: 'Học từ Facebook #168: Tải bảng theo từng ô, gom yêu cầu thành hình chữ nhật hàng × cột'
description: 'Bảng của trình quản lý quảng cáo có hàng nghìn dòng và hàng trăm cột chọn được, mỗi cột có thể tốn một truy vấn riêng ở máy chủ. Tải cả hàng thì phí, tải từng ô thì quá nhiều request. FieldGranularLoadObjectMap của Facebook cho component xin đúng ô nó vẽ, gom các ô xin trong một tick thành request "tập hàng × tập cột", chia lô theo số cột, dùng bộ đếm phản hồi cho từng ô để phản hồi cũ không ghi đè, và trả lại cùng object khi các ô không đổi. Bài này đọc nó. Rồi viết lại.'
date: '2026-12-14T04:40'
series: facebook
seriesOrder: 168
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-field-granular-loader.png
tags: ['facebook', 'data-loading', 'batching', 'react', 'tables']
---

Bảng trong trình quản lý quảng cáo là kiểu bảng khó nhất để tải dữ liệu: hàng nghìn chiến dịch, người dùng tự chọn cột (ngân sách, lượt hiển thị, chi phí mỗi kết quả, hàng chục chỉ số khác), và mỗi cột có thể đến từ một nguồn khác nhau ở máy chủ, có cột rẻ (tên), có cột đắt (chỉ số tổng hợp theo khoảng ngày). Ba cách hiển nhiên đều tệ:

- Tải cả hàng với mọi cột: phí cho những cột không hiện.
- Tải cả bảng với các cột đang hiện: chậm khi có nghìn dòng, và bật thêm một cột là tải lại tất cả.
- Mỗi ô một request: hàng trăm request cho một màn hình.

`FieldGranularLoadObjectMap` (viết tắt FGLOM trong chính code đo thời gian của nó) là lời giải của Ads Manager: đơn vị cache là **ô** (khoá hàng, tên cột), còn đơn vị request là **hình chữ nhật**.

> [!TIP]
> **Tóm tắt**
> - Component xin `getField(hàng, cột)`; ô chưa có thì vào hàng đợi, trả ngay trạng thái hiện tại (rỗng, đang tải, có giá trị, lỗi).
> - Hết tick, các ô trong hàng đợi chia lô; mỗi lô gửi một request `(tập hàng, tập cột)`. Có thể lấy thừa ô chưa ai xin, đổi lại máy chủ chỉ trả lời một câu truy vấn hình chữ nhật.
> - Cỡ lô tính theo **ô**: số cột trong lô × `chunkSize`, để mỗi request mang khoảng `chunkSize` hàng dù bảng hiện 3 hay 30 cột.
> - Hàng không có trong phản hồi thì mọi ô của hàng thành lỗi "không tồn tại"; request thất bại thì mọi ô trong lô thành lỗi.
> - Mỗi ô có bộ đếm số lần đã nhận phản hồi; ô chỉ được đánh dấu "đang tải" nếu từ lúc xếp hàng tới giờ chưa có phản hồi nào về.
> - `getFields(hàng, cột[])` trả lại cùng object khi các ô bên trong không đổi, để hàng bọc `React.memo` không render lại.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/field-loader" title="Demo field-loader" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/field-loader" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fieldLoader.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fieldLoader.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là bảng 60 quảng cáo, mỗi trang 8 dòng, 6 cột bật tắt được. Ô "request" và "ô lấy thừa" đếm theo thời gian. Bấm "Cuộn xuống": chỉ các ô của trang mới được tải. Bật một cột: chỉ cột đó được tải cho các dòng đang hiện, các cột đã có giữ nguyên. Chọn cỡ lô 3 để thấy một trang tách thành nhiều request. Hai quảng cáo đã bị xoá (ad07, ad23) không có trong phản hồi, nên cả hàng thành lỗi; bấm "Xoá ô lỗi" để bỏ lỗi khỏi cache, và các ô đó được xin lại ở lần vẽ sau. Cột "số lần render" của mỗi hàng chỉ tăng khi ô của chính hàng đó đổi.

## Facebook làm thế nào?

### Lớp cha: LoadObjectMap

`FieldGranularLoadObjectMap` kế thừa `LoadObjectMap`, một cấu trúc dữ liệu bất biến của Facebook: map từ khoá tới `LoadObject` (một giá trị có trạng thái: rỗng, đang tải, có giá trị, lỗi, giống `Cell` trong bản viết lại). Đọc một khoá chưa có thì khoá vào hàng đợi; một `setTimeout(0)` gom các khoá đã xếp hàng trong tick đó và gọi `__doLoadChunk` cho từng lô; khi một tham số của hàm khởi tạo bật (lớp con bật nó), lô đầy (đạt `__getChunkSize`) thì gửi ngay không chờ hết tick.

Lớp con đổi khoá thành cặp `{ key, field }` (khoá của cặp là `JSON.stringify` mặc định), và ghi đè hai chỗ: cách đo cỡ lô và cách gửi một lô.

### Cỡ lô theo số cột

```js
__getChunkSize(queue, frame) {
  const fields = this.fieldsInThisFrame.get(frame);
  return fields == null ? this.chunkSize : fields.size * this.chunkSize;
}
```

(rút gọn; khi thiếu thông tin cột thì ghi cảnh báo và dùng `chunkSize` trần). Lớp cha đếm phần tử trong hàng đợi, ở đây là số cặp. Nếu `chunkSize = 25` và bảng hiện 10 cột, lô đầy khi có 250 cặp, khoảng 25 hàng. Ý nghĩa của tham số giữ nguyên là "bao nhiêu hàng mỗi request", bất kể số cột.

### Gửi một lô: tách thành tập hàng và tập cột

`splitKeyFieldPairs` biến danh sách cặp thành hai tập: mọi khoá hàng xuất hiện, mọi cột xuất hiện. Request gửi cả hai (kèm tham số phụ theo từng cặp nếu có). Máy chủ trả về object theo khoá hàng, mỗi hàng là object theo cột.

Hệ quả: nếu lô có (A, giá), (B, tên), request hỏi {A, B} × {giá, tên}, tức bốn ô. Hai ô thừa không ai xin vẫn được ghi vào cache. Với bảng thì gần như luôn đúng ý: các dòng trên màn hình xin cùng một bộ cột, nên tập cặp vốn đã là hình chữ nhật.

Khi phản hồi về, với mỗi khoá hàng:

- có trong phản hồi: `parseResponse` tạo `LoadObject.withValue(row[field])` cho mỗi cột trong tập (cột thiếu thì giá trị `undefined`, không phải lỗi);
- không có: `parseError` tạo `LoadObject.withError(new Error("Object with key X does not exist"))` cho mọi cột của hàng đó.

Request thất bại thì mọi hàng trong lô nhận `parseError` với lỗi của request. Khi một cờ cấu hình bật, các ô lỗi còn được ghi vào một danh sách khử trùng, để `deleteAllErrors` (xoá mọi ô lỗi cho lần thử lại) chỉ cần duyệt đúng những ô đó thay vì cả map.

### Bộ đếm phản hồi cho từng ô

Đây là chỗ tinh tế nhất. Phản hồi không được áp ngay vào map: chúng vào một danh sách, và một hàm `throttle` gom áp một lượt (mỗi lần áp tạo một map bất biến mới, nên gom lại thì ít bản sao hơn). Việc đánh dấu "đang tải" cũng qua một `throttle` khác. Hai hàng đợi chạy lệch nhau, nên có thể xảy ra: ô X được xếp vào lô 2 khi lô 1 (cũng có X) chưa về; lô 1 về và áp giá trị; rồi mới tới lượt đánh dấu "đang tải" cho lô 2. Đánh dấu lúc đó sẽ đè giá trị vừa có bằng trạng thái đang tải, và ô nhấp nháy.

Facebook giữ cho mỗi ô một số đếm "đã nhận bao nhiêu phản hồi". Lúc gửi lô, mỗi cặp được ghi kèm số đếm tại thời điểm đó. Lúc đánh dấu "đang tải", chỉ những ô có số đếm hiện tại **không lớn hơn** số đã ghi mới được đánh dấu. Ô đã nhận phản hồi trong lúc chờ thì giữ nguyên.

### Object ổn định cho React

`getFields(key, fields)` trả về object `{ cột: LoadObject }` cho một hàng. Object này được ghi nhớ theo khoá `"prefix" + key + ":" + danh sách cột`. Vì `LoadObjectMap` bất biến, mỗi lần dữ liệu đổi là một instance mới; bộ nhớ đệm các object được chia sẻ giữa các instance, còn cờ "đã tính trong instance này" thì không. Kết quả:

- trong cùng một phiên bản dữ liệu, `getFields` tính một lần rồi trả lại;
- sang phiên bản mới, nó tính lại, so nông (`shallowEqual`) với object lần trước; nếu mọi `LoadObject` bên trong vẫn là những object cũ thì trả object cũ.

Một hàng chỉ nhận object mới khi một ô của chính nó đổi. Các hàng khác giữ nguyên identity, và `React.memo` bỏ qua chúng. Hàm này còn được bọc trong một bộ đo thời gian (`"FGLOM-getFields"`), dấu hiệu nó nằm trên đường nóng của mỗi lần render bảng.

## Bên trong: hình chữ nhật và lấy thừa

Vì sao không gửi đúng danh sách cặp? Câu truy vấn ở máy chủ thường có dạng "với các id này, tính các trường này". Danh sách cặp tuỳ ý buộc máy chủ chạy một truy vấn cho mỗi tổ hợp cột, hoặc tự gom lại thành hình chữ nhật rồi lọc. Đẩy việc gom lên client làm máy chủ đơn giản, và lượng thừa nhỏ trong trường hợp chính (bảng).

Trường hợp lấy thừa nhiều: một lô vô tình trộn "30 hàng × cột tên" với "1 hàng × 20 cột chi tiết" (ví dụ panel chi tiết mở cạnh bảng). Hình chữ nhật thành 31 × 21. Nếu ứng dụng có hai kiểu xin như vậy, tách thành hai loader, hoặc dùng hai hàng đợi (lớp cha của Facebook có khái niệm hàng đợi theo tên cho việc này).

## Viết lại

::: spoiler `src/lib/fieldLoader.ts`: cache theo ô, request hình chữ nhật, object ổn định

```ts
/**
 * Tải dữ liệu cho bảng lớn theo từng ô (hàng × cột) thay vì theo cả hàng:
 * - component xin đúng ô nó vẽ: getField(hàng, cột); ô chưa có thì vào hàng đợi;
 * - các ô xin trong cùng một tick gộp thành request: tập hàng × tập cột, nên có thể lấy thừa
 *   vài ô chưa ai xin, đổi lại máy chủ chỉ cần một câu truy vấn hình chữ nhật;
 * - kích thước mỗi lô tính theo số ô: (số cột trong lô) × chunkSize, để mỗi request
 *   mang khoảng chunkSize hàng dù bảng hiện 3 hay 30 cột;
 * - hàng không có trong phản hồi thì mọi ô xin cho hàng đó thành lỗi;
 * - mỗi ô có bộ đếm số lần đã nhận phản hồi, để phản hồi cũ không ghi đè trạng thái mới;
 * - getFields trả lại cùng object khi các ô bên trong không đổi, để React.memo bỏ qua render.
 * Ý tưởng từ FieldGranularLoadObjectMap của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export type Cell<V = unknown> =
  | { status: 'empty' }
  | { status: 'loading' }
  | { status: 'value'; value: V | undefined }
  | { status: 'error'; error: Error };

export type Loader<K extends string, F extends string> = (
  keys: K[],
  fields: F[],
) => Promise<Partial<Record<K, Partial<Record<F, unknown>>>>>;

export interface FieldLoaderOptions<K extends string, F extends string> {
  load: Loader<K, F>;
  /** Số hàng ước lượng mỗi request. */
  chunkSize?: number;
  /** Lên lịch gom lô. Mặc định chờ hết tick hiện tại. */
  schedule?: (fn: () => void) => void;
  /** Gọi mỗi khi có ô đổi trạng thái. */
  onChange?: () => void;
}

export interface LoaderStats {
  requests: number;
  cellsAsked: number;
  cellsReceived: number;
  /** Ô có trong phản hồi nhưng không ai xin trong lô đó (do request hình chữ nhật). */
  overFetched: number;
}

const EMPTY: Cell = Object.freeze({ status: 'empty' });
const LOADING: Cell = Object.freeze({ status: 'loading' });

export function createFieldLoader<K extends string, F extends string>(o: FieldLoaderOptions<K, F>) {
  const chunkSize = o.chunkSize ?? 25;
  const schedule = o.schedule ?? ((fn) => setTimeout(fn, 0));
  const cells = new Map<string, Cell>();
  const requested = new Set<string>();
  const responses = new Map<string, number>();
  const stable = new Map<string, Record<string, Cell>>();
  let queue: Array<{ key: K; field: F; seen: number }> = [];
  let scheduled = false;
  const stats: LoaderStats = { requests: 0, cellsAsked: 0, cellsReceived: 0, overFetched: 0 };

  const id = (key: K, field: F) => JSON.stringify([key, field]);

  function set(cellId: string, c: Cell) {
    cells.set(cellId, c);
  }

  function flush() {
    scheduled = false;
    const batch = queue;
    queue = [];
    if (batch.length === 0) return;
    const fieldCount = new Set(batch.map((p) => p.field)).size;
    const pairsPerChunk = Math.max(1, fieldCount * chunkSize);
    for (let i = 0; i < batch.length; i += pairsPerChunk) sendChunk(batch.slice(i, i + pairsPerChunk));
    o.onChange?.();
  }

  function sendChunk(chunk: Array<{ key: K; field: F; seen: number }>) {
    const keys = [...new Set(chunk.map((p) => p.key))];
    const fields = [...new Set(chunk.map((p) => p.field))];
    const askedIds = new Set(chunk.map((p) => id(p.key, p.field)));
    // chỉ đánh dấu "đang tải" nếu từ lúc xếp hàng tới giờ ô chưa nhận phản hồi nào
    // (một request cũ hơn có thể đã trả về trong lúc chờ gom lô)
    for (const p of chunk) {
      const cid = id(p.key, p.field);
      if ((responses.get(cid) ?? 0) <= p.seen) set(cid, LOADING);
    }
    stats.requests++;
    stats.cellsAsked += chunk.length;

    const apply = (key: K, field: F, c: Cell) => {
      const cid = id(key, field);
      responses.set(cid, (responses.get(cid) ?? 0) + 1);
      set(cid, c);
      requested.delete(cid);
      stats.cellsReceived++;
      if (!askedIds.has(cid)) stats.overFetched++;
    };

    o.load(keys, fields).then(
      (res) => {
        for (const k of keys) {
          const row = res[k];
          for (const f of fields) {
            if (row != null) apply(k, f, { status: 'value', value: row[f] });
            else apply(k, f, { status: 'error', error: new Error(`Không có hàng ${k}`) });
          }
        }
        o.onChange?.();
      },
      (err) => {
        const e = err instanceof Error ? err : new Error(String(err));
        for (const k of keys) for (const f of fields) apply(k, f, { status: 'error', error: e });
        o.onChange?.();
      },
    );
  }

  function getField(key: K, field: F): Cell {
    const cid = id(key, field);
    const c = cells.get(cid) ?? EMPTY;
    if (c.status === 'empty' && !requested.has(cid)) {
      requested.add(cid);
      queue.push({ key, field, seen: responses.get(cid) ?? 0 });
      if (!scheduled) {
        scheduled = true;
        schedule(flush);
      }
    }
    return c;
  }

  return {
    getField,
    /** Đọc ô từ cache, không xin tải. */
    peek: (key: K, field: F): Cell => cells.get(id(key, field)) ?? EMPTY,

    /**
     * Object {cột: ô} cho một hàng. Nếu mọi ô vẫn là object cũ (so nông)
     * thì trả lại đúng object lần trước.
     */
    getFields(key: K, fields: F[]): Record<string, Cell> {
      const memoKey = JSON.stringify([key, fields]);
      const next: Record<string, Cell> = {};
      for (const f of fields) next[f] = getField(key, f);
      const prev = stable.get(memoKey);
      if (prev && shallowEqual(prev, next)) return prev;
      stable.set(memoKey, next);
      return next;
    },

    /** Bỏ ô khỏi cache để lần đọc sau tải lại. */
    invalidate(key: K, field?: F) {
      for (const cid of [...cells.keys()]) {
        const [k, f] = JSON.parse(cid) as [K, F];
        if (k === key && (field === undefined || f === field)) cells.delete(cid);
      }
      o.onChange?.();
    },

    /** Xoá mọi ô lỗi để lần đọc sau thử lại. */
    clearErrors() {
      for (const [cid, c] of cells) if (c.status === 'error') cells.delete(cid);
      o.onChange?.();
    },

    stats: (): LoaderStats => ({ ...stats }),
    flushNow: flush,
  };
}

export function shallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is(a[k], b[k]));
}
```

:::

## Đi qua code

- **`Cell`** là bốn trạng thái của `LoadObject`. `EMPTY` và `LOADING` là singleton đóng băng: nhiều ô cùng trạng thái dùng chung một object, `shallowEqual` so được bằng `Object.is`.
- **`getField`** đọc cache; ô rỗng chưa xin thì xếp hàng kèm `seen` (số phản hồi đã nhận) và lên lịch `flush`. Tập `requested` chặn xếp hàng trùng trong lúc chờ.
- **`flush`** đếm số cột trong hàng đợi, chia lô theo `số cột × chunkSize`, gửi từng lô. Bản viết lại không có `throttle` và không gửi lô đầy giữa tick, cho đơn giản; thứ tự vẫn giữ: xếp hàng, chờ tick, chia lô.
- **`sendChunk`** đánh dấu "đang tải" với điều kiện bộ đếm như bản gốc, gọi `load(keys, fields)`, rồi `apply` cho mọi ô trong hình chữ nhật. `overFetched` đếm ô có trong phản hồi mà không thuộc lô đã xin.
- **`getFields`** dựng object mới rồi so nông với lần trước theo khoá `[hàng, cột[]]`. Đơn giản hơn cơ chế hai tầng của bản gốc (vì đây không phải cấu trúc bất biến), cùng kết quả.
- **`invalidate`** và **`clearErrors`** xoá ô khỏi cache; lần đọc sau tự xin lại. `clearErrors` duyệt cả cache, khác bản gốc giữ sẵn danh sách ô lỗi; với bảng vài nghìn ô thì không đáng kể.

## Tại sao không làm cách khác?

- **DataLoader** (của chính Facebook, dùng ở máy chủ GraphQL) gom theo khoá, không theo cặp khoá × trường. Dùng cho bảng thì hoặc khoá là hàng (tải mọi cột), hoặc khoá là cặp và tự gom lại thành hình chữ nhật trong hàm batch, tức là viết lại phần này.
- **GraphQL với fragment theo cột.** Relay dựng truy vấn từ fragment của component, tốt cho cấu trúc cố định. Bảng có hàng trăm cột tuỳ chọn và cột đổi lúc chạy thì truy vấn phải dựng động, và cache của Relay theo bản ghi chuẩn hoá chứ không theo ô "đang tải".
- **Phân trang theo hàng** như [#158](/blogs/facebook-paged-list-cache): đúng cho danh sách, nhưng không giải bài toán cột. Hai cách kết hợp được: trang quyết định hàng nào hiện, loader quyết định ô nào tải.
- **Ghi nhớ theo nhiều khoá** như [#68](/blogs/facebook-multikey-memo-interning) cũng cho object ổn định, nhưng ở đây giá trị thay đổi theo thời gian (đang tải rồi có giá trị), nên phải so với lần trước chứ không chỉ tra theo khoá.

## Edge case và cạm bẫy

- **Ô lỗi không tự thử lại.** Lỗi nằm trong cache; `getField` thấy trạng thái lỗi thì không xếp hàng. Cần một hành động rõ ràng (nút thử lại, đổi bộ lọc) gọi `clearErrors` hoặc `invalidate`. Thử lại tự động vòng lặp với hàng đã bị xoá sẽ không bao giờ dừng.
- **Phân biệt "không có hàng" với "lỗi mạng".** Cả hai đều là lỗi, nhưng một cái là vĩnh viễn. Hiển thị khác nhau (dòng mờ "đã xoá" so với biểu tượng thử lại) nếu dữ liệu cho phép.
- **Cột thiếu trong hàng có trả về** là giá trị `undefined`, không phải lỗi. Đúng với chỉ số không áp dụng cho loại đối tượng đó, nhưng che mất lỗi máy chủ quên trả một trường. Ghi log nếu cột bắt buộc mà thiếu.
- **Hình chữ nhật lớn.** Lô trộn nhiều kiểu xin có thể nổ thành rất nhiều ô (phần trên). Theo dõi `overFetched / cellsReceived`.
- **Dữ liệu cũ.** Cache không có hạn dùng; chỉ số quảng cáo đổi theo giờ. Gọi `invalidate` theo khoảng thời gian hoặc khi đổi khoảng ngày.
- **`getFields` với danh sách cột mới mỗi lần render.** Khoá ghi nhớ gồm danh sách cột theo thứ tự; truyền mảng mới cùng nội dung vẫn trúng, nhưng đổi thứ tự cột thì là khoá mới.

## Dùng trong dự án

```tsx
import { memo, useReducer, useMemo } from 'react';
import { createFieldLoader, type Cell } from './fieldLoader';

type Col = 'name' | 'budget' | 'spend' | 'ctr';

function useLoader() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  return useMemo(
    () =>
      createFieldLoader<string, Col>({
        load: (ids, cols) =>
          fetch(`/api/ads?ids=${ids.join(',')}&fields=${cols.join(',')}`).then((r) => r.json()),
        chunkSize: 25,
        onChange: bump,
      }),
    [],
  );
}

const Row = memo(function Row({ cells }: { cells: Record<string, Cell> }) {
  return <tr>{Object.entries(cells).map(([k, c]) => <td key={k}>{c.status === 'value' ? String(c.value ?? '') : c.status === 'error' ? '!' : '…'}</td>)}</tr>;
});

export function AdsTable({ ids, cols }: { ids: string[]; cols: Col[] }) {
  const loader = useLoader();
  return <tbody>{ids.map((id) => <Row key={id} cells={loader.getFields(id, cols)} />)}</tbody>;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createFieldLoader } from './fieldLoader';

test('gom các ô trong một tick thành một request hình chữ nhật', async () => {
  const calls: Array<[string[], string[]]> = [];
  let tick: () => void = () => {};
  const l = createFieldLoader<string, string>({
    load: async (k, f) => (calls.push([k, f]), Object.fromEntries(k.map((x) => [x, Object.fromEntries(f.map((y) => [y, x + y]))]))),
    schedule: (fn) => (tick = fn),
  });
  l.getField('a', 'x');
  l.getField('b', 'y');
  tick();
  await Promise.resolve();
  expect(calls).toEqual([[['a', 'b'], ['x', 'y']]]);
  expect(l.peek('a', 'y')).toEqual({ status: 'value', value: 'ay' });
  expect(l.stats().overFetched).toBe(2);
});

test('hàng thiếu trong phản hồi thành lỗi, getFields giữ identity khi không đổi', async () => {
  let tick: () => void = () => {};
  const l = createFieldLoader<string, string>({ load: async () => ({}), schedule: (fn) => (tick = fn) });
  const first = l.getFields('gone', ['x']);
  tick();
  await Promise.resolve();
  const second = l.getFields('gone', ['x']);
  expect(second).not.toBe(first);
  expect(second.x.status).toBe('error');
  expect(l.getFields('gone', ['x'])).toBe(second);
});
```

:::

## So với thư viện và chuẩn web

- **DataLoader** (graphql/dataloader) gom và khử trùng theo khoá trong một tick, cùng ý tưởng hàng đợi rồi gửi một lô; thiếu chiều "trường".
- **TanStack Query** cache theo query key; có thể làm key `[id, field]` nhưng mỗi key là một request, trừ khi tự viết lớp gom.
- **AG Grid** có mô hình hàng "server-side" và "viewport" chỉ tải dòng đang hiện; cột vẫn tải theo hàng.
- **`React.memo` và `useSyncExternalStore`**: object ổn định từ `getFields` là thứ giúp chúng bỏ qua render; trả object mới mỗi lần là vô hiệu hoá cả hai.
- Trong series: [#32](/blogs/facebook-api-batcher) (gom request API), [#68](/blogs/facebook-multikey-memo-interning) (ghi nhớ theo nhiều khoá), [#158](/blogs/facebook-paged-list-cache) (cache danh sách theo trang), [#54](/blogs/facebook-focus-table-grid) (bảng điều hướng bằng bàn phím).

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
- **#168 Tải bảng theo từng ô, gom thành hình chữ nhật** (bài này)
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




