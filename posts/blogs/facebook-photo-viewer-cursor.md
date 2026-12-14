---
title: 'Học từ Facebook #217: Con trỏ lật ảnh trên một cửa sổ album, nhìn trước 4 ảnh và chỉ được lố một ô'
description: 'Trình xem ảnh của facebook.com mở một ảnh giữa album hàng nghìn ảnh mà client mới có vài chục. PhotoViewState giữ vị trí, chỉ cho lật lố một ô ra ngoài phần đã có, rồi mỗi lần lật nhìn trước 4 ảnh theo hướng vừa lật: vượt phần đã có thì xin máy chủ thêm, còn trong đó thì tải trước. Bài này đọc nó, chỉ ra chỗ có thể xin trùng, rồi viết lại thành hàm trả về danh sách việc cần làm.'
date: '2026-12-15T11:50'
series: facebook
seriesOrder: 217
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-photo-viewer-cursor.png
tags: ['facebook', 'pagination', 'preload', 'photo-viewer', 'javascript']
---

Bấm vào một ảnh trong album 2000 ảnh, trình xem mở ra ở ảnh đó và bấm "Sau" thì ảnh tiếp theo hiện ngay. Client không tải cả album; nó có một đoạn liền nhau quanh ảnh đang xem và lấp dần hai phía. Cái khó là quyết định **lúc nào** xin thêm, xin bao nhiêu, và ảnh nào nên tải trước để lần lật sau không phải chờ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), việc đó nằm ở `PhotoViewState`, dùng bởi `SpotlightViewerCoreMixin` (trình xem ảnh toàn màn hình). Module giữ album và con trỏ phân trang, `PhotoStore`, **không có trong dump**; phần nói về nó trong bài là suy luận từ cách `PhotoViewState` gọi.

> [!TIP]
> **Tóm tắt**
> - Client có một cửa sổ ảnh liền nhau `[offset, offset + length)`; con trỏ được lật trong đó, hoặc lố đúng một ô mỗi phía.
> - Mỗi lần lật: ảnh mới chưa có thì báo đang tải, có rồi mà chưa tải trước thì tải trước.
> - Rồi nhìn trước `BUFFER_SIZE = 4` ảnh theo hướng vừa lật: vượt mép cửa sổ thì xin máy chủ 4 ảnh từ con trỏ ở mép, không thì tải trước các ảnh đó.
> - Album đã "vòng" (tải đủ) thì lật thoải mái; album đảo chiều thì đổi nghĩa nút trước, sau.
> - Trong `PhotoViewState` không có cờ "đang xin": lật nhanh trong vùng gần mép có thể phát nhiều yêu cầu giống nhau, trừ khi `PhotoStore` tự gộp.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/photo-cursor" title="Demo photo cursor" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/photo-cursor" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/photoCursor.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/photoCursor.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là album 30 ảnh, client mới có ảnh #10 tới #15, đang xem #12. Dải ô phía dưới tô màu: ảnh đã có, ảnh đã tải trước, ảnh đang xem. Bấm "Sau" một lần: #13 + 4 = #17 vượt mép #15, nên có một lần xin máy chủ (mất 0,9 giây). Tắt "gộp yêu cầu đang chờ" rồi bấm "Sau" ba lần thật nhanh: bộ đếm "Lần xin máy chủ" tăng ba, vì mỗi lần lật đều thấy mép cửa sổ chưa đủ xa. Bật "album đảo chiều" để thấy nút "Sau" đi lùi.

## Facebook làm thế nào?

```js
// PhotoViewState (rút gọn)
isValidMovement(delta) {
  if (!PhotoStore.hasBeenCreated(setID)) return false;
  if (PhotoStore.hasLooped(setID)) return true;
  const target = this._position + delta;
  const r = PhotoStore.getAvailableRange(setID), last = r.offset + r.length - 1;
  return target >= r.offset - 1 && target <= last + 1;        // lố một ô mỗi phía
}

_page(delta) {
  if (!this.moveCursor(delta)) return;
  const photo = PhotoStore.getByIndexImmediate(setID, this._position);
  if (!photo) this.inform('photo_fetch');                     // báo trình xem hiện "đang tải"
  else if (!this._isPreloaded(photo)) this._preload([photo]);
  PhotoStore.getByIndex(setID, this._position, this._updateCallback);
  this._loadMoreIfNecessary(delta > 0, BUFFER_SIZE);          // BUFFER_SIZE = 4
}

loadMoreForwardIfNecessary(n) {
  if (this._preventPreload) return;
  const r = PhotoStore.getAvailableRange(setID), last = r.offset + r.length - 1;
  const want = this._position + n;
  if (want > last && !PhotoStore.hasLooped(setID)) {
    const cursor = PhotoStore.getCursorByIndexImmediate(setID, last);
    PhotoStore.fetchForward(setID, cursor, n, this._fetchCallback.bind(this));
  } else this._preloadPhotosInRange(this._position + 1, want);
}
// loadMoreBackwardIfNecessary đối xứng, dùng con trỏ ở r.offset

_fetchCallback(photos) {
  if (!this._viewer.isOpen()) return;                         // đóng trình xem rồi thì bỏ
  this._preload(photos);
}
_preload(photos) {
  PhotoUtils.preload(this._viewer, photos, (p) => { this._preloaded[fbid(p)] = true; });
}
forward()  { this._page(this._reverse ? -1 : 1); }
backward() { this._page(this._reverse ? 1 : -1); }
```

