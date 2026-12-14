---
title: 'Học từ Facebook #286: Ảnh 360 tự xoay khi cuộn bảng tin, một dấu sai làm góc nhìn đi hình chữ V, và góc nhảy khi khung vừa ra khỏi dải'
description: 'SphericalParallaxUtils của Facebook đổi vị trí cuộn thành góc yaw cho ảnh và video 360 trong bảng tin: một dải vị trí cố định, tối đa lia 45 độ, đường đi ease-in-out, và thu hẹp khi ảnh toàn cảnh không đủ một vòng. Bài này đọc phép tính đó, ba chỗ lệch (thu hẹp phía trái cộng nhầm dấu nên góc lia ngược, ngoài dải trả -left mà bỏ mất góc ban đầu, kết quả lệch khỏi khoảng thì về thẳng 0 độ), và viết lại với kẹp vị trí, kẹp theo mép ảnh không bao giờ âm.'
date: '2026-12-24T17:20'
series: facebook
seriesOrder: 286
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-360-scroll-parallax.png
tags: ['facebook', '360', 'parallax', 'scroll', 'javascript']
---

Ảnh 360 trong bảng tin Facebook có một hiệu ứng nhỏ: khi bạn cuộn trang, khung ảnh trôi lên và góc nhìn bên trong lia nhẹ sang ngang, như thể bạn đang quay đầu. Không cần chạm vào ảnh, người xem vẫn nhận ra đây không phải ảnh phẳng. Đó là một kiểu parallax: vị trí cuộn quyết định góc nhìn.

`SphericalParallaxUtils` trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) là phần tính toán của hiệu ứng đó, khoảng sáu mươi dòng. Nó nhận vị trí của khung, góc ban đầu, giới hạn của ảnh, rồi trả một góc yaw. Phần lõi gọn và hợp lý. Phần xử lý ảnh toàn cảnh không đủ 360 độ có một lỗi dấu, và hai nhánh biên cho kết quả nhảy.

> [!TIP]
> **Tóm tắt**
> - Vị trí cuộn nằm trong dải cố định [-100, 200]; góc lia tối đa 45 độ, chia hai phía theo vị trí của điểm neo (mặc định 50, nên mỗi phía 22,5 độ).
> - Vị trí đi qua hàm ease-in-out bằng cosin rồi nội suy tuyến tính: tại điểm neo góc bằng góc ban đầu, về hai đầu dải lia sang trái và phải.
> - Ảnh toàn cảnh có giới hạn trái phải thì khoảng lia bị thu lại để mép khung nhìn không ra ngoài ảnh.
> - Chỗ lệch 1: phía trái thu hẹp bằng `base + edge` trong khi `edge` âm, ra khoảng lia âm. Góc đi lên rồi đi xuống thành hình chữ V, có đoạn trả "không hợp lệ" và về 0 độ.
> - Chỗ lệch 2: vị trí ngoài dải trả `-left` và `right` thay vì `base - left` và `base + right`; với góc ban đầu 90 độ, góc nhảy từ 67,5 xuống -22,5 khi khung vừa ra khỏi dải.
> - Chỗ lệch 3: kết quả rơi ra ngoài khoảng cho phép thì trả `{ yaw: 0, success: false }`, ảnh quay thẳng về hướng 0.
> - Bản viết lại kẹp vị trí vào dải, kẹp khoảng lia vào [0, mép ảnh], chuẩn hoá góc về (-180, 180], và cho đổi dải, điểm neo, góc lia tối đa.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/scroll-parallax-360" title="Demo xoay ảnh 360 theo cuộn" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/scroll-parallax-360" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/scrollParallax.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/scrollParallax.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một khung cuộn có ảnh toàn cảnh ở giữa, với các vạch độ từ -180° tới 180°; vạch trắng là giữa khung nhìn. Cuộn xuống: ô "Vị trí" đi từ -100 lên 200 khi khung trôi từ mép dưới lên mép trên, và góc nhìn lia từ -22,5° qua 0° tới 22,5°. Bấm "Toàn cảnh hẹp 100°": vùng ngoài ảnh tô tối, và bản sửa thu khoảng lia còn 15° mỗi phía để mép khung không lộ vùng tối. Bật "Bật lỗi gốc" với cùng ảnh đó: ô "Lia trái / phải" hiện -15° ở phía trái, góc ở hai đầu dải đều là +15°, và giữa dải ô "Kết quả hợp lệ" hiện "không, về 0°". Chọn "Ảnh 360 đầy đủ" và "Góc ban đầu 90°" ở chế độ lỗi gốc rồi cuộn từ đầu: khi khung còn nằm dưới mép (vị trí dưới -100) góc là -22,5°, vừa vào dải thì nhảy lên khoảng 67°; khi khung ra khỏi mép trên, góc rơi từ khoảng 112° về 22,5°.

