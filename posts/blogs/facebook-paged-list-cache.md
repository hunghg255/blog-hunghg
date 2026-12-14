---
title: 'Học từ Facebook #158: Cache cho bảng cuộn dài, dữ liệu theo id, danh sách theo query, và chỉ xin trước đúng một trang'
description: 'Trình quản lý quảng cáo của Facebook có những bảng hàng nghìn dòng: cuộn tới đâu tải tới đó, xoá một dòng thì dòng đó mờ đi trong khi các dòng khác vẫn dùng được, nhân bản thì bản sao hiện lên đầu dưới dạng chỗ giữ chỗ. Phía sau là bộ ba RecollectDataStore, RecollectDataCache và RecollectDataManager: một kho tách dữ liệu theo id khỏi danh sách id theo query, mỗi dòng mang trạng thái tải riêng, và một phép tính nhỏ quyết định khi nào xin trang tiếp. Bài này đọc bộ ba đó, chỉ ra chỗ dùng chung một tập "đang tải" cho cả query lẫn id, và viết lại.'
date: '2026-12-14T03:00'
series: facebook
seriesOrder: 158
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-paged-list-cache.png
tags: ['facebook', 'cache', 'pagination', 'virtual-list', 'state']
---

Một bảng cuộn dài trông đơn giản: tải trang đầu, cuộn tới cuối thì tải trang sau. Rắc rối đến khi bảng còn phải làm việc khác. Người dùng xoá một dòng giữa bảng: dòng đó nên mờ đi ngay, các dòng khác vẫn bấm được, và nếu xoá lỗi thì chỉ dòng đó báo lỗi. Người dùng nhân bản một dòng: máy chủ chỉ trả về id của bản sao, chi tiết phải tải sau. Cùng một quảng cáo có thể nằm trong hai bộ lọc khác nhau, và xoá ở bộ lọc này thì bộ lọc kia cũng phải mất dòng đó.

Trình quản lý quảng cáo của Facebook giải bài này bằng một bộ ba module tên Recollect: `RecollectDataStore` (kho theo kiểu Flux), `RecollectDataCache` (cấu trúc dữ liệu bất biến bên trong kho) và `RecollectDataManager` (phần gọi máy chủ). Ý tưởng chính không mới, nhưng cách chia trạng thái và phép tính "khi nào xin trang tiếp" đáng đọc kỹ.

> [!TIP]
> **Tóm tắt**
> - **Hai bảng tách nhau**: dữ liệu theo id (`itemsByID`) nằm một chỗ, danh sách id theo từng query (`itemIDsByQuery`) nằm chỗ khác. Cùng một dòng trong hai query chỉ có một bản dữ liệu.
> - **Trạng thái theo dòng**: mỗi dòng là một `LoadObject` mang cờ đang tải, đang xoá, lỗi, có giá trị. Xoá một dòng chỉ đổi cờ của dòng đó.
> - **Đọc cửa sổ là đủ**: thành phần chỉ hỏi "cho tôi dòng từ `start` tới `start + count`". Kho tự xin chi tiết những dòng đang thấy mà còn là chỗ giữ chỗ, và tự xin trang tiếp khi cửa sổ chạm cuối những gì đã biết.
> - **Chỉ một trang phía trước**: số dòng còn thiếu là `start + count − đã biết + 1`. Nếu con số này lớn hơn `count + 1`, tức cửa sổ nhảy xa hơn một trang, kho ném lỗi.
> - **Gộp trang bằng hợp tập có thứ tự**: trang mới nối vào cuối, id đã có bị bỏ, nên dòng không bị lặp khi máy chủ dịch trang.
> - **Chỗ lệch**: một tập "đang tải" dùng chung cho khoá query và id dòng, nên một query và một dòng trùng chuỗi sẽ chặn nhau.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/paged-list-cache" title="Demo paged-list-cache" loading="lazy" style="height: 980px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/paged-list-cache" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/pagedListCache.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/pagedListCache.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bảng trong demo có 57 quảng cáo giả, mỗi trang 12 dòng. Cuộn chậm và nhìn ô "số lần xin trang": cache chỉ xin khi cửa sổ chạm dòng cuối đã biết. Chọn một dòng rồi bấm "Xoá dòng đã chọn": dòng đó chuyển sang `deleting`, các dòng khác vẫn chọn được; id kết thúc bằng 7 sẽ xoá lỗi và chỉ dòng đó mang lỗi. "Nhân bản" chèn một chỗ giữ chỗ lên đầu, rồi cache tự tải chi tiết của nó. Bật "Dòng mới chen lên khi xin trang sau" để thấy máy chủ dịch trang mà bảng không bị lặp dòng. Bật "Trang lỗi" rồi đổi bộ lọc để thấy cả query mang lỗi.