Lần mở đầu (`displayFirst`) lấy ảnh tại vị trí rồi nhìn trước 4 ảnh theo hướng xem (lùi nếu album đảo chiều).

## Bên trong: cửa sổ, con trỏ ở mép và vùng đệm

**Cửa sổ liền nhau.** Album phân trang bằng con trỏ (cursor) của máy chủ, không bằng số trang: muốn ảnh tiếp theo thì phải có con trỏ của ảnh cuối cùng đang có. Vì thế phần client giữ luôn là một đoạn liền nhau, chỉ mở rộng ở hai đầu, và mỗi lần xin thêm lấy con trỏ ở đúng mép (`getCursorByIndexImmediate(last)` hoặc `(offset)`).

**Lố một ô.** Cho lật tới `last + 1` dù ảnh đó chưa có là để người dùng không bị kẹt ở mép khi máy chủ còn ảnh. Lật vào ô trống thì trình xem hiện trạng thái đang tải (`photo_fetch`) và `getByIndex` gọi lại khi ảnh về. Không cho lố hai ô vì ô thứ hai cần con trỏ của ô thứ nhất, mà ô đó chưa về.

**Vùng đệm 4 ảnh.** Sau mỗi lần lật, nhìn tới `position ± 4`. Nếu điểm đó còn trong cửa sổ, việc cần làm chỉ là tải trước ảnh (để trình duyệt có sẵn file); nếu vượt mép, xin máy chủ 4 ảnh tiếp. Khoảng cách 4 ảnh là thời gian để yêu cầu kịp về trước khi người dùng lật tới mép. Khi ảnh về, `_fetchCallback` tải trước ngay cả lô.

**Album đã vòng.** Khi `PhotoStore` có đủ album, `hasLooped` cho phép lật vô hạn theo vòng và không xin thêm nữa. Vị trí trong `PhotoViewState` cứ cộng dần (có thể vượt số ảnh); tôi đoán `PhotoStore` tự lấy modulo khi tra ảnh theo vị trí, vì code không làm việc đó.

## Viết lại

::: spoiler `src/lib/photoCursor.ts`: con trỏ trả về danh sách việc, kèm một album giả lập

