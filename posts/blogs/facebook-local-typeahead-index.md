---
title: 'Học từ Facebook #132: Chỉ mục ngược cho ô tìm bạn bè, giao kết quả bằng bộ đếm'
description: 'Ô tìm người trong Messenger tải sẵn danh sách bạn bè và nhóm chat gần đây, rồi tìm ngay trên trình duyệt. SearchSourceCallbackManager giữ một chỉ mục ngược từ từ sang id, giao kết quả của từng từ trong query bằng một bộ đếm thay vì giao tập hợp, gộp kết quả cục bộ với kết quả server đã cache theo tiền tố dài nhất, và giữ đăng ký để chạy lại khi có dữ liệu mới. Bài này đi qua từng phần, cùng vài chỗ tốn thừa và một phép so sánh id dễ sai.'
date: '2026-12-13T22:40'
series: facebook
seriesOrder: 132
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-local-typeahead-index.png
tags: ['facebook', 'search', 'typeahead', 'inverted-index', 'messenger']
---

Gõ "ng" vào ô tìm kiếm của Messenger, danh sách người có tên bắt đầu bằng "Ng" hiện ra trước khi ngón tay rời phím. Không có yêu cầu mạng nào ở bước đó: Messenger đã tải sẵn khoảng một trăm người bạn và nhóm chat gần đây lúc bạn mở ô tìm kiếm, và tìm ngay trên trình duyệt.

