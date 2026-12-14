---
title: 'Học từ Facebook #309: "Đã xem trọn" cho bài viết cao hơn màn hình: chỉ cần góc trên trái và góc dưới phải lần lượt vào khung, và danh sách threshold phải có mức dưới trần ratio'
description: 'useFullViewImpression của Facebook tính một phần tử là đã được xem trọn khi góc trên trái và góc dưới phải của nó, mỗi góc ít nhất một lần, đã nằm trong khung nhìn trong cùng một lượt hiện, không cần cùng lúc. Bài này đọc cách nó cộng dồn hai góc, vì sao nó xin danh sách threshold dày, và chỗ một bài viết cao gấp 2,5 màn hình không bao giờ được tính nếu threshold là [0, 0,5, 1]. Bản viết lại có threshold theo chiều cao, xoá trạng thái khi khuất, và không ném lỗi khi rootBounds là null.'
date: '2026-12-24T21:10'
series: facebook
seriesOrder: 309
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-full-view-two-corners.png
tags: ['facebook', 'intersection-observer', 'impression', 'react', 'analytics']
---

Một bài viết trên bảng tin có thể đã "hiện" (vài pixel lướt qua khi cuộn), đã "được xem" (đứng trong khung đủ lâu), hay đã "được xem trọn" (người dùng thấy hết từ đầu tới cuối). Hai loại đầu có nhiều cách đo; bài [#2](/blogs/facebook-use-viewport-duration) đã nói về đo thời gian xem. Loại thứ ba khó hơn ở chỗ: một bài viết dài, hay một ảnh dọc, cao hơn màn hình thì không bao giờ nằm trọn trong khung cùng lúc.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hook `useFullViewImpression` giải bài này bằng một định nghĩa khác: phần tử được xem trọn khi góc trên trái và góc dưới phải của nó lần lượt đã vào khung, mỗi góc ít nhất một lần, trong cùng một lượt hiện. Hook chưa tới 60 dòng, và phần thú vị nằm ở chỗ nó phụ thuộc vào việc callback của IntersectionObserver chạy lúc nào.

> [!TIP]
> **Tóm tắt**
> - Giữ ba cờ trong một ref: `topLeft`, `bottomRight`, `hasBeenFullyViewed`. Mỗi lần callback chạy mà phần tử đang hiện, cờ góc nào thoả thì bật lên và giữ nguyên. Đủ hai cờ thì gọi `onFullViewStart` đúng một lần.
> - `intersectionRatio === 1` bật cả hai cờ ngay (phần tử thấp, nằm trọn trong khung).
> - Khuất đi (`onHidden`) thì xoá cả ba cờ: lượt hiện sau tính lại từ đầu.
> - Callback chỉ chạy khi ratio đi qua một threshold. Phần tử cao gấp 2,5 khung có ratio tối đa 0,4; với threshold `[0, 0.5, 1]`, callback chỉ chạy lúc vào và lúc ra, nên góc dưới phải không bao giờ được thấy. Hook gốc xin danh sách threshold dày (`"EXPENSIVE"`) để tránh việc này.
> - Bản viết lại: hàm thuần cho bước cộng dồn, threshold tính theo chiều cao phần tử, dung sai 1px, và chịu được `rootBounds` null.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/full-view-two-corners" title="Demo Đã xem trọn bằng hai góc" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/full-view-two-corners" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fullView.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fullView.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo mở sẵn "Thẻ cao gấp 2.5 khung" với "Threshold [0, 0.5, 1]". Kéo thanh trượt hết cỡ: dòng log báo trên trái ✓ nhưng dưới phải ·, ô "Callback IO đã nhận" dừng ở 3, và ô "Đã xem trọn (gốc / mới)" vẫn là "chưa / chưa", vì cả hai bản đều chỉ biết những gì callback cho biết. Đổi sang "Threshold 21 mức" hay "Threshold theo chiều cao" rồi kéo lại: thẻ được tính là xem trọn ở một vị trí cuộn cụ thể, và "Threshold theo chiều cao" làm việc đó với ít callback hơn. "Thẻ thấp (150px)" thì được tính ngay khi nằm trọn trong khung, với bất kỳ danh sách threshold nào có mức 1.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// useFullViewImpression (rút gọn, tên đặt lại)
function useFullViewImpression({ onFullViewStart }) {
  const state = useRef({ topLeft: false, bottomRight: false, done: false });

  const onIntersection = useCallback(({ entry, isElementVisible }) => {
    const s = state.current;
    if (!isElementVisible && s.done) {
      state.current = { topLeft: false, bottomRight: false, done: false };
    } else if (isElementVisible && !s.done) {
      if (entry.intersectionRatio === 1) {
        s.topLeft = s.bottomRight = true;
      } else {
        s.bottomRight ||= entry.boundingClientRect.bottom <= entry.rootBounds.bottom
                       && entry.boundingClientRect.right <= entry.rootBounds.right;
        s.topLeft ||= entry.boundingClientRect.top >= entry.rootBounds.top
                   && entry.boundingClientRect.left >= entry.rootBounds.left;
      }
      if (s.topLeft && s.bottomRight) {
        s.done = true;
        return onFullViewStart({ currentTime: Date.now() });
      }
    }
  }, [onFullViewStart]);

  const onHidden = useCallback(() => {
    state.current = { topLeft: false, bottomRight: false, done: false };
  }, []);

  return useVisibilityObserver({ onIntersection, onHidden, options: { thresholdOverride: 'EXPENSIVE' } });
}
```

`useVisibilityObserver` là lớp bọc IntersectionObserver dùng chung của Facebook (cùng họ với cách dùng chung một observer ở bài [#1](/blogs/facebook-shared-intersection-observer)). Nó trả một ref để gắn vào phần tử, và gọi `onIntersection` với entry gốc cùng cờ `isElementVisible`. `thresholdOverride: 'EXPENSIVE'` là tên một danh sách threshold có sẵn; tôi đoán đó là danh sách dày (nhiều mức giữa 0 và 1), và cái tên báo trước rằng nó làm callback chạy nhiều.

## Bên trong: cộng dồn hai góc

**Định nghĩa.** "Góc trên trái đã vào khung" nghĩa là mép trên của phần tử nằm dưới mép trên khung, và mép trái nằm bên phải mép trái khung, ở cùng một lần đo. Tương tự cho góc dưới phải. Hai cờ được OR dồn qua các lần callback (`||=`), nên một khi đã thấy, góc đó coi như đã thấy trong lượt này.

Với bài viết cao 1000px trong khung 400px, cuộn từ trên xuống: lúc mép trên vào khung, cờ trên trái bật. Cuộn tiếp, phần giữa đi qua, cả hai mép đều ở ngoài. Tới khi mép dưới vào khung, cờ dưới phải bật, và bài viết được tính là đã xem trọn. Người dùng đã thấy mọi phần của nó, chỉ là không cùng lúc.

**Trần của ratio.** `intersectionRatio` là diện tích phần giao chia diện tích phần tử. Phần tử cao `h` trong khung cao `H < h` có ratio tối đa `H / h`. Với bài viết 1000px và khung 400px là 0,4. Khi cuộn qua phần giữa, ratio đứng yên ở 0,4. Lúc mép dưới bắt đầu vào khung, ratio bắt đầu giảm từ 0,4.

**Callback chạy lúc nào.** IntersectionObserver không báo mỗi khi cuộn. Nó chỉ gọi callback khi trạng thái giao đổi, hoặc khi ratio đi qua một giá trị trong danh sách `threshold`. Với `threshold: [0, 0.5, 1]` và ratio tối đa 0,4:

- Lúc mép trên vào khung: ratio đi qua 0, callback chạy, cờ trên trái bật.
- Suốt quãng giữa và lúc mép dưới vào khung: ratio đi lên tới 0,4 rồi xuống, không qua 0,5 lần nào, không có callback.
- Lúc mép dưới ra khỏi khung: ratio về 0, callback chạy với `isElementVisible` false.

Cờ dưới phải không bao giờ có dịp được kiểm. Bài viết không bao giờ được tính là xem trọn, dù người dùng đã đọc hết. Danh sách threshold dày làm callback chạy mỗi lần ratio đi qua 0,35, 0,3… trên đường giảm, và một trong những lần đó, mép dưới đã nằm trong khung.

**Hai chỗ nhỏ khác.** Nhánh đầu chỉ xoá trạng thái khi phần tử khuất **và** đã bắn; nếu khuất khi mới thấy một góc thì cờ góc đó giữ nguyên, nhưng `onHidden` ngay sau đó xoá hết, nên kết quả vẫn đúng. Và `entry.rootBounds` có thể là `null` (khi phần tử nằm trong iframe khác origin với khung gốc, chuẩn quy định trả null để không lộ kích thước trang ngoài); khi đó `entry.rootBounds.bottom` ném lỗi.

## Viết lại

::: spoiler `src/lib/fullView.ts`: cộng dồn hai góc, threshold theo chiều cao, mô phỏng cổng callback
```ts /**
 * "Đã xem trọn" cho phần tử có thể cao hơn khung nhìn: bản viết lại ý tưởng của
 * useFullViewImpression (Facebook). Viết lại từ đầu.
 * Ý chính: không đòi phần tử nằm trọn trong khung cùng lúc. Chỉ cần góc trên trái và góc dưới phải
 * lần lượt đã vào khung (mỗi góc ít nhất một lần) trong cùng một lượt hiện.
 */

export interface Rect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export interface Sample {
  visible: boolean;
  ratio: number;
  rect: Rect;
  /** Khung gốc. IntersectionObserver trả null với iframe khác origin. */
  root: Rect | null;
}

export interface Corners {
  topLeft: boolean;
  bottomRight: boolean;
  fired: boolean;
}

export const EMPTY: Corners = { topLeft: false, bottomRight: false, fired: false };

export interface StepResult {
  corners: Corners;
  /** true đúng ở lần cập nhật làm phần tử thành "đã xem trọn". */
  fire: boolean;
}

/**
 * Mô phỏng bản gốc: ẩn đi chỉ xoá trạng thái nếu đã bắn, so sánh mép chính xác tới từng pixel,
 * và đọc `root` không kiểm null.
 */
export function legacyStep(c: Corners, s: Sample): StepResult {
  if (!s.visible && c.fired) return { corners: EMPTY, fire: false };
  if (!s.visible || c.fired) return { corners: c, fire: false };
  const next = { ...c };
  if (s.ratio === 1) {
    next.topLeft = next.bottomRight = true;
  } else {
    const root = s.root as Rect; // bản gốc không kiểm, root null thì ném lỗi
    next.bottomRight ||= s.rect.bottom <= root.bottom && s.rect.right <= root.right;
    next.topLeft ||= s.rect.top >= root.top && s.rect.left >= root.left;
  }
  if (next.topLeft && next.bottomRight) return { corners: { ...next, fired: true }, fire: true };
  return { corners: next, fire: false };
}

export interface StepOptions {
  /** Dung sai pixel, cho bố cục có toạ độ lẻ (0.5px) làm mép "gần chạm" mà không chạm. Mặc định 1. */
  epsilon?: number;
}

/**
 * Bản mới: ẩn đi là xoá hết (lượt hiện mới bắt đầu lại), có dung sai, và khi không biết khung gốc
 * thì chỉ tin `ratio === 1` thay vì ném lỗi.
 */
export function nextCorners(c: Corners, s: Sample, options: StepOptions = {}): StepResult {
  const eps = options.epsilon ?? 1;
  if (!s.visible) return { corners: EMPTY, fire: false };
  if (c.fired) return { corners: c, fire: false };
  const next = { ...c };
  if (s.ratio >= 0.999) {
    next.topLeft = next.bottomRight = true;
  } else if (s.root) {
    const r = s.root;
    next.bottomRight ||= s.rect.bottom <= r.bottom + eps && s.rect.right <= r.right + eps;
    next.topLeft ||= s.rect.top >= r.top - eps && s.rect.left >= r.left - eps;
  }
  if (next.topLeft && next.bottomRight) return { corners: { ...next, fired: true }, fire: true };
  return { corners: next, fire: false };
}

/** Danh sách threshold đều nhau: 0, 1/n, …, 1. */
export function denseThresholds(n = 20): number[] {
  return Array.from({ length: n + 1 }, (_, i) => i / n);
}

/**
 * Threshold cho phần tử cao hơn khung: ratio của nó không bao giờ vượt `khung / phần tử`, nên mọi
 * threshold lớn hơn mức đó vô dụng. Chia đều đoạn [0, mức trần] thành `steps` phần, cộng thêm 1.
 */
export function thresholdsFor(elementHeight: number, viewportHeight: number, steps = 10): number[] {
  const cap = Math.min(1, viewportHeight / elementHeight);
  const list = Array.from({ length: steps + 1 }, (_, i) => Math.round((i * cap * 1e4) / steps) / 1e4);
  if (cap < 1) list.push(1);
  return list;
}

/**
 * Bắt chước cách IntersectionObserver quyết định có gọi callback hay không: chỉ khi trạng thái giao
 * đổi, hoặc ratio đi qua một threshold. Trả về hàm nhận ratio mới, trả true nếu callback sẽ chạy.
 */
export function crossingGate(thresholds: readonly number[]): (ratio: number, visible: boolean) => boolean {
  const sorted = [...thresholds].sort((a, b) => a - b);
  let lastIndex = -2;
  let lastVisible: boolean | null = null;
  return (ratio, visible) => {
    let index = -1;
    for (let i = 0; i < sorted.length; i++) if (ratio >= sorted[i]) index = i;
    const changed = visible !== lastVisible || index !== lastIndex;
    lastIndex = index;
    lastVisible = visible;
    return changed;
  };
}

export interface Layout {
  /** Vị trí và kích thước phần tử trong tài liệu. */
  top: number;
  left: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Độ lệch lẻ của bố cục, ví dụ 0.5. */
  fraction?: number;
}

/** Dựng Sample cho phần tử ở vị trí cuộn `scrollY` (chỉ cuộn dọc). */
export function sampleAt(layout: Layout, scrollY: number): Sample {
  const f = layout.fraction ?? 0;
  const rect = {
    top: layout.top - scrollY + f,
    bottom: layout.top + layout.height - scrollY + f,
    left: layout.left,
    right: layout.left + layout.width,
  };
  const root = { top: 0, left: 0, bottom: layout.viewportHeight, right: layout.viewportWidth };
  const h = Math.max(0, Math.min(rect.bottom, root.bottom) - Math.max(rect.top, root.top));
  const w = Math.max(0, Math.min(rect.right, root.right) - Math.max(rect.left, root.left));
  const ratio = (h * w) / (layout.height * layout.width);
  return { visible: h > 0 && w > 0, ratio, rect, root };
}

/** Theo dõi một phần tử thật. Trả về hàm huỷ. */
export function observeFullView(
  el: Element,
  onFullView: (at: number) => void,
  options: { root?: Element | null; thresholds?: number[]; epsilon?: number } = {},
): () => void {
  let corners = EMPTY;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const r = e.rootBounds;
        const { corners: next, fire } = nextCorners(
          corners,
          { visible: e.isIntersecting, ratio: e.intersectionRatio, rect: e.boundingClientRect, root: r },
          { epsilon: options.epsilon },
        );
        corners = next;
        if (fire) onFullView(Date.now());
      }
    },
    { root: options.root ?? null, threshold: options.thresholds ?? denseThresholds(20) },
  );
  io.observe(el);
  return () => io.disconnect();
}
```
:::

## Đi qua code

**`nextCorners(corners, sample, { epsilon })`** là bước cộng dồn, viết thành hàm thuần nhận trạng thái cũ và một lần đo, trả trạng thái mới cùng cờ `fire`. Khác bản gốc ở ba chỗ: khuất là xoá hết (không cần biết đã bắn chưa), so mép có dung sai `epsilon` (mặc định 1px, cho bố cục có toạ độ lẻ), và khi `root` là null thì chỉ tin `ratio >= 0.999` thay vì ném. Ngưỡng 0,999 thay cho `=== 1` vì ratio là phép chia số thực; trình duyệt có thể trả 0,9999 cho phần tử nằm trọn mà kích thước lẻ.

**`legacyStep`** giữ nguyên điều kiện của bản gốc để demo so.

**`thresholdsFor(height, viewportHeight, steps)`** tính trần `min(1, viewportHeight / height)` rồi chia đều đoạn từ 0 tới trần thành `steps` phần, thêm mức 1 nếu trần nhỏ hơn 1. Với bài viết 1000px và khung 400px, `steps = 4` cho `[0, 0.1, 0.2, 0.3, 0.4, 1]`: mọi mức đều có ích, không mức nào nằm ngoài tầm. So với 21 mức đều nhau, cách này ít callback hơn mà vẫn bắt được mép dưới.

**`crossingGate(thresholds)`** mô phỏng quy tắc "chỉ gọi khi đi qua threshold hoặc đổi trạng thái giao", để test và demo chạy được mà không cần trình duyệt cuộn thật. **`sampleAt(layout, scrollY)`** dựng một lần đo giả cho phần tử ở vị trí cuộn cho trước.

**`observeFullView(el, onFullView, options)`** là bản dùng thật: một IntersectionObserver, mặc định 21 mức threshold, nối thẳng entry vào `nextCorners`, trả hàm huỷ.

## Tại sao không làm cách khác?

**Đòi `intersectionRatio === 1`.** Đúng với phần tử thấp hơn khung, sai hoàn toàn với phần tử cao hơn: không bao giờ đạt 1. Bài viết dài nhất, thường là bài được đọc kỹ nhất, lại không bao giờ được tính.

**Đo phần trăm đã cuộn qua.** Ghi lại phần lớn nhất của phần tử từng nằm trong khung (theo chiều dọc), bằng 100% thì là xem trọn. Cách này cũng đúng, nhưng phải giữ một đoạn [min, max] và ghép các đoạn khi người dùng cuộn lên xuống; hai cờ góc đơn giản hơn và đủ dùng nếu chỉ cần biết "đã thấy đầu và cuối".

**Nghe `scroll` rồi tự đo.** Không phụ thuộc threshold, nhưng chạy `getBoundingClientRect()` trên mỗi sự kiện cuộn cho mỗi bài viết là thứ IntersectionObserver được tạo ra để tránh. Threshold đúng chỗ cho kết quả tương đương với chi phí nhỏ hơn nhiều.

**Hai observer với `rootMargin`.** Một observer cho dải mỏng ở mép trên khung, một cho mép dưới, mỗi cái báo khi phần tử chạm dải. Chính xác và không phụ thuộc chiều cao, nhưng gấp đôi số observer và khó dùng chung với lớp bọc sẵn có.

## Edge case và cạm bẫy

- **Phần tử rộng hơn khung.** Băng chuyền ngang tràn sang phải không bao giờ có mép phải trong khung, nên không bao giờ "xem trọn". Nếu chỉ quan tâm chiều dọc, bỏ điều kiện trái phải.
- **Chiều cao đổi sau khi gắn.** Ảnh tải xong làm bài viết cao lên, trần ratio đổi, và danh sách threshold tính lúc đầu có thể không còn đúng. Tính lại khi kích thước đổi (ResizeObserver), hoặc dùng danh sách dày.
- **Cuộn rất nhanh.** Callback IntersectionObserver chạy bất đồng bộ, sau khi vẽ. Cuộn vụt qua một bài viết có thể chỉ cho một callback lúc vào và một lúc ra; không có cách nào biết người dùng đã "thấy" phần giữa. Đó là giới hạn chấp nhận được với số liệu kiểu này.
- **Tab ẩn.** Chuyển tab không làm phần tử "khuất" theo IntersectionObserver. Nếu cần, gộp với `document.visibilityState` như `useVisibilityObserver` của Facebook làm qua `onHidden`.
- **Bắn lại mỗi lượt hiện.** Thiết kế cố ý: cuộn qua bài viết hai lần là hai lần xem trọn. Muốn đếm một lần cho mỗi bài, khử trùng ở phía gửi log theo id bài.

## Dùng trong dự án

```tsx
import { useEffect, useRef } from 'react';
import { observeFullView, thresholdsFor } from './lib/fullView';