```ts /**
 * Viết lại ý tưởng của `PhotoViewState` (trình xem ảnh của facebook.com): con trỏ lật qua một album
 * mà client mới có một CỬA SỔ ảnh liền nhau `[offset, offset + length)`.
 * - được lật tới vị trí trong cửa sổ, hoặc lố MỘT ô ra ngoài mỗi phía (để chạm vào đó thì đi tải);
 *   album đã "vòng" (tải đủ, lật vòng tròn) thì lật thoải mái;
 * - mỗi lần lật: ảnh tại vị trí mới chưa có thì báo đang tải, có rồi mà chưa tải trước thì tải trước;
 *   rồi nhìn tiếp BUFFER_SIZE = 4 ảnh theo hướng vừa lật: vượt cửa sổ thì xin máy chủ thêm 4 ảnh từ con
 *   trỏ ở mép, còn trong cửa sổ thì tải trước các ảnh đó (bỏ qua ảnh đã tải trước);
 * - album đảo chiều (`reverse`) đổi nghĩa nút trước, sau.
 * `PhotoStore` (giữ cửa sổ, con trỏ phân trang, cờ "vòng") không có trong dump; phần đó ở đây là một
 * kho giả lập trong bộ nhớ và các tên là suy đoán từ cách `PhotoViewState` gọi nó.
 * Khác bản gốc: không có sự kiện, trả về danh sách việc phải làm (tải trước id nào, xin thêm phía nào)
 * để code gọi tự thực hiện; vị trí sau khi vòng được đưa về trong album.
 */

export const BUFFER_SIZE = 4;

export interface PhotoWindow {
  offset: number;
  length: number;
}

export interface AlbumSource {
  /** Cửa sổ đã có. */
  range(): PhotoWindow;
  /** Ảnh tại vị trí, nếu đã có. */
  at(index: number): string | undefined;
  /** Album đã tải đủ và lật vòng tròn. */
  looped(): boolean;
  /** Tổng số ảnh, chỉ dùng khi looped. */
  total(): number;
}

export type CursorAction =
  | { type: 'preload'; ids: string[] }
  | { type: 'fetch'; direction: 'forward' | 'backward'; fromIndex: number; count: number }
  | { type: 'loading'; index: number };

export class PhotoCursor {
  position: number;
  readonly reverse: boolean;
  readonly preventPreload: boolean;
  private readonly src: AlbumSource;
  private readonly preloaded = new Set<string>();

  constructor(src: AlbumSource, opts: { position?: number; reverse?: boolean; preventPreload?: boolean } = {}) {
    this.src = src;
    this.position = opts.position ?? 0;
    this.reverse = opts.reverse ?? false;
    this.preventPreload = opts.preventPreload ?? false;
  }

  isPreloaded(id: string): boolean {
    return this.preloaded.has(id);
  }

  /** Đánh dấu đã tải trước (code gọi gọi khi ảnh tải xong). */
  markPreloaded(id: string): void {
    this.preloaded.add(id);
  }

  isValidMovement(delta: number): boolean {
    if (this.src.looped()) return true;
    const r = this.src.range();
    const target = this.position + delta;
    const last = r.offset + r.length - 1;
    return target >= r.offset - 1 && target <= last + 1;
  }

  private normalize(i: number): number {
    if (!this.src.looped()) return i;
    const n = this.src.total();
    return ((i % n) + n) % n;
  }

  /** Lần mở đầu: ảnh hiện tại và 4 ảnh theo hướng xem. */
  open(): CursorAction[] {
    const acts: CursorAction[] = [];
    const id = this.src.at(this.position);
    if (id && !this.isPreloaded(id)) acts.push({ type: 'preload', ids: [id] });
    acts.push(...this.lookAhead(!this.reverse));
    return acts;
  }

  forward(): CursorAction[] | null {
    return this.page(this.reverse ? -1 : 1);
  }

  backward(): CursorAction[] | null {
    return this.page(this.reverse ? 1 : -1);
  }

  /** null nếu không được lật. */
  page(delta: number): CursorAction[] | null {
    if (!this.isValidMovement(delta)) return null;
    this.position = this.normalize(this.position + delta);
    const acts: CursorAction[] = [];
    const id = this.src.at(this.position);
    if (!id) acts.push({ type: 'loading', index: this.position });
    else if (!this.isPreloaded(id)) acts.push({ type: 'preload', ids: [id] });
    acts.push(...this.lookAhead(delta > 0));
    return acts;
  }

  private lookAhead(forward: boolean): CursorAction[] {
    if (this.preventPreload) return [];
    const r = this.src.range();
    const looped = this.src.looped();
    if (forward) {
      const last = r.offset + r.length - 1;
      const want = this.position + BUFFER_SIZE;
      if (want > last && !looped) return [{ type: 'fetch', direction: 'forward', fromIndex: last, count: BUFFER_SIZE }];
      return this.preloadRange(this.position + 1, want);
    }
    const want = this.position - BUFFER_SIZE;
    if (want < r.offset && !looped) return [{ type: 'fetch', direction: 'backward', fromIndex: r.offset, count: BUFFER_SIZE }];
    return this.preloadRange(want, this.position - 1);
  }

  private preloadRange(from: number, to: number): CursorAction[] {
    const ids: string[] = [];
    for (let i = from; i <= to; i++) {
      const id = this.src.at(this.normalize(i));
      if (id && !this.isPreloaded(id) && !ids.includes(id)) ids.push(id);
    }
    return ids.length ? [{ type: 'preload', ids }] : [];
  }
}

/** Kho giả lập: album `total` ảnh, đã có cửa sổ [offset, offset+length), tải thêm theo trang. */
export class FakeAlbum implements AlbumSource {
  readonly totalCount: number;
  win: PhotoWindow;
  constructor(totalCount: number, win: PhotoWindow) {
    this.totalCount = totalCount;
    this.win = win;
  }
  range() { return this.win; }
  at(i: number) {
    return i >= this.win.offset && i < this.win.offset + this.win.length && i >= 0 && i < this.totalCount ? `p${i}` : undefined;
  }
  looped() { return this.win.offset === 0 && this.win.length >= this.totalCount; }
  total() { return this.totalCount; }
  /** Thực hiện một lần xin thêm; trả về số ảnh mới. */
  fetch(direction: 'forward' | 'backward', count: number): number {
    if (direction === 'forward') {
      const end = Math.min(this.totalCount, this.win.offset + this.win.length + count);
      const added = end - (this.win.offset + this.win.length);
      this.win = { offset: this.win.offset, length: end - this.win.offset };
      return added;
    }
    const start = Math.max(0, this.win.offset - count);
    const added = this.win.offset - start;
    this.win = { offset: start, length: this.win.length + added };
    return added;
  }
}
```