## Facebook làm thế nào?

Module xuất bốn hàm. Rút gọn, đặt lại tên; tên tham số của giới hạn trái phải và nửa góc nhìn là suy luận của tôi từ cách chúng được dùng:

```js
// SphericalParallaxUtils (rút gọn, tên đặt lại)
const END = 200, START = -100, SPAN = END - START, MAX = 45;

function minOffset(leftLimit, halfFov, anchor, base) {
  const off = (MAX * (anchor - START)) / SPAN;
  if (!leftLimit) return off;
  const edge = -leftLimit + halfFov;
  if (base > 180) {
    const t = -(360 - base - off);
    return t > edge ? Math.abs(-(360 - base) - edge) : off;
  }
  return base - off < edge ? base + edge : off;
}

function maxOffset(rightLimit, halfFov, anchor, base) {
  const off = (MAX * (END - anchor)) / SPAN;
  if (!rightLimit || base > 180) return off;
  const edge = rightLimit - halfFov;
  if (base < 180) return off + base > edge ? edge - base : off;
  return base - 360 + off > edge ? edge - (base - 360) : off;
}

function calculateNewYaw(pos, anchor, base, leftLimit, rightLimit, halfFov) {
  const left = minOffset(leftLimit, halfFov, anchor, base);
  const right = maxOffset(rightLimit, halfFov, anchor, base);
  if (pos < START) return { yaw: -left, success: true };
  if (pos > END) return { yaw: right, success: true };
  const e = easeInOut((pos - START) / SPAN) * SPAN + START;
  const yaw = e > anchor
    ? base + right * ((e - anchor) / (END - anchor))
    : base - left + (left * (e - START)) / (anchor - START);
  if (yaw <= base + right && yaw >= base - left) return { yaw, success: true };
  return { yaw: 0, success: false };
}

const calculateYawOffset = (pos, l, r, fov) => calculateNewYaw(pos, 50, 0, l, r, fov);
```

`easeInOut` là module `easeInOutInterpolate`: `cos((t + 1)π) / 2 + 0.5`, kèm `invariant` kiểm `t` nằm trong [0, 1].

## Bên trong: chia 45 độ cho hai phía

Với điểm neo 50 trong dải [-100, 200], phần dưới neo dài 150, phần trên neo dài 150, nên mỗi phía được 22,5 độ. Dời neo lên 110 thì phía trái được 31,5 độ, phía phải 13,5 độ. Góc theo vị trí là hai đoạn thẳng gặp nhau ở neo, sau khi vị trí đã qua hàm ease: ở hai đầu dải góc thay đổi chậm, ở giữa nhanh hơn.

**Thu hẹp theo mép ảnh.** Một ảnh toàn cảnh 100 độ trải từ -50 tới 50 độ. Khung nhìn rộng 70 độ (nửa góc 35). Muốn mép trái khung không ra ngoài ảnh thì tâm khung không được nhỏ hơn -50 + 35 = -15 độ. Bản gốc tính đúng con số đó: `edge = -leftLimit + halfFov = -15`. Nó cũng kiểm đúng điều kiện: góc nhỏ nhất `base - off = -22,5` nhỏ hơn `-15`, nên phải thu.

Khoảng lia sau khi thu phải là `base - edge = 0 - (-15) = 15`, để góc nhỏ nhất là `base - 15 = -15`. Bản gốc trả `base + edge = -15`. Khoảng lia âm, nên "góc nhỏ nhất" `base - left` thành `+15`.

