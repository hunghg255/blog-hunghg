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