:::

## Đi qua code

- **`AlbumSource`** là phần thay cho `PhotoStore`: cửa sổ, ảnh theo vị trí, cờ đã vòng, tổng số ảnh. Tên do tôi đặt.
- **`isValidMovement`** giống hệt bản gốc.
- **`page(delta)`** trả `null` nếu không được lật, không thì trả danh sách `CursorAction`: `loading`, `preload` hoặc `fetch`. Code gọi tự thực hiện, nên lớp này không biết gì về mạng hay DOM.
- **`lookAhead`** là `loadMore...IfNecessary`; **`preloadRange`** bỏ ảnh đã tải trước và ảnh trùng trong cùng một lượt.
- **`normalize`** đưa vị trí về trong album khi đã vòng, thay cho việc trông vào `PhotoStore`.
- **`FakeAlbum`** là kho trong bộ nhớ cho demo và test; `fetch` mở rộng cửa sổ đúng một phía.

## Tại sao không làm cách khác?

**Tải cả album lúc mở.** Đơn giản nhưng album có thể hàng nghìn ảnh, và phần lớn người dùng chỉ lật vài ảnh rồi đóng.

**Xin thêm khi chạm mép.** Tức là chỉ xin khi người dùng đã đứng ở ảnh cuối. Mỗi lần chạm mép là một lần chờ. Vùng đệm 4 ảnh biến việc chờ thành việc chạy nền.