Từ đó mọi thứ đi lệch:

| Vị trí | Bản gốc | Bản sửa |
| --- | --- | --- |
| -150 (ngoài dải) | 15 | -15 |
| -100 | 15 | -15 |
| -50 | 0 (không hợp lệ) | -13 |
| 50 (neo) | 0 (không hợp lệ) | 0 |
| 150 | 0 (không hợp lệ) | 13 |
| 200 | 15 | 15 |

Ở đầu dải góc là +15, giữa dải nội suy ra các giá trị không nằm trong khoảng `[base - left, base + right] = [15, 15]`, nên bị trả "không hợp lệ" và về 0. Người xem thấy ảnh đứng yên ở 0 rồi giật sang 15 ở hai đầu. Nhánh `base > 180` dùng `Math.abs` nên tình cờ ra số dương đúng; nhánh còn lại thiếu.

Phía phải có lỗi tương tự ở một trường hợp khác: góc ban đầu đã nằm ngoài mép phải (ví dụ ảnh 180 độ, góc ban đầu 90, mép phải của tâm là 55), `edge - base` ra -35. Bản sửa kẹp về 0 thay vì để âm.

**Ngoài dải.** Khi khung còn ở dưới hoặc đã lên quá dải, hàm trả `-left` hoặc `right`, thiếu `base`. Với góc ban đầu 0 thì không ai thấy. Với một video được đăng kèm góc ban đầu 90 độ (người đăng chọn hướng nhìn đẹp nhất), góc ở vị trí -100 là 67,5 nhưng ở -101 là -22,5: khi khung vừa trôi qua mép, ảnh quay ngoắt 90 độ.

**Về 0 khi không hợp lệ.** Với các đầu vào bình thường, kết quả nội suy luôn nằm trong khoảng, nên nhánh này chỉ chạy khi khoảng lia đã sai từ trước. Nhưng khi nó chạy, góc 0 không liên quan gì tới góc ban đầu hay góc trước đó, nên ảnh nhảy.

## Viết lại

