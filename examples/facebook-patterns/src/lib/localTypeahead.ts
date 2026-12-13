/**
 * Chỉ mục typeahead cục bộ: chỉ mục ngược "từ → id", giao kết quả bằng bộ
 * đếm, cache kết quả theo query và đăng ký chờ dữ liệu về.
 *
 * Viết lại từ ý tưởng của SearchSourceCallbackManager +
 * MessengerTypeaheadLocalCache trong code Facebook. Phần gấp dấu và so khớp
 * dùng lại bản viết lại ở bài #25 (searchTokenize).
 */
import { fold, isQueryMatch, parseQuery, tokenize } from './searchTokenize';

export interface Entry {
  id: string;
  title: string;
  keywords?: string;
  /** số nhỏ đứng trước (FB: thứ tự hội thoại gần đây) */
  order?: number;
}

export type QueryStatus = 'active' | 'complete';

export type SearchCallback<E> = (results: E[], query: string, status: QueryStatus) => void;

export interface LookupStats {
  /** số id ứng viên lấy từ chỉ mục ngược */
  fromIndex: number;
  /** số từ trong chỉ mục phải duyệt để tìm khớp tiền tố */
  scannedTokens: number;
  /** khoá cache query dùng lại (tiền tố dài nhất), nếu có */
  cacheKey: string | null;
  fromCache: number;
  /** có phải lọc lại bằng hàm so khớp đầy đủ không */
  verified: boolean;
}

export interface TypeaheadOptions<E extends Entry> {
  /** chuỗi để đánh chỉ mục; mặc định title + keywords như FB */
  indexText?: (e: E) => string;
  match?: (query: string, text: string) => boolean;
  /** coi mọi từ của query là tiền tố, không chỉ từ cuối */
  alwaysPrefix?: boolean;
  exclusions?: Iterable<string>;
}

export class TypeaheadIndex<E extends Entry> {
  private entries = new Map<string, E>();
  private texts = new Map<string, string>();
  private inverted = new Map<string, Set<string>>();
  private queryCache = new Map<string, Set<string>>();
  private exhausted = new Set<string>();
  private subs = new Map<number, { query: string; cb: SearchCallback<E> }>();
  private nextSub = 1;
  private indexText: (e: E) => string;
  private match: (q: string, text: string) => boolean;
  private alwaysPrefix: boolean;
  private excluded: Set<string>;
  lastStats: LookupStats | null = null;

  constructor(opts: TypeaheadOptions<E> = {}) {
    this.indexText = opts.indexText ?? ((e) => [e.title, e.keywords ?? ''].join(' '));
    this.match = opts.match ?? ((q, t) => isQueryMatch(q, t));
    this.alwaysPrefix = opts.alwaysPrefix ?? false;
    this.excluded = new Set(opts.exclusions ?? []);
  }

  get size() {
    return this.entries.size;
  }

  get vocabulary() {
    return this.inverted.size;
  }

  get subscriptionCount() {
    return this.subs.size;
  }

  /** Thêm mục cục bộ (danh bạ đã tải sẵn), rồi chạy lại các truy vấn đang chờ. */
  addLocal(list: E[]) {
    for (const e of list) {
      const text = this.indexText(e);
      this.entries.set(e.id, e);
      this.texts.set(e.id, text);
      for (const tok of tokenize(fold(text))) {
        let ids = this.inverted.get(tok);
        if (!ids) this.inverted.set(tok, (ids = new Set()));
        ids.add(e.id);
      }
    }
    this.flush();
  }

  /** Thêm kết quả server trả cho một query; complete = server không còn gì nữa. */
  addQueryResults(query: string, list: E[], status: QueryStatus) {
    if (status === 'complete') this.exhausted.add(query);
    const key = parseQuery(query).tokens.join(' ');
    const ids = new Set(this.resultIds(query));
    for (const e of list) {
      this.entries.set(e.id, e);
      this.texts.set(e.id, this.indexText(e));
      ids.add(e.id);
    }
    this.queryCache.set(key, ids);
    this.flush();
  }

  removeEntry(id: string) {
    // như bản gốc: chỉ xoá khỏi bảng mục, chỉ mục ngược lọc sau
    this.entries.delete(id);
  }

  /**
   * Trả kết quả ngay. Nếu query chưa "cạn", giữ đăng ký để chạy lại khi có
   * dữ liệu mới và trả về id đăng ký (0 nếu đã cạn).
   */
  search(query: string, cb: SearchCallback<E>): number {
    if (this.run(query, cb)) return 0;
    const id = this.nextSub++;
    this.subs.set(id, { query, cb });
    return id;
  }

  unsubscribe(id: number) {
    this.subs.delete(id);
  }

  setExhausted(query: string, on = true) {
    if (on) this.exhausted.add(query);
    else this.exhausted.delete(query);
  }

  private flush() {
    for (const [id, s] of [...this.subs]) if (this.run(s.query, s.cb)) this.subs.delete(id);
  }