**Tải trước theo kích thước màn hình hoặc tốc độ lật.** Có thể tinh hơn, nhưng 4 là một hằng số dễ đoán, và với tốc độ lật bằng tay người thì đủ. Phần chọn bản ảnh vừa màn hình nằm ở [#211](/blogs/facebook-photo-viewer-best-fit).

## Edge case và cạm bẫy

- **Xin trùng khi lật nhanh.** `PhotoViewState` không nhớ yêu cầu đang chờ: lật từ #13 sang #14 trong lúc yêu cầu đầu chưa về, điều kiện `want > last` vẫn đúng và `fetchForward` được gọi lần nữa với cùng con trỏ. `PhotoStore` có gộp hay không thì không đọc được từ dump. Bản viết lại để việc gộp cho code gọi; demo gộp theo từng phía.
- **Tải trước trùng.** Ảnh chỉ được đánh dấu khi đã tải xong (callback của `PhotoUtils.preload`), nên hai lần lật sát nhau có thể yêu cầu tải trước cùng một ảnh. Trình duyệt thường lấy từ bộ nhớ đệm HTTP ở lần thứ hai, nhưng vẫn là việc thừa.
- **Album vòng nhỏ.** Album 3 ảnh đã vòng: nhìn trước 4 ảnh sẽ quay lại ảnh vừa rời và cả ảnh đang xem. Bản viết lại bỏ trùng và bỏ ảnh đã tải trước nên không gây việc thừa.
- **Trình xem đã đóng.** Kết quả về muộn bị bỏ qua (`isOpen()`), nhưng yêu cầu vẫn chạy tới cùng; không có huỷ.
- **`preventPreload`** tắt cả việc xin thêm, không chỉ tải trước, vì hai việc nằm cùng một hàm. Khi bật, chỉ còn đường "lố một ô" để kéo ảnh mới về.

## Dùng trong dự án

```ts
import { FakeAlbum, PhotoCursor, type CursorAction } from './photoCursor';

const album = new FakeAlbum(2000, { offset: 950, length: 60 });   // thay bằng kho thật
const cursor = new PhotoCursor(album, { position: 980 });
const pending = { forward: false, backward: false };

async function run(actions: CursorAction[] | null) {
  if (!actions) return;                                  // không được lật
  for (const a of actions) {
    if (a.type === 'loading') showSpinner();
    if (a.type === 'preload') a.ids.forEach((id) => { const img = new Image(); img.onload = () => cursor.markPreloaded(id); img.src = urlFor(id); });
    if (a.type === 'fetch' && !pending[a.direction]) {
      pending[a.direction] = true;
      await api.loadPage(a.direction, a.fromIndex, a.count);
      pending[a.direction] = false;
    }
  }
}
run(cursor.open());
nextButton.onclick = () => run(cursor.forward());
```

Hợp với trình xem ảnh, đọc truyện theo trang, danh sách video lướt dọc, bất cứ thứ gì phân trang bằng con trỏ và người dùng đi từng bước. Với lướt cuộn liên tục, xem cách tính vị trí ở [#159](/blogs/facebook-carousel-offset-math).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { FakeAlbum, PhotoCursor } from './photoCursor';

describe('PhotoCursor', () => {
  it('chỉ được lố một ô ra ngoài cửa sổ', () => {
    const c = new PhotoCursor(new FakeAlbum(30, { offset: 10, length: 6 }), { position: 15 });
    expect(c.isValidMovement(1)).toBe(true);
    expect(c.isValidMovement(2)).toBe(false);
    expect(c.page(1)).not.toBeNull();
    expect(c.page(1)).toBeNull();
  });

  it('vượt mép thì xin thêm từ con trỏ ở mép, trong cửa sổ thì tải trước', () => {
    const c = new PhotoCursor(new FakeAlbum(30, { offset: 10, length: 6 }), { position: 12 });
    expect(c.page(1)).toEqual([
      { type: 'preload', ids: ['p13'] },
      { type: 'fetch', direction: 'forward', fromIndex: 15, count: 4 },
    ]);
    expect(c.page(-1)).toEqual([
      { type: 'preload', ids: ['p12'] },
      { type: 'fetch', direction: 'backward', fromIndex: 10, count: 4 },
    ]);
  });

  it('lật vào ô chưa có thì báo đang tải', () => {
    const c = new PhotoCursor(new FakeAlbum(30, { offset: 10, length: 6 }), { position: 15 });
    expect(c.page(1)?.[0]).toEqual({ type: 'loading', index: 16 });
  });

  it('không có cờ đang xin: lật liên tiếp lặp lại yêu cầu', () => {
    const c = new PhotoCursor(new FakeAlbum(30, { offset: 10, length: 6 }), { position: 12 });
    const fetches = [c.page(1), c.page(1)].flatMap((a) => a ?? []).filter((a) => a.type === 'fetch');
    expect(fetches).toHaveLength(2);
  });

  it('album đảo chiều đổi nghĩa nút sau', () => {
    const c = new PhotoCursor(new FakeAlbum(30, { offset: 10, length: 6 }), { position: 12, reverse: true });
    c.forward();
    expect(c.position).toBe(11);
  });

  it('album đã vòng thì lật thoải mái và không xin thêm', () => {
    const c = new PhotoCursor(new FakeAlbum(3, { offset: 0, length: 3 }), { position: 0 });
    const acts = c.page(-1)!;
    expect(c.position).toBe(2);
    expect(acts.some((a) => a.type === 'fetch')).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Phân trang bằng con trỏ của GraphQL (Relay connection).** Cùng mô hình `after`/`before` cursor; `usePaginationFragment` của Relay có `loadNext`, `hasNext`, `isLoadingNext`, tức là có sẵn cờ đang xin mà `PhotoViewState` thiếu.
- **TanStack Query `useInfiniteQuery`.** `fetchNextPage`, `fetchPreviousPage`, `isFetchingNextPage`; hai chiều như ở đây.
- **`<link rel="preload">` và `new Image()`.** Hai cách tải trước ảnh; bản gốc dùng hàm riêng của trình xem, bản viết lại dùng `Image`.
- **PhotoSwipe, Swiper.** Thư viện trình xem ảnh thường có tuỳ chọn "preload N ảnh hai bên" (PhotoSwipe mặc định 1 trước, 2 sau), nhưng giả định đã có đủ danh sách ảnh; phân trang từ máy chủ là việc của bạn.
- Trong series: [#211 khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit), [#159 toán của carousel](/blogs/facebook-carousel-offset-math), [#3 preload khi hover](/blogs/facebook-preload-on-hover).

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
- **#217 Con trỏ lật ảnh trên cửa sổ album** (bài này)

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