::: spoiler `src/lib/scrollParallax.ts`: góc yaw theo vị trí cuộn, kẹp theo dải và mép ảnh
```ts /**
 * Xoay góc nhìn (yaw) của ảnh hoặc video 360 theo vị trí cuộn: khi khung video trôi từ dưới lên, góc nhìn lia từ
 * trái sang phải một khoảng nhỏ, tạo cảm giác chiều sâu.
 *
 * - `position` là vị trí của khung trong một dải `[start, end]` (ví dụ khoảng cách từ đỉnh khung tới giữa màn hình).
 *   Ra ngoài dải thì kẹp về hai đầu, nên góc không nhảy khi khung vừa vào hoặc vừa ra.
 * - Tại `anchor` góc bằng `baseYaw`; về phía `start` lia sang trái tới `baseYaw - left`, về phía `end` lia sang phải
 *   tới `baseYaw + right`. `left` và `right` chia `maxOffset` theo tỉ lệ vị trí của `anchor` trong dải.
 * - Với ảnh không đủ 360 độ (`extent`, ví dụ toàn cảnh 180 độ), mép khung nhìn (`halfFov`) không được vượt ra ngoài
 *   ảnh: `left` và `right` bị thu lại cho vừa, không bao giờ âm.
 * - Đường đi qua hàm ease-in-out (cosin) để đầu và cuối chậm lại.
 *
 * `legacyParallaxYaw` tái hiện bản gốc với dải cố định [-100, 200] và tối đa 45 độ, gồm cả cách nó thu hẹp theo mép
 * ảnh và việc trả `-left` (bỏ mất `baseYaw`) khi ra khỏi dải.
 *
 * Ý tưởng từ SphericalParallaxUtils của Facebook. Đây là bản viết lại.
 */

export const easeInOut = (t: number) => 0.5 - Math.cos(t * Math.PI) / 2;

export interface ParallaxOptions {
  start?: number;
  end?: number;
  anchor?: number;
  baseYaw?: number;
  maxOffset?: number;
  /** độ rộng theo chiều ngang của ảnh (độ); 360 hoặc bỏ trống là ảnh tròn đủ vòng */
  extent?: number;
  /** nửa góc nhìn ngang của khung (độ) */
  halfFov?: number;
}

export interface ParallaxResult {
  yaw: number;
  left: number;
  right: number;
  /** vị trí đã bị kẹp vào dải */
  clamped: boolean;
}

/** đưa góc về khoảng (-180, 180] */
export function normalizeYaw(deg: number): number {
  const r = (((deg + 180) % 360) + 360) % 360;
  return r === 0 ? 180 : r - 180;
}

export function parallaxRange(o: ParallaxOptions = {}): { left: number; right: number } {
  const start = o.start ?? -100;
  const end = o.end ?? 200;
  const anchor = o.anchor ?? 50;
  const max = o.maxOffset ?? 45;
  let left = (max * (anchor - start)) / (end - start);
  let right = (max * (end - anchor)) / (end - start);
  const extent = o.extent ?? 360;
  if (extent < 360) {
    const base = normalizeYaw(o.baseYaw ?? 0);
    const edge = extent / 2 - (o.halfFov ?? 0);
    left = Math.max(0, Math.min(left, base + edge));
    right = Math.max(0, Math.min(right, edge - base));
  }
  return { left, right };
}

export function parallaxYaw(position: number, o: ParallaxOptions = {}): ParallaxResult {
  const start = o.start ?? -100;
  const end = o.end ?? 200;
  const anchor = o.anchor ?? 50;
  const base = o.baseYaw ?? 0;
  const { left, right } = parallaxRange(o);
  const p = Math.min(end, Math.max(start, position));
  const eased = start + easeInOut((p - start) / (end - start)) * (end - start);
  const yaw =
    eased >= anchor
      ? base + (right * (eased - anchor)) / (end - anchor || 1)
      : base - left + (left * (eased - start)) / (anchor - start || 1);
  return { yaw: normalizeYaw(yaw), left, right, clamped: p !== position };
}

// ---- bản gốc ----

const L_START = -100;
const L_END = 200;
const L_SPAN = L_END - L_START;
const L_MAX = 45;

/** `leftLimit`/`rightLimit`: ảnh trải bao nhiêu độ về mỗi phía (0 là không giới hạn) — tên đặt lại theo suy luận */
export function legacyMinOffset(leftLimit: number, halfFov: number, anchor: number, baseYaw: number): number {
  const off = (L_MAX * (anchor - L_START)) / L_SPAN;
  if (!leftLimit) return off;
  const edge = -leftLimit + halfFov;
  if (baseYaw > 180) {
    const t = -(360 - baseYaw - off);
    return t > edge ? Math.abs(-(360 - baseYaw) - edge) : off;
  }
  return baseYaw - off < edge ? baseYaw + edge : off;
}

export function legacyMaxOffset(rightLimit: number, halfFov: number, anchor: number, baseYaw: number): number {
  const off = (L_MAX * (L_END - anchor)) / L_SPAN;
  if (!rightLimit || baseYaw > 180) return off;
  const edge = rightLimit - halfFov;
  if (baseYaw < 180) return off + baseYaw > edge ? edge - baseYaw : off;
  return baseYaw - 360 + off > edge ? edge - (baseYaw - 360) : off;
}

export function legacyParallaxYaw(
  position: number,
  anchor: number,
  baseYaw: number,
  leftLimit: number,
  rightLimit: number,
  halfFov: number,
): { yaw: number; success: boolean; left: number; right: number } {
  const left = legacyMinOffset(leftLimit, halfFov, anchor, baseYaw);
  const right = legacyMaxOffset(rightLimit, halfFov, anchor, baseYaw);
  if (position < L_START) return { yaw: -left, success: true, left, right };
  if (position > L_END) return { yaw: right, success: true, left, right };
  const e = easeInOut((position - L_START) / L_SPAN) * L_SPAN + L_START;
  if (e >= L_START && e <= L_END) {
    const yaw =
      e > anchor
        ? baseYaw + right * ((e - anchor) / (L_END - anchor))
        : baseYaw - left + (left * (e - L_START)) / (anchor - L_START);
    if (yaw <= baseYaw + right && yaw >= baseYaw - left) return { yaw, success: true, left, right };
  }
  return { yaw: 0, success: false, left, right };
}
```
:::