  private run(query: string, cb: SearchCallback<E>): boolean {
    const done = this.exhausted.has(query);
    const results = this.resultIds(query).map((id) => this.entries.get(id) as E);
    cb(results, query, done ? 'complete' : 'active');
    return done;
  }

  /** Kết quả chỉ mục cục bộ trước, rồi kết quả cache query; bỏ trùng, bỏ id bị loại. */
  resultIds(query: string): string[] {
    const local = this.sortIds(query, this.lookupIndex(query));
    const cached = this.sortIds(query, this.lookupQueryCache(query));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of [...local, ...cached]) {
      if (seen.has(id) || !this.entries.has(id) || this.excluded.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  }

  /**
   * Giao bằng bộ đếm: duyệt từng từ (không trùng) của query, mỗi id khớp từ
   * thứ k chỉ được tăng lên k nếu nó đã đạt k - 1. Cuối cùng giữ id có
   * đếm bằng số từ.
   */
  private lookupIndex(query: string): string[] {
    const q = parseQuery(query);
    const tokens = this.alwaysPrefix ? [...q.tokens].sort((a, b) => b.length - a.length) : q.tokens;
    const lastIndex = q.lastIsPrefix ? tokens.length - 1 : -1;
    const counter = new Map<string, number>();
    const seenTokens = new Set<string>();
    let unique = 0;
    let scanned = 0;
    let ambiguous = false;
    const usedIndexTokens = new Set<string>();
    tokens.forEach((tok, i) => {
      if (seenTokens.has(tok)) return;
      seenTokens.add(tok);
      unique++;
      const prefixOk = this.alwaysPrefix || i === lastIndex;
      const hits = new Set<string>();
      const exact = this.inverted.get(tok);
      if (exact) hits.add(tok);
      if (prefixOk) {
        // không có trie: khớp tiền tố phải duyệt cả từ vựng, như bản gốc
        for (const key of this.inverted.keys()) {
          scanned++;
          if (key !== tok && key.startsWith(tok)) hits.add(key);
        }
      }
      for (const key of hits) {
        // một từ trong chỉ mục thoả hai từ của query: phải kiểm tra lại
        if (usedIndexTokens.has(key)) ambiguous = true;
        usedIndexTokens.add(key);
        for (const id of this.inverted.get(key) ?? []) {
          if (unique === 1 || counter.get(id) === unique - 1) counter.set(id, unique);
        }
      }
    });
    let ids = [...counter].filter(([, n]) => n === unique).map(([id]) => id);
    // chỉ mục chỉ là bộ lọc thô: không biết từ nào của mục đã "dùng" cho từ nào
    // của query, nên có trùng từ hoặc trùng khớp thì kiểm tra lại cho chắc
    const verify = ambiguous || unique < tokens.length;
    if (verify) ids = ids.filter((id) => this.match(query, this.texts.get(id) ?? ''));
    this.lastStats = { fromIndex: counter.size, scannedTokens: scanned, cacheKey: null, fromCache: 0, verified: verify };
    return ids;
  }

  /** Lấy kết quả của query đã cache có khoá là tiền tố dài nhất, rồi lọc lại. */
  private lookupQueryCache(query: string): string[] {
    const key = parseQuery(query).tokens.join(' ');
    let best: string | null = null;
    for (const k of this.queryCache.keys()) if (key.startsWith(k) && (best == null || k.length > best.length)) best = k;
    if (best == null) return [];
    let ids = [...(this.queryCache.get(best) ?? [])];
    if (best !== key) ids = ids.filter((id) => this.match(query, this.texts.get(id) ?? ''));
    if (this.lastStats) {
      this.lastStats.cacheKey = best;
      this.lastStats.fromCache = ids.length;
    }
    return ids;
  }

  /** Khớp đầy đủ trước, rồi order, rồi tên ngắn, rồi id (so như chuỗi, không trừ số). */
  private sortIds(query: string, ids: string[]): string[] {
    const full = new Map(ids.map((id) => [id, this.match(query, this.texts.get(id) ?? '')]));
    return [...ids].sort((a, b) => {
      const ma = full.get(a);
      const mb = full.get(b);
      if (ma !== mb) return ma ? -1 : 1;
      const ea = this.entries.get(a);
      const eb = this.entries.get(b);
      if (!ea || !eb) return 0;
      const oa = ea.order ?? Infinity;
      const ob = eb.order ?? Infinity;
      if (oa !== ob) return oa < ob ? -1 : 1;
      if (ea.title.length !== eb.title.length) return ea.title.length - eb.title.length;
      return a < b ? -1 : a > b ? 1 : 0;
    });
  }
}

/** Cách khác để so sánh: lọc tuyến tính toàn bộ danh sách mỗi lần gõ. */
export function linearSearch<E extends Entry>(list: E[], query: string, match = (q: string, t: string) => isQueryMatch(q, t)): E[] {
  return list.filter((e) => match(query, [e.title, e.keywords ?? ''].join(' ')));
}