Bài [#25](/blogs/facebook-search-diacritics-tokenize) đã nói về `TokenizeUtil`: cách Facebook bỏ dấu, tách từ và so khớp đầu từ. Bài [#100](/blogs/facebook-typeahead-stable-results) nói về việc giữ danh sách kết quả không nhảy. Bài này đi vào phần ở giữa: **cấu trúc dữ liệu** giúp tìm nhanh trong vài nghìn mục, và cách nó gộp dữ liệu cục bộ với dữ liệu server trả về sau.

> [!TIP]
> **Tóm tắt**
> - **Chỉ mục ngược**: mỗi từ (đã bỏ dấu, viết thường) trỏ tới tập id có từ đó trong tên hoặc từ khoá.
> - **Giao bằng bộ đếm**: duyệt từng từ của query, id khớp từ thứ k chỉ được tăng lên k nếu nó đang ở k − 1. Cuối cùng giữ id có số đếm bằng số từ. Không phải tạo tập trung gian.
> - **Chỉ mục chỉ là bộ lọc thô**: khi một từ trong chỉ mục khớp được hai từ của query, kết quả được lọc lại bằng hàm so khớp đầy đủ.
> - **Hai nguồn, một danh sách**: kết quả từ chỉ mục cục bộ đứng trước, kết quả server (cache theo query, dùng lại với tiền tố dài nhất) đứng sau, bỏ trùng.
> - **Đăng ký chờ dữ liệu**: query chưa được đánh dấu "hết" thì callback được giữ lại và chạy lại mỗi khi có mục mới.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/local-typeahead" title="Demo local-typeahead" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/local-typeahead" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/localTypeahead.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/localTypeahead.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

Hai module:

- `SearchSourceCallbackManager` (`188.js`): lớp dùng chung cho nhiều ô typeahead. Nhận `parseFn` (tách từ), `matchFn` (so khớp đầy đủ), `indexFn` (chuỗi để đánh chỉ mục, mặc định tên cộng từ khoá) và một tập id bị loại.
- `MessengerTypeaheadLocalCache` (`85.js`): một instance của lớp trên cho ô tìm kiếm Messenger, dùng `TokenizeUtil.parse` và `TokenizeUtil.isQueryMatch`.

Dữ liệu vào bằng hai đường:

```js
manager.addLocalEntries(entries);                     // danh bạ tải sẵn
manager.addQueryEntries(entries, query, status);      // server trả kết quả cho một query
```

Và một hàm tìm kiếm trả kết quả qua callback, có thể gọi nhiều lần:

```js
const id = manager.search(query, (results, query, status) => render(results));
// status là ACTIVE (còn có thể có thêm) hoặc COMPLETE
```

Phía Messenger, lần đầu ai đó tìm kiếm, cache tải 100 bạn bè (hoặc danh sách chat, tuỳ cấu hình) cùng các nhóm chat gần đây, đưa cả hai vào bằng `addLocalEntries`, rồi mới chạy query. Nhóm chat được gán `order` theo vị trí trong danh sách hội thoại, nên nhóm vừa nhắn tin đứng trước.

## Bên trong: chỉ mục ngược

`addLocalEntries` làm ba việc với mỗi mục:

```js
for (const entry of list) {
  const id = entry.getUniqueID();
  const text = indexFn(entry);                // "Nguyễn Văn An an.nguyen"
  this.entries[id] = entry;
  this.texts[id] = text;
  for (const token of parseFn(text).tokens) {  // ["nguyen", "van", "an", "an", "nguyen"]
    (this.index[token] ??= {})[id] = true;
  }
}
this.rerunPendingSearches();
```

Từ đã qua `parseFn` nên đã bỏ dấu và viết thường: "Nguyễn" và "nguyen" là cùng một khoá. Chỉ mục ngược là cấu trúc của mọi công cụ tìm kiếm toàn văn, từ Lucene tới bộ tìm kiếm trong IDE: thay vì hỏi "mục này có những từ nào", nó trả lời "từ này nằm ở những mục nào".

## Bên trong: giao bằng bộ đếm

Query "ng an" phải trả về những người có một từ bắt đầu bằng "ng" **và** một từ bắt đầu bằng "an" (từ cuối được coi là tiền tố vì người dùng còn đang gõ). Cách hiển nhiên là lấy tập id của từng từ rồi giao chúng. Facebook dùng một bộ đếm:

```js
const counter = {};
let k = 0;
tokens.forEach((token, i) => {
  if (seen[token]) return;          // bỏ từ lặp
  seen[token] = true;
  k++;
  for (const key in this.index) {
    const exact = key === token;
    const prefix = (alwaysPrefix || i === lastIndex) && key.startsWith(token);
    if (!exact && !prefix) continue;
    for (const id in this.index[key]) {
      if (i === 0 || counter[id] === k - 1) counter[id] = k;
    }
  }
});
let ids = Object.keys(counter).filter((id) => counter[id] === k);
```

Một id chỉ lên được mức k nếu nó đã ở mức k − 1, tức là đã khớp mọi từ trước đó. Id khớp từ thứ hai mà không khớp từ thứ nhất không bao giờ vào bộ đếm. Sau vòng cuối, id ở mức k là phần giao.

Lợi ích là chỉ có một Map duy nhất, không tạo tập trung gian. Với từ có nhiều khoá khớp tiền tố ("ng" khớp "nga", "ngoc", "nguyen"…), các khoá đó cùng đẩy id lên mức k mà không cần hợp chúng trước: id đã ở k thì phép kiểm tra `counter[id] === k − 1` sai, và nó cứ ở k.

## Bên trong: khi nào phải lọc lại

Chỉ mục không biết từ nào của mục đã "dùng" cho từ nào của query. Query "an an" (tìm người có hai từ "an") với mục "Nguyễn Văn An" sẽ khớp cả hai lần vào cùng một từ "an". Query "an a" cũng vậy: từ "an" của mục thoả cả "an" lẫn tiền tố "a".

Bản gốc giữ một cờ "mơ hồ" và gọi `matchFn` để lọc lại khi cờ bật, hoặc khi query có từ lặp. `matchFn` là `TokenizeUtil.isQueryMatch`, hàm so khớp đúng nghĩa (mỗi từ của query phải khớp một từ khác nhau của mục).

Vấn đề là cờ được bật **quá dễ**. Trong vòng duyệt khoá, khoá nào không khớp từ đang xét mà chưa từng được khớp chính xác trước đó cũng bật cờ:

```js
if (!exact && !prefix) {
  if (!matchedExactly[key]) ambiguous = true;
  continue;
}
```

Với từ vựng có hàng nghìn khoá, gần như luôn có một khoá không khớp, nên cờ gần như luôn bật và mọi kết quả đều đi qua `matchFn`. Chỉ mục vẫn thu hẹp ứng viên (đó mới là phần đắt), nhưng phần lọc lại chạy cả khi không cần.

Một chi tiết tốn khác: vòng `for (key in this.index)` duyệt **toàn bộ từ vựng** cho mỗi từ của query, kể cả từ không phải tiền tố. Tra chính xác có thể là một phép truy cập `this.index[token]`, nhưng vì code dùng chung một vòng cho cả hai trường hợp nên nó cũng thành O(số từ vựng). Với 100 hay 200 người bạn, từ vựng chỉ vài trăm khoá và chuyện này không đáng kể.

Bản viết lại tra khoá chính xác trực tiếp, chỉ duyệt từ vựng khi cần khớp tiền tố, và chỉ bật cờ mơ hồ khi một khoá của chỉ mục đã được dùng cho một từ khác của query.

## Bên trong: kết quả server và cache theo tiền tố

Khi danh bạ cục bộ không đủ, ô tìm kiếm hỏi server. Kết quả trả về đi vào `addQueryEntries`:

```js
addQueryEntries(entries, query, status) {
  if (status === 'COMPLETE') this.exhausted[query] = true;
  const key = parseFn(query).flatValue;
  this.queryCache[key] = toSet(this.resultIds(query));   // giữ cả kết quả hiện có
  for (const e of entries) {
    this.entries[e.getUniqueID()] = e;
    this.texts[e.getUniqueID()] = indexFn(e);
    this.queryCache[key][e.getUniqueID()] = true;
  }
  this.rerunPendingSearches();
}
```

Mục từ server **không** vào chỉ mục ngược, chỉ vào bảng mục và cache của query đó. Khi tìm một query mới, cache được dùng theo **tiền tố dài nhất**: query "nguyen va" dùng lại kết quả đã cache của "nguyen" (nếu chưa có cache cho chính "nguyen va"), lọc lại bằng `matchFn`. Người dùng gõ thêm chữ thì danh sách chỉ hẹp lại, nên kết quả của tiền tố là tập cha đúng của kết quả mới.

Danh sách cuối cùng ghép hai phần: kết quả chỉ mục cục bộ đã sắp xếp, rồi kết quả cache đã sắp xếp, bỏ id trùng, bỏ id đã bị xoá khỏi bảng mục, bỏ id trong tập loại trừ. Mỗi phần được sắp theo cùng một thứ tự:

1. Mục khớp đầy đủ (`matchFn` đúng) trước.
2. `order` nhỏ trước.
3. Tên ngắn trước: gõ "an" thì "An" đứng trên "Anh Thư".
4. Cuối cùng so `getUniqueID()` bằng phép **trừ**: `a.getUniqueID() - b.getUniqueID()`.

Phép trừ ở bước 4 đổi chuỗi id sang số. Id người dùng và id nhóm chat của Facebook là chuỗi số dài, nhiều id vượt `Number.MAX_SAFE_INTEGER` (khoảng 9 triệu tỉ), nên hai id khác nhau có thể đổi ra cùng một số và phép trừ ra 0. Lớp này lại là lớp dùng chung: ô typeahead nào đưa vào id không phải số sẽ nhận `NaN` từ hàm so sánh, và khi đó thứ tự của `sort` không xác định. Đây là bước hoà cuối cùng nên hiếm khi lộ ra, nhưng bản viết lại so như chuỗi cho chắc.

## Bên trong: đăng ký chờ dữ liệu

```js
search(query, callback) {
  const exhausted = this.runOnce(query, callback);   // gọi callback ngay với kết quả hiện có
  if (exhausted) return 0;
  this.subscriptions.push({ query, callback });
  this.pending.push(this.subscriptions.length - 1);
  return this.subscriptions.length - 1;
}
```

Callback được gọi ngay với những gì đang có. Nếu query chưa được đánh dấu hết, nó được giữ lại, và mỗi lần `addLocalEntries` hay `addQueryEntries` chạy, mọi đăng ký đang chờ chạy lại. Query nào vừa thành "hết" thì bị gỡ. Mảng đăng ký bắt đầu bằng `[undefined]` để id đầu tiên là 1, giữ 0 làm giá trị "không có đăng ký".

Phía Messenger gọi `search` nhưng **bỏ qua id trả về**, nên không bao giờ gỡ đăng ký được. Và Messenger không bao giờ đánh dấu query nào là hết. Mỗi chữ người dùng gõ để lại một đăng ký chạy lại mãi mãi. May là danh bạ chỉ được nạp thêm đúng một lần (trang bạn bè thứ hai, tải lười sau lần tìm đầu tiên), nên trong thực tế các đăng ký cũ chạy lại một lần rồi nằm yên. Với một nguồn dữ liệu nạp liên tục, đó sẽ là rò rỉ thật.

Một chi tiết nhỏ nữa ở phía Messenger: trang 100 bạn đầu tiên lọc bỏ tài khoản tưởng niệm (`isMemorializedUser`), còn trang tải lười sau đó thì không.

## Viết lại

::: spoiler `src/lib/localTypeahead.ts`: TypeaheadIndex và linearSearch

```ts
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
```

:::

## Đi qua code

- **`addLocal`** đánh chỉ mục bằng `fold` và `tokenize` của bài [#25](/blogs/facebook-search-diacritics-tokenize). Chỉ mục là `Map<string, Set<string>>`.
- **`lookupIndex`** là phần giao bằng bộ đếm. Khoá chính xác lấy thẳng từ Map; chỉ từ được coi là tiền tố mới duyệt từ vựng. `usedIndexTokens` ghi khoá nào đã dùng cho một từ của query; dùng lại thì bật `ambiguous`. `lastStats` ghi lại số ứng viên, số khoá đã duyệt và có phải lọc lại không, để demo hiển thị.
- **`lookupQueryCache`** tìm khoá cache là tiền tố dài nhất của query đã chuẩn hoá. Trùng khớp hoàn toàn thì dùng nguyên, không thì lọc lại.
- **`sortIds`** giữ bốn bước sắp xếp, bước cuối so chuỗi.
- **`search`** trả về 0 nếu query đã hết, không thì trả id đăng ký để `unsubscribe`. Demo có công tắc giữ đăng ký như Messenger để thấy số đăng ký tăng theo từng chữ gõ.
- **`linearSearch`** lọc tuyến tính toàn bộ danh sách, để so tốc độ và để test: với 11 query khác nhau trên danh sách mẫu, kết quả của chỉ mục (không tính thứ tự) giống hệt lọc tuyến tính.

## Tại sao không làm cách khác?

**Lọc tuyến tính mỗi lần gõ.** Với 200 người, `list.filter(match)` mất dưới một mili giây và đơn giản hơn nhiều. Chỉ mục đáng giá khi danh sách lên hàng nghìn, hoặc khi hàm so khớp đắt (bỏ dấu, tách từ mỗi lần). Demo dựng 2000 tên và đo thời gian của cả hai cách cho từng query để bạn tự so.

**Trie.** Cây tiền tố trả lời "mọi từ bắt đầu bằng ng" mà không duyệt cả từ vựng. Facebook không dùng, có lẽ vì từ vựng nhỏ. Bản viết lại cũng không, để giữ gần bản gốc; nếu từ vựng lên chục nghìn, trie hoặc một mảng từ đã sắp xếp cộng tìm nhị phân là bước tiếp theo.

**Giao tập hợp.** `ids = tokens.map(lookup).reduce(intersect)` dễ đọc. Bộ đếm tránh được việc phải hợp mọi khoá tiền tố thành một tập trước khi giao, và có thể dừng sớm (id không ở mức k − 1 thì bỏ qua ngay).

**Đưa mọi thứ vào chỉ mục, kể cả kết quả server.** Kết quả server cho "an" có thể khớp theo những trường mà client không có (biệt danh, tên cũ). Đưa chúng vào chỉ mục bằng tên hiển thị sẽ làm chúng biến mất khỏi kết quả của chính query đã trả về chúng. Cache theo query giữ đúng câu trả lời của server.

## Edge case và cạm bẫy

- **Xoá mục.** `removeEntry` chỉ xoá khỏi bảng mục; chỉ mục ngược vẫn giữ id. Kết quả vẫn đúng vì bước ghép bỏ id không còn trong bảng mục, nhưng chỉ mục cứ lớn dần nếu danh sách thay đổi nhiều. Cần xây lại định kỳ hoặc xoá thật khỏi từng tập.
- **Thứ tự từ trong query.** Với `alwaysPrefixMatch`, bản gốc sắp các từ theo độ dài giảm dần (`sortedTokens`) trước khi duyệt, để từ dài, hiếm, lọc mạnh đi trước. Không có cờ đó thì chỉ từ cuối là tiền tố, đúng với ô đang gõ.
- **Query rỗng.** `parseQuery('')` không có từ nào, bộ đếm rỗng, kết quả rỗng. Muốn hiện "gần đây" khi ô trống thì phải xử lý riêng, không qua chỉ mục.
- **Callback chạy lại nhiều lần.** Code hiển thị phải chịu được việc nhận kết quả cho một query cũ sau khi người dùng đã gõ tiếp. So `query` trong callback với giá trị hiện tại của ô trước khi render.
- **Tập loại trừ.** Dùng để bỏ chính người dùng hoặc người đã có trong cuộc trò chuyện. Nó được áp ở bước ghép, nên không làm chỉ mục nhỏ đi.

## Dùng trong dự án

```tsx
const index = new TypeaheadIndex<Contact>({ exclusions: [me.id] });
index.addLocal(await fetchTopContacts());

function useContactSearch(query: string) {
  const [results, setResults] = useState<Contact[]>([]);
  useEffect(() => {
    if (!query.trim()) return setResults([]);
    const sub = index.search(query, (list, q) => {
      if (q === query) setResults(list.slice(0, 8));
    });
    const ctrl = new AbortController();
    fetchContacts(query, ctrl.signal)
      .then(({ items, done }) => index.addQueryResults(query, items, done ? 'complete' : 'active'))
      .catch(() => {});
    return () => {
      ctrl.abort();
      index.unsubscribe(sub);       // điều Messenger quên làm
    };
  }, [query]);
  return results;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { TypeaheadIndex, linearSearch } from './localTypeahead';

const people = [
  { id: '1', title: 'Nguyễn Văn An' },
  { id: '2', title: 'Trần Thị Ánh' },
  { id: '3', title: 'An Nguyên' },
  { id: '4', title: 'Lê Minh Ngọc' },
];

describe('local typeahead', () => {
  const idx = new TypeaheadIndex<(typeof people)[number]>();
  idx.addLocal(people);

  it('giống lọc tuyến tính, không tính thứ tự', () => {
    for (const q of ['an', 'ng', 'nguyen a', 'an an', 'tran anh', 'x']) {
      const got = idx.resultIds(q).sort();
      const want = linearSearch(people, q).map((p) => p.id).sort();
      expect(got).toEqual(want);
    }
  });

  it('từ trùng thì phải lọc lại', () => {
    idx.resultIds('an an');
    expect(idx.lastStats?.verified).toBe(true);
  });

  it('kết quả server đứng sau kết quả cục bộ và được dùng lại cho tiền tố', () => {
    idx.addQueryResults('ng', [{ id: '9', title: 'Ngô Bảo' }], 'active');
    expect(idx.resultIds('ng').at(-1)).toBe('9');
    expect(idx.resultIds('ngo')).toContain('9');
  });

  it('đăng ký được giữ tới khi query hết', () => {
    const seen: number[] = [];
    const sub = idx.search('le', (r) => seen.push(r.length));
    expect(sub).toBeGreaterThan(0);
    idx.addQueryResults('le', [{ id: '7', title: 'Lê Hoa' }], 'complete');
    expect(seen).toEqual([1, 2]);
    expect(idx.subscriptionCount).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **FlexSearch**, **MiniSearch**, **Lunr** đều là chỉ mục ngược chạy trên trình duyệt, có khớp tiền tố, khớp mờ và chấm điểm (BM25 hoặc tương tự). Bản của Facebook nhỏ hơn nhiều: không chấm điểm, chỉ sắp theo luật cố định, đủ cho danh bạ vài trăm người.
- **Fuse.js** không có chỉ mục ngược; nó so mờ từng mục, hợp danh sách nhỏ và cần chịu lỗi chính tả.
- **`Intl.Collator`** với `sensitivity: 'base'` so sánh bỏ qua dấu và hoa thường, dùng được cho bước sắp xếp; còn bỏ dấu để đánh chỉ mục thì `String.prototype.normalize('NFD')` cộng xoá dấu kết hợp, như bài #25.
- **Datalist của HTML** (`<input list>`) gợi ý theo chuỗi con, do trình duyệt tự lọc, không điều khiển được thứ tự hay bỏ dấu.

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
- **#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm** (bài này)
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
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