export function FeedItem({ id, children, log }: { id: string; children: React.ReactNode; log: (e: object) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const thresholds = thresholdsFor(el.offsetHeight, window.innerHeight, 10);
    return observeFullView(el, (at) => log({ type: 'full_view', id, at }), { thresholds });
  }, [id, log]);
  return <article ref={ref}>{children}</article>;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { EMPTY, crossingGate, denseThresholds, legacyStep, nextCorners, sampleAt, thresholdsFor } from './fullView';

function scrollThrough(height: number, thresholds: number[], step = nextCorners) {
  const layout = { top: 600, left: 0, width: 300, height, viewportWidth: 300, viewportHeight: 400 };
  const gate = crossingGate(thresholds);
  let c = EMPTY;
  let calls = 0;
  let firedAt: number | null = null;
  for (let y = 0; y <= 600 + height + 50; y += 5) {
    const s = sampleAt(layout, y);
    if (!gate(s.ratio, s.visible)) continue;
    calls++;
    const r = step(c, s);
    c = r.corners;
    if (r.fire && firedAt === null) firedAt = y;
  }
  return { calls, firedAt };
}

describe('fullView', () => {
  it('phần tử thấp được tính khi nằm trọn trong khung', () => {
    expect(scrollThrough(300, [0, 0.5, 1]).firedAt).toBe(500);
  });

  it('phần tử cao gấp 2,5 khung không bao giờ được tính với threshold thưa', () => {
    expect(scrollThrough(1000, [0, 0.5, 1])).toEqual({ calls: 3, firedAt: null });
    expect(scrollThrough(1000, [0, 0.5, 1], legacyStep).firedAt).toBeNull();
  });

  it('threshold dày hoặc theo chiều cao thì được tính', () => {
    expect(scrollThrough(1000, denseThresholds(20)).firedAt).toBe(1205);
    expect(thresholdsFor(1000, 400, 4)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 1]);
    const fit = scrollThrough(1000, thresholdsFor(1000, 400, 4));
    expect(fit.firedAt).toBe(1205);
    expect(fit.calls).toBeLessThan(scrollThrough(1000, denseThresholds(20)).calls);
  });

  it('khuất là xoá hết, kể cả khi mới thấy một góc', () => {
    const root = { top: 0, left: 0, bottom: 400, right: 300 };
    let r = nextCorners(EMPTY, { visible: true, ratio: 0.3, rect: { top: 100, left: 0, bottom: 1100, right: 300 }, root });
    expect(r.corners.topLeft).toBe(true);
    r = nextCorners(r.corners, { visible: false, ratio: 0, rect: { top: 500, left: 0, bottom: 1500, right: 300 }, root });
    expect(r.corners).toEqual(EMPTY);
  });

  it('root null: bản gốc ném, bản mới chỉ tin ratio', () => {
    const s = { visible: true, ratio: 0.5, rect: { top: 0, left: 0, bottom: 800, right: 300 }, root: null };
    expect(() => legacyStep(EMPTY, s)).toThrow(TypeError);
    expect(nextCorners(EMPTY, s).fire).toBe(false);
    expect(nextCorners(EMPTY, { ...s, ratio: 0.9995 }).fire).toBe(true);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Intersection Observer** (W3C): callback chạy khi `isIntersecting` đổi hoặc khi chỉ số threshold lớn nhất mà ratio vượt qua thay đổi; `rootBounds` là null nếu phần tử và khung gốc không cùng origin.
- **IntersectionObserver v2** thêm `trackVisibility` để biết phần tử có bị che bởi thứ khác không; hữu ích cho đo hiển thị quảng cáo, chậm hơn và cần `delay` tối thiểu 100ms.
- **MRC viewability** (tiêu chuẩn đo quảng cáo) định nghĩa "đã xem" là 50% diện tích trong 1 giây liên tục; quảng cáo rất lớn được nới thành 30% diện tích khung nhìn. Đó là bài toán gần với trần ratio ở đây.
- **`react-intersection-observer`** cho `useInView({ threshold })`; muốn "xem trọn" cho phần tử cao thì vẫn phải tự cộng dồn như bài này.
- Trong series: [useViewportDuration, đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration), [dùng chung IntersectionObserver cho cả trang](/blogs/facebook-shared-intersection-observer), [IntersectionObserver dự phòng](/blogs/facebook-intersection-observer-fallback).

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
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- **#309 Ghi nhận khi phần tử hiện trọn vẹn** (bài này)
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