## Facebook làm thế nào?

### Trạng thái trong kho

`RecollectDataCache` giữ ba bảng bất biến (dùng `immutable`):

- **`itemsByID`**: id → `LoadObject` của dòng. `LoadObject` là một giá trị kèm các cờ: đang tải, đang tạo, đang sửa, đang xoá, lỗi. Mình đã viết về cách Facebook dùng `LoadObject` ở [#68](/blogs/facebook-multikey-memo-interning) trong bài về ghi nhớ nhiều khoá.
- **`itemIDsByQuery`**: khoá query → `LoadObject` bọc một `OrderedSet` các id. Query ở đây là bộ lọc, cách sắp xếp, tài khoản; khoá là chuỗi dựng từ chúng.
- **`metadataByQuery`**: thông tin phụ của query (tổng số, cột tổng cộng).

Vì dòng nằm một chỗ, một quảng cáo xuất hiện trong ba bộ lọc vẫn chỉ có một bản. Sửa tên ở bộ lọc này thì hai bộ lọc kia thấy ngay. Xoá thì kho duyệt mọi danh sách id và gỡ id đó khỏi từng danh sách.

### Đọc một cửa sổ

Thành phần bảng gọi `RecollectDataStore.get({ query, resource, viewID, visibleItems })`, trong đó `visibleItems` là `{ startIndex, count }`. Hàm này làm bốn việc:

1. Nếu query đang mang lỗi, trả lỗi cho cả danh sách và cả metadata, không làm gì thêm.
2. Lấy các dòng trong cửa sổ.
3. Tìm những dòng trong cửa sổ đang ở trạng thái tải (chỗ giữ chỗ) và gọi `RecollectDataManager.getItems` cho chúng.
4. Tính số dòng còn thiếu và xin trang tiếp nếu cần.

Bước 4 là đoạn ngắn nhất và đáng nhớ nhất:

```js
j = startIndex + count;               // dòng cuối cửa sổ (không tính)
k = knownItemsCount;                  // số id đã biết của query
j = queryHasMoreItemsToLoad(query) ? Math.max(0, j - k + 1) : 0;
if (j > count + 1) throw Error('Recollect currently only supports fetching one page ahead');
```

Số `1` là "nhìn trước một dòng": kho xin trang tiếp khi cửa sổ còn cách cuối danh sách đã biết một dòng, nên người dùng cuộn đều tay hiếm khi thấy dòng trống. Nếu cửa sổ nhảy xa hơn một trang (kéo thanh cuộn xuống tận đáy khi mới biết 50 dòng), kho không cố đoán con trỏ của trang thứ ba, thứ tư mà ném lỗi. Đó là một giới hạn có chủ đích: phân trang bằng con trỏ thì không nhảy cóc được, và thành phần bảng phải giới hạn chiều cao cuộn theo số dòng đã biết.

Khi cần trang tiếp, kho đánh dấu các dòng sắp tới là đang tải và gọi `RecollectDataManager.get`.

### Gọi máy chủ

`RecollectDataManager` giữ một bảng khoá query → trạng thái con trỏ: `NOT_INITIALIZED` (chưa tải trang nào), một giá trị "trang sau" lấy từ phản hồi, hoặc `DONE`. Nó chỉ gọi máy chủ khi khoá đó chưa nằm trong tập đang tải, và khi trạng thái chưa phải `DONE`.

- **Thành công**: phản hồi được dịch bởi `resource` thành các dòng và giá trị "trang sau". Kho gộp id mới vào cuối danh sách bằng hợp của `OrderedSet`, nên id đã có (máy chủ dịch trang khi có dòng mới chen lên đầu) không bị lặp.
- **Lỗi**: trạng thái con trỏ chuyển sang `DONE` và query mang lỗi. Muốn thử lại thì phải xoá query khỏi kho.

Tải chi tiết dòng đi qua cùng tập "đang tải", với id dòng làm khoá.

### Xoá, nhân bản và các thao tác khác

- **Xoá hoặc lưu trữ**: kho đánh dấu các dòng là đang xoá (`LoadObject.deleting()`), gọi máy chủ; thành công thì xoá dòng khỏi `itemsByID` và khỏi mọi danh sách id; lỗi thì gắn lỗi lên từng dòng.
- **Nhân bản**: máy chủ trả về các dòng mới (thường chỉ có id). Kho tạo cho chúng `LoadObject` đang tải và chèn id lên đầu danh sách của query hiện tại. Khi cửa sổ thấy chúng, bước 3 ở trên tự tải chi tiết.
- **Tạo hay nhân bản từ nơi khác** (một hộp thoại không biết gì về bảng): kho nghe sự kiện và làm như trên.
- **Đăng hay lưu**: dòng bị đánh dấu đang tải cho tới khi máy chủ trả bản mới.

## Bên trong: một tập "đang tải" cho hai loại khoá

`RecollectDataManager` có đúng một tập để chống gọi trùng, và nó dùng tập này cho cả khoá query lẫn id dòng. Khoá query là chuỗi dựng từ bộ lọc; id dòng là chuỗi số. Thực tế hai loại hiếm khi trùng, nhưng không có gì bảo đảm điều đó: nếu một ngày khoá query của một bộ lọc rỗng trùng với một id, việc tải dòng sẽ chặn việc tải trang hoặc ngược lại, và lỗi kiểu này gần như không tái hiện được.

Bản viết lại dùng hai tập riêng. Chi phí là một dòng code.

Điểm thứ hai: kho gọi `getItems` ngay trong `get`, tức một hàm đọc có tác dụng phụ. Với Flux thì chấp nhận được vì việc gọi máy chủ là bất đồng bộ và có chống trùng. Bản viết lại giữ ý đó nhưng đẩy việc xin vào `queueMicrotask`, để gọi `view` trong lúc React render không làm thay đổi kho giữa chừng.

## Viết lại

::: spoiler `src/lib/pagedListCache.ts`: cache cho bảng cuộn dài với trạng thái theo dòng

```ts
/**
 * Cache cho bảng cuộn dài (danh sách quảng cáo, bài nháp, file...):
 * - dữ liệu theo id nằm một chỗ, danh sách id theo từng query nằm chỗ khác;
 * - mỗi dòng có trạng thái riêng: đang tải, đang xoá, lỗi, sẵn sàng;
 * - hỏi "cửa sổ đang thấy" thì cache tự xin trang tiếp khi cửa sổ chạm cuối danh sách đã biết,
 *   và tự xin chi tiết những dòng đang thấy mà còn là chỗ giữ chỗ;
 * - trang mới gộp vào danh sách cũ, id trùng bị bỏ (máy chủ dịch trang khi có dòng mới);
 * - xoá: đánh dấu "đang xoá" ngay, xong thì gỡ khỏi mọi query; nhân bản: chèn chỗ giữ chỗ lên đầu.
 * Ý tưởng từ RecollectDataStore, RecollectDataCache và RecollectDataManager của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export type RowStatus = 'loading' | 'ready' | 'deleting' | 'error';

export interface Row<T> {
  id: string;
  status: RowStatus;
  value?: T;
  error?: string;
}

export interface Page<T> {
  items: T[];
  /** Con trỏ trang sau, null là hết. */
  next: string | null;
}

export interface Resource<T extends { id: string }> {
  getPage(query: string, cursor: string | null): Promise<Page<T>>;
  getItem?(id: string): Promise<T>;
  deleteItem?(id: string): Promise<void>;
  /** Trả về các bản sao máy chủ vừa tạo (thường chỉ có id). */
  duplicateItem?(id: string): Promise<string[]>;
}

export interface WindowView<T> {
  rows: Row<T>[];
  /** Số id đã biết của query (không phải tổng trên máy chủ). */
  known: number;
  hasMore: boolean;
  loadingMore: boolean;
  /** Cửa sổ đòi xa hơn một trang so với những gì đã biết. */
  farAhead: boolean;
  error?: string;
}

interface QueryState {
  ids: string[];
  /** undefined: chưa tải trang nào; null: hết trang. */
  cursor: string | null | undefined;
  error?: string;
}

export interface PagedListCacheOptions {
  /** Số dòng nhìn trước sau cửa sổ. Facebook dùng 1. */
  lookahead?: number;
}

export function createPagedListCache<T extends { id: string }>(resource: Resource<T>, options: PagedListCacheOptions = {}) {
  const lookahead = options.lookahead ?? 1;
  const items = new Map<string, Row<T>>();
  const queries = new Map<string, QueryState>();
  // Hai tập "đang bay" riêng: query và id có thể trùng chuỗi.
  const pageInFlight = new Set<string>();
  const itemInFlight = new Set<string>();
  const listeners = new Set<() => void>();
  let version = 0;

  const emit = () => {
    version++;
    listeners.forEach((fn) => fn());
  };

  const queryState = (q: string): QueryState => {
    let s = queries.get(q);
    if (!s) {
      s = { ids: [], cursor: undefined };
      queries.set(q, s);
    }
    return s;
  };

  const hasMore = (q: string) => queryState(q).cursor !== null;

  /** Gộp trang mới vào cuối, bỏ id đã có (như OrderedSet.union). */
  function append(q: string, page: Page<T>) {
    const s = queryState(q);
    const seen = new Set(s.ids);
    for (const item of page.items) {
      items.set(item.id, { id: item.id, status: 'ready', value: item });
      if (!seen.has(item.id)) {
        seen.add(item.id);
        s.ids.push(item.id);
      }
    }
    s.cursor = page.next;
  }

  function loadNextPage(q: string) {
    const s = queryState(q);
    if (pageInFlight.has(q) || s.cursor === null) return;
    pageInFlight.add(q);
    emit();
    resource.getPage(q, s.cursor ?? null).then(
      (page) => {
        pageInFlight.delete(q);
        append(q, page);
        emit();
      },
      (err: unknown) => {
        pageInFlight.delete(q);
        // Như Facebook: lỗi thì coi như hết trang, cả query mang lỗi.
        s.cursor = null;
        s.error = err instanceof Error ? err.message : String(err);
        emit();
      },
    );
  }

  function loadItems(ids: string[]) {
    const getItem = resource.getItem;
    if (!getItem) return;
    for (const id of ids) {
      if (itemInFlight.has(id)) continue;
      itemInFlight.add(id);
      getItem(id).then(
        (value) => {
          itemInFlight.delete(id);
          const old = items.get(id);
          items.set(id, { id, status: 'ready', value: { ...old?.value, ...value } as T });
          emit();
        },
        (err: unknown) => {
          itemInFlight.delete(id);
          const old = items.get(id);
          if (old) items.set(id, { ...old, status: 'error', error: err instanceof Error ? err.message : String(err) });
          emit();
        },
      );
    }
  }

  /**
   * Đọc một cửa sổ của query. Hàm này có tác dụng phụ có chủ đích: xin trang tiếp và chi tiết dòng
   * nếu cần. Gọi trong render là được, vì việc xin luôn bất đồng bộ và có chống trùng.
   */
  function view(q: string, start: number, count: number): WindowView<T> {
    const s = queryState(q);
    if (s.error) {
      return { rows: [], known: 0, hasMore: false, loadingMore: false, farAhead: false, error: s.error };
    }
    const end = start + count;
    const rows = s.ids
      .slice(start, end)
      .map((id) => items.get(id))
      .filter((r): r is Row<T> => r !== undefined);

    const placeholders = rows.filter((r) => r.status === 'loading').map((r) => r.id);
    if (placeholders.length) queueMicrotask(() => loadItems(placeholders));

    const missing = hasMore(q) ? Math.max(0, end - s.ids.length + lookahead) : 0;
    const farAhead = missing > count + lookahead;
    if (missing > 0) queueMicrotask(() => loadNextPage(q));

    return {
      rows,
      known: s.ids.length,
      hasMore: hasMore(q),
      loadingMore: pageInFlight.has(q) || missing > 0,
      farAhead,
    };
  }

  function setStatus(ids: string[], status: RowStatus, error?: string) {
    for (const id of ids) {
      const row = items.get(id);
      if (row) items.set(id, { ...row, status, error });
    }
  }

  function removeEverywhere(ids: string[]) {
    const gone = new Set(ids);
    ids.forEach((id) => items.delete(id));
    for (const s of queries.values()) s.ids = s.ids.filter((id) => !gone.has(id));
  }

  function remove(ids: string[]) {
    const del = resource.deleteItem;
    if (!del) return;
    setStatus(ids, 'deleting');
    emit();
    for (const id of ids) {
      del(id).then(
        () => {
          removeEverywhere([id]);
          emit();
        },
        (err: unknown) => {
          setStatus([id], 'error', err instanceof Error ? err.message : String(err));
          emit();
        },
      );
    }
  }

  function duplicate(id: string, q: string) {
    const dup = resource.duplicateItem;
    if (!dup) return;
    dup(id).then(
      (newIds) => {
        for (const n of newIds) if (!items.has(n)) items.set(n, { id: n, status: 'loading' });
        const s = queryState(q);
        const fresh = newIds.filter((n) => !s.ids.includes(n));
        s.ids = [...fresh, ...s.ids];
        emit();
      },
      (err: unknown) => {
        setStatus([id], 'error', err instanceof Error ? err.message : String(err));
        emit();
      },
    );
  }

  /** Bỏ lỗi và bắt đầu lại query từ trang đầu. */
  function retry(q: string) {
    queries.delete(q);
    emit();
  }

  return {
    view,
    remove,
    duplicate,
    retry,
    getRow: (id: string) => items.get(id),
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getVersion: () => version,
  };
}
```

:::

## Đi qua code

- **`Resource<T>`** là phần gọi máy chủ: `getPage(query, cursor)` bắt buộc, `getItem`, `deleteItem`, `duplicateItem` tuỳ chọn. Con trỏ là chuỗi, `null` là hết trang.
- **`items`** và **`queries`** là hai bảng tách nhau. `QueryState.cursor` có ba giá trị: `undefined` (chưa tải trang nào, tương đương `NOT_INITIALIZED`), một chuỗi (trang sau), `null` (hết, tương đương `DONE`).
- **`pageInFlight`** và **`itemInFlight`** là hai tập chống gọi trùng, tách nhau.
- **`append`** gộp trang mới vào cuối, bỏ id đã có, giống hợp `OrderedSet`.
- **`view(q, start, count)`** là hàm thành phần gọi mỗi lần render. Nó trả các dòng trong cửa sổ, số id đã biết, còn trang hay không, có đang xin thêm hay không, và `farAhead` khi cửa sổ đòi xa hơn một trang. Bản gốc ném lỗi ở trường hợp này; bản viết lại trả cờ để thành phần tự quyết (giới hạn chiều cao cuộn, hiện thông báo).
- **`remove`**, **`duplicate`**, **`retry`** tương ứng với xoá, nhân bản và xoá query để tải lại. Mỗi dòng xoá đi một yêu cầu riêng, nên một dòng lỗi không kéo các dòng khác theo.
- **`subscribe`** và **`getVersion`** khớp với `useSyncExternalStore` của React.

## Tại sao không làm cách khác?

- **Mỗi query một mảng dòng đầy đủ.** Đơn giản, nhưng một dòng nằm trong hai query là hai bản, sửa bản này bản kia không biết. Xoá phải duyệt và so từng dòng.
- **Một cờ `loading` cho cả bảng.** Xoá một dòng làm cả bảng mờ đi, hoặc phải tự giữ một tập "đang xoá" bên ngoài. Trạng thái theo dòng gom mọi thứ vào một chỗ.
- **Xin trước nhiều trang.** Tốn băng thông cho những trang người dùng không cuộn tới, và với phân trang bằng con trỏ thì trang thứ ba phải đợi trang thứ hai. Một trang phía trước là đủ khi thanh cuộn chỉ dài theo số dòng đã biết.
- **Phân trang bằng số trang (offset).** Nhảy cóc được, nhưng khi có dòng mới chen lên đầu, trang sau bị dịch và dòng bị lặp hoặc bị mất. Con trỏ cộng hợp tập có thứ tự xử lý được việc lặp; việc mất dòng phụ thuộc máy chủ.

## Edge case và cạm bẫy

- **Thanh cuộn dài theo tổng số trên máy chủ.** Nếu thành phần dựng thanh cuộn theo tổng số (ví dụ 10.000 dòng) trong khi mới biết 50, người dùng kéo xuống đáy là cửa sổ đòi xa hơn một trang. Dựng theo số đã biết cộng một dòng "đang tải thêm", như demo.
- **Lỗi một trang làm hỏng cả query.** Theo cách của Facebook, trang thứ năm lỗi thì bốn trang trước cũng không hiện nữa. Nếu muốn giữ những gì đã có, lưu lỗi riêng cho lần xin trang thay vì cho cả query.
- **Nhân bản ở query khác.** Bản sao được chèn vào query đang xem; các query khác không biết cho tới khi tải lại. Nếu bản sao chắc chắn thuộc query khác, chèn luôn hoặc đánh dấu query đó cần tải lại.
- **Dữ liệu dòng cũ.** Cache không có hạn dùng. Với dữ liệu thay đổi thường xuyên (số tiền đã chi), cần xoá query theo thời gian hoặc khi có sự kiện.
- **Xin trong render.** `view` có tác dụng phụ; với React Strict Mode render hai lần, chống trùng bằng hai tập đang bay là thứ giữ cho máy chủ không bị gọi hai lần.

## Dùng trong dự án

```ts
import { useSyncExternalStore } from 'react';
import { createPagedListCache } from './pagedListCache';

const files = createPagedListCache<FileRow>({
  getPage: (q, cursor) => api.get('/files', { q, cursor }).then((r) => ({ items: r.data, next: r.next })),
  getItem: (id) => api.get(`/files/${id}`),
  deleteItem: (id) => api.delete(`/files/${id}`),
  duplicateItem: (id) => api.post(`/files/${id}/copy`).then((r) => r.ids),
});

export function useFileWindow(q: string, start: number, count: number) {
  useSyncExternalStore(files.subscribe, files.getVersion);
  return files.view(q, start, count);
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createPagedListCache } from './pagedListCache';

const tick = () => new Promise((r) => setTimeout(r, 0));

test('chỉ xin trang tiếp khi cửa sổ chạm cuối', async () => {
  const getPage = vi.fn(async (_q: string, c: string | null) => ({
    items: Array.from({ length: 10 }, (_, i) => ({ id: `${Number(c ?? 0) + i}` })),
    next: String(Number(c ?? 0) + 10),
  }));
  const cache = createPagedListCache({ getPage });
  cache.view('q', 0, 5);
  await tick();
  expect(getPage).toHaveBeenCalledTimes(1);
  cache.view('q', 0, 5); // còn xa cuối
  await tick();
  expect(getPage).toHaveBeenCalledTimes(1);
  cache.view('q', 5, 5); // 5 + 5 − 10 + 1 = 1 dòng thiếu
  await tick();
  expect(getPage).toHaveBeenCalledTimes(2);
});

test('id trùng giữa hai trang không bị lặp', async () => {
  const pages = [{ items: [{ id: 'a' }, { id: 'b' }], next: '1' }, { items: [{ id: 'b' }, { id: 'c' }], next: null }];
  const cache = createPagedListCache({ getPage: async (_q, c) => pages[c ? 1 : 0] });
  cache.view('q', 0, 2);
  await tick();
  cache.view('q', 1, 2);
  await tick();
  expect(cache.view('q', 0, 10).rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
});

test('xoá lỗi chỉ đánh dấu dòng đó', async () => {
  const cache = createPagedListCache({
    getPage: async () => ({ items: [{ id: '1' }, { id: '2' }], next: null }),
    deleteItem: async (id) => { if (id === '2') throw new Error('nope'); },
  });
  cache.view('q', 0, 2);
  await tick();
  cache.remove(['1', '2']);
  await tick();
  expect(cache.view('q', 0, 2).rows.map((r) => [r.id, r.status])).toEqual([['2', 'error']]);
});
```

:::

## So với thư viện và chuẩn web

- **TanStack Query** (`useInfiniteQuery`) giữ các trang theo khoá query với `getNextPageParam`; nó không tách dữ liệu theo id, nên cập nhật một dòng nằm trong nhiều query phải tự sửa từng cache.
- **Apollo Client** và **Relay** chuẩn hoá dữ liệu theo id (giống `itemsByID`) và giữ danh sách bằng connection có con trỏ; đây là bản đầy đủ của cùng ý tưởng, cho GraphQL.
- **RTK Query** với `createEntityAdapter` tách `entities` theo id khỏi mảng `ids`, gần nhất với cách Recollect chia trạng thái.
- **TanStack Virtual**, **react-window** lo phần tính cửa sổ đang thấy; cache này lo phần "dữ liệu cho cửa sổ đó". Hai thứ ghép với nhau qua `start` và `count`.
- Trong series: [#88](/blogs/facebook-relay-optimistic-store) (lớp lạc quan trong kho Relay), [#68](/blogs/facebook-multikey-memo-interning) (ghi nhớ nhiều khoá, nơi `LoadObject` xuất hiện).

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

- **#158 Cache cho bảng cuộn dài, chỉ xin trước một trang** (bài này)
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