## Đi qua code

**Kẹp vị trí thay vì rẽ nhánh.** `parallaxYaw` kẹp `position` vào `[start, end]` trước, rồi đi chung một công thức. Ngoài dải thì góc bằng góc ở mép dải, có `base`, không nhảy. Trường `clamped` cho biết đã kẹp, để bên dùng biết khung đang ngoài vùng hiệu ứng.

**`parallaxRange` tách riêng.** Hai khoảng lia tính một lần cho cả cấu hình, không phụ thuộc vị trí. Với ảnh đủ vòng (`extent` 360 hoặc bỏ trống), không có mép, không thu. Với ảnh hẹp hơn, `left = clamp(off, 0, base + edge)` và `right = clamp(off, 0, edge - base)`, với `edge = extent / 2 - halfFov`. Không bao giờ âm.

**Góc chuẩn hoá về (-180, 180].** Bản gốc có nhánh riêng cho `base > 180` vì góc có thể là 270 hay -90. Chuẩn hoá trước thì một công thức đủ cho cả hai.

**Dải và góc tối đa là tham số.** Bản gốc cố định [-100, 200] và 45 độ. Tôi đoán dải đó tính theo pixel so với một mốc trong khung nhìn của bảng tin. Bản viết lại để bên dùng tự quyết vị trí đo thế nào; demo đổi vị trí tâm khung trong vùng cuộn thành [-100, 200].

**Không có "không hợp lệ".** Vì khoảng lia đã đúng và vị trí đã kẹp, nội suy luôn nằm trong khoảng; không cần nhánh dự phòng về 0.

**`legacyParallaxYaw`** giữ nguyên các nhánh gốc, kể cả `Math.abs`, để demo so sánh.

## Tại sao không làm cách khác?

**Sao không gắn yaw thẳng vào `scrollY`?** Một khung trong bảng tin chỉ nên phản ứng khi nó ở trong khung nhìn. Đo vị trí của chính khung (qua `getBoundingClientRect` hoặc `IntersectionObserver`) cho mỗi ảnh một dải riêng.

**Sao không dùng CSS scroll-driven animation?** `animation-timeline: view()` làm được parallax cho ảnh phẳng mà không cần JavaScript. Ảnh 360 vẽ bằng WebGL, nên góc yaw vẫn phải đi vào JavaScript để đặt camera. Có thể đọc tiến độ qua `ViewTimeline` rồi đưa vào `parallaxYaw`.

**Sao kẹp khoảng lia thay vì kẹp góc cuối?** Kẹp góc cuối làm ảnh dừng ở mép trong một đoạn cuộn rồi mới chạy tiếp, trông như kẹt. Thu khoảng lia làm cả đường đi ngắn lại nhưng vẫn mượt từ đầu tới cuối.

## Edge case và cạm bẫy

- **Góc ban đầu đã ra ngoài mép.** Nếu ảnh 180 độ được đăng với góc 90, tâm khung đã ra ngoài mép phải ngay từ đầu. Bản viết lại chỉ đặt khoảng lia phía phải về 0, không sửa góc ban đầu; muốn chắc thì kẹp `baseYaw` vào `[-edge, edge]` khi tải ảnh.
- **Khung nhìn rộng hơn ảnh.** `edge` âm (ảnh 60 độ, khung 70 độ) thì cả hai phía về 0: không có chỗ để lia.
- **Tần suất cập nhật.** Sự kiện `scroll` có thể bắn nhiều hơn số khung hình; gom vào `requestAnimationFrame` trước khi đặt camera.
- **`prefers-reduced-motion`.** Người dùng tắt chuyển động thì nên giữ yaw ở `baseYaw`.
- **Người dùng đã tự kéo ảnh.** Sau khi người xem tự xoay, hiệu ứng theo cuộn nên dừng, nếu không góc sẽ giật về đường parallax.

## Dùng trong dự án

```ts
const frame = el.getBoundingClientRect();
const center = frame.top + frame.height / 2;
const position = 200 - (center / window.innerHeight) * 300;   // mép dưới -100, mép trên 200
const { yaw } = parallaxYaw(position, { baseYaw: video.initialYaw, extent: video.horizontalFov, halfFov: camera.fov / 2 });
camera.setYaw(yaw);
```

Với ảnh 360 đầy đủ chỉ cần `baseYaw`; `extent` và `halfFov` chỉ cần cho ảnh toàn cảnh.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { legacyParallaxYaw, normalizeYaw, parallaxRange, parallaxYaw } from './scrollParallax';

describe('scrollParallax', () => {
  it('ảnh đủ vòng: lia 22,5 độ mỗi phía, neo ở góc ban đầu', () => {
    expect(parallaxRange()).toEqual({ left: 22.5, right: 22.5 });
    expect(parallaxYaw(-100).yaw).toBeCloseTo(-22.5);
    expect(parallaxYaw(50).yaw).toBeCloseTo(0);
    expect(parallaxYaw(200).yaw).toBeCloseTo(22.5);
  });

  it('ngoài dải thì kẹp, giữ góc ban đầu', () => {
    const r = parallaxYaw(-150, { baseYaw: 90 });
    expect(r.yaw).toBeCloseTo(67.5);
    expect(r.clamped).toBe(true);
    expect(legacyParallaxYaw(-150, 50, 90, 0, 0, 0).yaw).toBeCloseTo(-22.5);
  });

  it('ảnh hẹp: khoảng lia thu lại theo mép, không âm', () => {
    expect(parallaxRange({ extent: 100, halfFov: 35 })).toEqual({ left: 15, right: 15 });
    expect(parallaxRange({ extent: 60, halfFov: 35 })).toEqual({ left: 0, right: 0 });
    expect(parallaxYaw(-100, { extent: 100, halfFov: 35 }).yaw).toBeCloseTo(-15);
  });

  it('bản gốc: phía trái âm, góc đi hình chữ V và có đoạn về 0', () => {
    const top = legacyParallaxYaw(-100, 50, 0, 50, 50, 35);
    expect(top.left).toBeCloseTo(-15);
    expect(top.yaw).toBeCloseTo(15);
    const mid = legacyParallaxYaw(0, 50, 0, 50, 50, 35);
    expect(mid.success).toBe(false);
    expect(mid.yaw).toBe(0);
  });

  it('ease-in-out: đầu dải đổi chậm hơn giữa dải', () => {
    const a = parallaxYaw(-90).yaw - parallaxYaw(-100).yaw;
    const b = parallaxYaw(55).yaw - parallaxYaw(45).yaw;
    expect(b).toBeGreaterThan(a);
  });

  it('normalizeYaw đưa góc về (-180, 180]', () => {
    expect(normalizeYaw(270)).toBe(-90);
    expect(normalizeYaw(-180)).toBe(180);
    expect(normalizeYaw(540)).toBe(180);
  });
});
```
:::

## So với thư viện và chuẩn web

- **CSS scroll-driven animations** (`animation-timeline: view()`, `ScrollTimeline`, `ViewTimeline`) làm parallax cho ảnh phẳng không cần JavaScript, và cho tiến độ cuộn mà mã WebGL có thể đọc.
- **IntersectionObserver** với nhiều `threshold` cho biết khung đang ở đâu trong khung nhìn mà không đọc layout mỗi lần cuộn.
- **Three.js `OrbitControls`** có `minAzimuthAngle` và `maxAzimuthAngle` để giới hạn góc quay cho ảnh toàn cảnh, tương đương phần thu hẹp ở đây.
- **Pannellum** có `haov`, `minYaw` và `maxYaw` cho ảnh toàn cảnh không đủ vòng.
- Trong series: [đường dẫn hướng cho video 360](/blogs/facebook-360-video-guide-path), [thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar), [chuẩn hoá cuộn chuột](/blogs/facebook-normalize-wheel).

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
- **#286 Xoay ảnh 360 theo cuộn** (bài này)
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




