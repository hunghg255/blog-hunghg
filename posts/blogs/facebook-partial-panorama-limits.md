---
title: 'Học từ Facebook #219: Ảnh 360 chụp không trọn vòng, tính giới hạn góc nhìn từ vùng cắt GPano'
description: 'Nhiều ảnh "360" thật ra chỉ phủ 180 hay 240 độ. Facebook đọc vùng cắt trong thẻ GPano của JPEG, đổi ra giới hạn trái, phải, trên, dưới theo độ, rồi kẹp hướng nhìn để người xem không quay vào vùng trống. Bài này đọc SphericalPhotoPartialLimits và SphericalPhotoUtils, chỉ ra chỗ giới hạn 0 độ bị bỏ qua và chỗ quên khung nhìn, rồi viết lại phần kẹp.'
date: '2026-12-15T12:10'
series: facebook
seriesOrder: 219
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-partial-panorama-limits.png
tags: ['facebook', '360-photo', 'panorama', 'geometry', 'javascript']
---

Ảnh panorama chụp bằng điện thoại hiếm khi phủ trọn mặt cầu. Một cú quét ngang thường được 180 tới 270 độ theo chiều ngang và chừng 60 độ theo chiều dọc. Khi đưa vào trình xem 360, phần còn lại của mặt cầu là màu đen. Nếu không chặn, người xem kéo một chút là thấy mép ảnh và một khoảng trống lớn.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), phần tính giới hạn nằm ở `SphericalPhotoPartialLimits` (hàm tính và hai hàm kẹp hướng nhìn) và `SphericalPhotoUtils.calculatePartialLimits` (bản có ngưỡng). Bản có ngưỡng được dùng bởi các trình xem ảnh 360 của Messenger và Stories (`StoriesViewerSphericalPhoto`, `ChatPhotoViewFooterHScroll`, `MessengerPhotoViewHScroll`, `MessengerSharedPhotosReact`). Trình xem nhận giới hạn qua prop `partialLimits`; bản thân trình xem (`SphericalPhotoViewer`) không có trong dump.

> [!TIP]
> **Tóm tắt**
> - Thẻ GPano trong XMP mô tả ảnh là một vùng cắt `(left, top, width, height)` của một tấm trải phẳng (equirectangular) kích thước `fullWidth × fullHeight`.
> - Đổi pixel ra độ: ngang 360° ứng với `fullWidth`, dọc 180° ứng với `fullHeight`. Giới hạn trái `= 180·(1 − 2·left/W)`, phải `= độ phủ − trái`, trên `= 90·(1 − 2·top/H)`, dưới `= 180·(top + height − H/2)/H`.
> - Vùng cắt chạm mép trên (hay dưới) của tấm trải phẳng thì không có giới hạn phía đó. Bản có ngưỡng còn bỏ giới hạn ngang khi phủ từ 350° trở lên, và bỏ giới hạn trên, dưới từ 87,5° trở lên.
> - Hàm kẹp có trừ nửa khung nhìn (`fov/2`) kiểm tra giới hạn bằng phép thử "truthy", nên một giới hạn đúng 0° (mép ảnh nằm ngay đường xích đạo) bị coi là không có.
> - Bản viết lại: 0° là giới hạn thật, khung nhìn ngang tính riêng theo tỉ lệ màn hình, và khoảng cho phép hẹp hơn khung nhìn thì đặt giữa.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/pano-limits" title="Demo pano limits" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/pano-limits" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/panoLimits.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/panoLimits.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo vẽ tấm trải phẳng 3600×1800 thu nhỏ, vùng xanh là phần ảnh thật. Mặc định ảnh phủ 180° ngang, từ vĩ độ 45° xuống −45°, và hướng nhìn đặt ở yaw −80°, pitch 30° với khung nhìn 60°: cả hai cách kẹp đều kéo về −60°, 15°, để mép khung nhìn chạm đúng mép ảnh. Kéo cropTop lên 900 (mép trên nằm ngay xích đạo): bảng ghi giới hạn trên 0°, bản có ngưỡng ghi "—", và khung cam (bản gốc) để bạn nhìn lên tận 40° vào vùng trống, còn khung xanh lá (bản viết lại) dừng ở −30°. Thu cropWidth về 400 (phủ 40°, hẹp hơn khung nhìn 60°): bản gốc đẩy khung về −10°, bản viết lại đặt giữa ở 0°.

## Facebook làm thế nào?

```js
// SphericalPhotoPartialLimits.getPartialLimits (rút gọn)
// meta là các trường GPano dạng chuỗi, đổi bằng Number(x) || 0
if (w !== 0 && w !== W && w + x <= W) {
  const coverage = (360 * w) / W;
  left = 180 * (1 - (2 * x) / W);
  right = coverage - left;
}
if (h !== 0 && h !== H && h + y <= H) {
  if (y !== 0) top = 90 * (1 - (2 * y) / H);
  if (y + h !== H) bottom = (180 * (y + h - H / 2)) / H;
}
return makePartialLimits({ partialTopDegrees: top, partialBottomDegrees: bottom,
                           partialLeftDegrees: left, partialRightDegrees: right });

// SphericalPhotoUtils.calculatePartialLimits (rút gọn): không kiểm tra w + x <= W, thêm ngưỡng
if (w !== 0 && w !== W) {
  const coverage = (360 * w) / W;
  if (coverage < 350) { left = 180 * (1 - (2 * x) / W); right = coverage - left; }
}
/* top, bottom như trên */
return makePartialLimits({
  partialTopDegrees:    top && top < 87.5 ? top : null,
  partialBottomDegrees: bottom && bottom < 87.5 ? bottom : null,
  partialLeftDegrees:   left || null,
  partialRightDegrees:  right || null,
});

// normalizeViewWithPartialLimits (rút gọn): kẹp có tính khung nhìn
if (left)   view.yaw   = Math.max(view.yaw,   -(left - view.fov / 2));
if (right)  view.yaw   = Math.min(view.yaw,     right - view.fov / 2);
if (top)    view.pitch = Math.min(view.pitch,   top - view.fov / 2);
if (bottom) view.pitch = Math.max(view.pitch, -(bottom - view.fov / 2));

// normalizePhotoRendererViewWithPartialLimits (rút gọn): kẹp tâm, không tính khung nhìn
if (left || left === 0)   view.yaw = Math.max(view.yaw, -left);
if (right || right === 0) view.yaw = Math.min(view.yaw, right);
/* pitch kẹp vào [-bottom, top], kèm một luật cho trường hợp top < -bottom */
```

## Bên trong: từ pixel ra độ

**Tấm trải phẳng.** Ảnh 360 lưu theo phép chiếu equirectangular: trục ngang là kinh độ (yaw) từ −180° tới 180°, trục dọc là vĩ độ (pitch) từ 90° xuống −90°. Mỗi pixel ngang là `360/W` độ, mỗi pixel dọc là `180/H` độ. GPano cho biết ảnh thật nằm ở đâu trong tấm đó; phần quanh nó không có dữ liệu.

**Giới hạn là khoảng cách tới tâm.** Tâm ảnh (yaw 0) là giữa tấm trải phẳng. `left = 180·(1 − 2x/W)` chính là `−(−180 + 360·x/W)`: mép trái của vùng cắt, đổi ra độ, đổi dấu để thành một số dương "được quay sang trái bao nhiêu". `right = coverage − left` là mép phải. Theo chiều dọc, `top = 90 − 180·y/H` là vĩ độ của mép trên, và `bottom` là vĩ độ của mép dưới đổi dấu. Bài kiểm thử phía dưới so cả bốn số với cách tính "mép theo độ" trực tiếp.

**Chạm mép thì không giới hạn.** `y === 0` nghĩa là ảnh chạm cực trên, nên được nhìn thẳng lên; `y + h === H` là chạm cực dưới. `w === W` là phủ trọn vòng ngang. Đây là những trường hợp "không có giới hạn", trả về `null`.

**Ngưỡng 350° và 87,5°.** Bản dùng trong các trình xem bỏ giới hạn ngang khi ảnh phủ từ 350° trở lên, và bỏ giới hạn trên, dưới khi chúng từ 87,5° trở lên. Tôi đoán lý do là ảnh ghép gần đủ vòng thường có một khe hẹp ở chỗ nối; chặn người xem ở một khe 10° gây khó chịu hơn là để họ thấy khe đó. Tương tự, vùng gần cực của ảnh trải phẳng bị kéo giãn nhiều, giới hạn ở 88° gần như không khác gì không giới hạn.

**Hai hàm kẹp, hai nghĩa.** `normalizeViewWithPartialLimits` trừ nửa khung nhìn, để **mép** khung nhìn không vượt mép ảnh. `normalizePhotoRendererViewWithPartialLimits` chỉ kẹp **tâm** khung nhìn vào trong ảnh, nên nửa khung nhìn vẫn có thể ra ngoài. Trong dump, hai hàm này chỉ được định nghĩa, không có chỗ nào gọi; tôi đoán trình xem 360 (không có trong dump) dùng chúng, cùng với prop `enableRubberBanding` (kéo quá mép thì bật lại).

## Viết lại

::: spoiler `src/lib/panoLimits.ts`: giới hạn từ vùng cắt GPano, hai cách kẹp của bản gốc và một cách kẹp mới

```ts /**
 * Viết lại ý tưởng của `SphericalPhotoPartialLimits` và `SphericalPhotoUtils.calculatePartialLimits`
 * (ảnh 360 của facebook.com): ảnh toàn cảnh KHÔNG trọn vòng (chụp 200°, hay thiếu trời và đất) chỉ phủ
 * một phần mặt cầu; trình xem phải chặn góc nhìn để không quay ra vùng đen.
 * - từ các trường GPano (`FullPanoWidthPixels`, `CroppedAreaLeftPixels`...) tính bốn giới hạn theo độ:
 *   trái, phải (theo yaw, 0° là giữa ảnh đầy đủ), trên, dưới (theo pitch, 0° là đường chân trời);
 * - kẹp góc nhìn vào giới hạn; một bản kẹp tâm nhìn, một bản trừ thêm nửa góc nhìn (fov) để mép khung
 *   không lố ra ngoài.
 * Bản gốc có hai hàm tính, khác nhau: một hàm kiểm tra vùng cắt nằm trong ảnh đầy đủ, hàm kia bỏ giới hạn
 * khi ảnh phủ từ 350° hoặc phần trên/dưới vượt 87,5°. Bản kẹp có trừ fov coi giới hạn 0° là "không giới
 * hạn" (kiểm tra bằng truthy).
 * Khác bản gốc: giới hạn là `number | null` rõ ràng; `clampView` coi 0° là giới hạn thật, đặt tâm vào giữa
 * khi khoảng cho phép hẹp hơn khung nhìn, và nhận fov ngang, dọc riêng.
 */

export interface GPanoCrop {
  fullWidth: number;
  fullHeight: number;
  cropWidth: number;
  cropHeight: number;
  cropLeft: number;
  cropTop: number;
}

export interface PartialLimits {
  left: number | null;
  right: number | null;
  top: number | null;
  bottom: number | null;
}

export interface View {
  yaw: number;
  pitch: number;
  fov: number;
}

const NONE: PartialLimits = { left: null, right: null, top: null, bottom: null };

/** Như `SphericalPhotoPartialLimits.getPartialLimits`: có kiểm tra vùng cắt nằm trong ảnh. */
export function getPartialLimits(c: GPanoCrop): PartialLimits {
  const out = { ...NONE };
  const { fullWidth: W, fullHeight: H, cropWidth: w, cropHeight: h, cropLeft: x, cropTop: y } = c;
  if (w !== 0 && w !== W && w + x <= W) {
    const coverage = (360 * w) / W;
    out.left = 180 * (1 - (2 * x) / W);
    out.right = coverage - out.left;
  }
  if (h !== 0 && h !== H && h + y <= H) {
    if (y !== 0) out.top = 90 * (1 - (2 * y) / H);
    if (y + h !== H) out.bottom = (180 * (y + h - H / 2)) / H;
  }
  return out;
}

/** Như `SphericalPhotoUtils.calculatePartialLimits`: bỏ giới hạn khi phủ ≥ 350° hoặc trên/dưới ≥ 87,5°. */
export function getPartialLimitsWithThresholds(c: GPanoCrop): PartialLimits {
  const out = { ...NONE };
  const { fullWidth: W, fullHeight: H, cropWidth: w, cropHeight: h, cropLeft: x, cropTop: y } = c;
  let left: number | undefined, right: number | undefined, top: number | undefined, bottom: number | undefined;
  if (w !== 0 && w !== W) {
    const coverage = (360 * w) / W;
    if (coverage < 350) {
      left = 180 * (1 - (2 * x) / W);
      right = coverage - left;
    }
  }
  if (h !== 0 && h !== H) {
    if (y !== 0) top = 90 * (1 - (2 * y) / H);
    if (y + h !== H) bottom = (180 * (y + h - H / 2)) / H;
  }
  // bản gốc kiểm tra bằng truthy: giá trị 0 bị bỏ
  if (top && top < 87.5) out.top = top;
  if (bottom && bottom < 87.5) out.bottom = bottom;
  if (left) out.left = left;
  if (right) out.right = right;
  return out;
}

/** Như `normalizeViewWithPartialLimits`: trừ nửa fov, nhưng giới hạn 0° bị coi là không có. */
export function clampViewLikeOriginal(view: View, l: PartialLimits): View {
  const v = { ...view };
  if (l.left) v.yaw = Math.max(v.yaw, -(l.left - v.fov / 2));
  if (l.right) v.yaw = Math.min(v.yaw, l.right - v.fov / 2);
  if (l.top) v.pitch = Math.min(v.pitch, l.top - v.fov / 2);
  if (l.bottom) v.pitch = Math.max(v.pitch, -(l.bottom - v.fov / 2));
  return v;
}

/** Như `normalizePhotoRendererViewWithPartialLimits`: kẹp tâm nhìn, không tính fov. */
export function clampCenterLikeOriginal(view: View, l: PartialLimits): View {
  const v = { ...view };
  if (l.left != null) v.yaw = Math.max(v.yaw, -l.left);
  if (l.right != null) v.yaw = Math.min(v.yaw, l.right);
  const hasTop = l.top != null;
  const hasBottom = l.bottom != null;
  const top = l.top ?? 0;
  const bottom = -(l.bottom ?? 0);
  if (hasTop && v.pitch > top) v.pitch = top;
  if (hasBottom && v.pitch < bottom) v.pitch = bottom;
  if (hasTop && hasBottom) {
    if (top < 0 && top < bottom) v.pitch = bottom;
    else if (bottom > 0 && top < bottom) v.pitch = top;
  }
  return v;
}

function clampRange(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2; // khoảng hẹp hơn khung nhìn: đặt giữa
  return Math.min(max, Math.max(min, value));
}

/** Bản viết lại: 0° là giới hạn thật, fov ngang và dọc riêng, khoảng hẹp thì đặt giữa. */
export function clampView(view: View, l: PartialLimits, aspect = 1): View {
  const vFov = view.fov;
  const hFov = (2 * Math.atan(Math.tan((vFov * Math.PI) / 360) * aspect) * 180) / Math.PI;
  const minYaw = l.left != null ? -l.left + hFov / 2 : -Infinity;
  const maxYaw = l.right != null ? l.right - hFov / 2 : Infinity;
  const maxPitch = l.top != null ? l.top - vFov / 2 : 90;
  const minPitch = l.bottom != null ? -l.bottom + vFov / 2 : -90;
  return { yaw: clampRange(view.yaw, minYaw, maxYaw), pitch: clampRange(view.pitch, minPitch, maxPitch), fov: view.fov };
}

/** Phần mặt cầu ảnh phủ, theo độ: [yawMin, yawMax] × [pitchMin, pitchMax]. */
export function coverage(c: GPanoCrop): { yawMin: number; yawMax: number; pitchMin: number; pitchMax: number } {
  const yawMin = -180 + (360 * c.cropLeft) / c.fullWidth;
  const yawMax = yawMin + (360 * c.cropWidth) / c.fullWidth;
  const pitchMax = 90 - (180 * c.cropTop) / c.fullHeight;
  const pitchMin = pitchMax - (180 * c.cropHeight) / c.fullHeight;
  return { yawMin, yawMax, pitchMin, pitchMax };
}
```

:::

## Đi qua code

- **`getPartialLimits`** và **`getPartialLimitsWithThresholds`** giữ nguyên công thức và cả cách kiểm tra của bản gốc, kể cả phép thử "truthy" ở bản có ngưỡng.
- **`clampViewLikeOriginal`** và **`clampCenterLikeOriginal`** chép hai hàm kẹp để demo so sánh, nhưng trả về object mới thay vì sửa object truyền vào như bản gốc.
- **`clampView`** là bản viết lại: giới hạn `null` mới là "không có", khung nhìn ngang tính từ khung nhìn dọc và tỉ lệ màn hình (`2·atan(tan(vFov/2)·aspect)`), và `clampRange` đặt giữa khi khoảng cho phép âm.
- **`coverage`** trả về khoảng yaw và pitch mà ảnh phủ, dùng cho demo vẽ vùng xanh và cho test đối chiếu.

## Tại sao không làm cách khác?

**Tại sao không lưu sẵn giới hạn theo độ?** GPano là chuẩn của Google, các máy ảnh và ứng dụng ghép ảnh ghi nó vào XMP dưới dạng pixel. Đọc thẳng từ đó nghĩa là ảnh tải lên từ đâu cũng dùng được, không cần bước xử lý riêng.

**Tại sao không chặn bằng cách vẽ màu đen và để người xem tự biết?** Một vài trình xem làm vậy. Với ảnh chỉ phủ 180°, nửa còn lại là một khoảng đen lớn, người xem quay một vòng sẽ nghĩ ảnh lỗi.

**Tại sao bản viết lại tính khung nhìn ngang riêng?** Khung nhìn trong code gốc là một số `fov` dùng cho cả hai trục. Trên màn hình ngang 16:9, khung nhìn dọc 60° ứng với khoảng 91° chiều ngang; trừ `fov/2 = 30°` theo chiều ngang thì mép khung nhìn vẫn lọt ra ngoài ảnh 15°. (Tôi không biết trình xem gốc đưa giá trị nào vào `fov`; nếu là khung nhìn ngang thì chiều dọc lại bị chặn quá tay.)

## Edge case và cạm bẫy

- **Giới hạn 0° bị bỏ qua.** Mép trên của ảnh nằm đúng đường xích đạo cho `top = 0`. Bản có ngưỡng kiểm tra `top && top < 87.5` nên trả `null`; hàm kẹp kiểm tra `if (top)` nên cũng bỏ. Kết quả: người xem nhìn lên được tới 90° vào vùng trống. Ảnh chụp tầm thấp (như toàn cảnh mặt đất) gặp đúng trường hợp này. Hàm kẹp tâm thì có xử lý `left === 0`, cho thấy người viết có biết tới nó.
- **Khoảng cho phép hẹp hơn khung nhìn.** Ảnh phủ 40° mà khung nhìn 60°: bản gốc kẹp tối thiểu `10°` rồi tối đa `−10°`, nên khung luôn bị đẩy về `−10°`, lệch sang trái. Bản viết lại đặt giữa; hoặc bạn có thể thu nhỏ khung nhìn (phóng to ảnh) cho vừa.
- **Vùng cắt vắt qua mép trái phải.** `getPartialLimits` bỏ giới hạn ngang khi `w + x > W`; `calculatePartialLimits` không kiểm tra và sẽ cho giới hạn phải lớn hơn 180°. Nếu nguồn ảnh của bạn có thể cắt qua đường nối, hãy chuẩn hoá trước.
- **Dữ liệu GPano dạng chuỗi.** Các trường đọc từ XMP là chuỗi. `Number(x) || 0` biến chuỗi lỗi thành 0, mà `w === 0` lại là "không có vùng cắt", tức là không giới hạn. Đó là lựa chọn an toàn.
- **Hướng nhìn ban đầu.** Trong `StoriesViewerSphericalPhoto`, `yaw` ban đầu được đọc từ `InitialViewRollDegrees` chứ không phải `InitialViewHeadingDegrees`. Tôi đoán đây là nhầm trường; nếu tự viết, dùng heading cho yaw, và kẹp hướng nhìn ban đầu bằng chính giới hạn vừa tính.
- **Hàm kẹp gốc sửa object được truyền vào.** Nếu object đó là state của React, sửa tại chỗ sẽ không gây render lại. Bản viết lại luôn trả object mới.

## Dùng trong dự án

```ts
import { clampView, getPartialLimits } from './panoLimits';

// gpano đọc từ XMP của JPEG (xem bài #182), đổi sang số
const limits = getPartialLimits({
  fullWidth: gpano.FullPanoWidthPixels, fullHeight: gpano.FullPanoHeightPixels,
  cropWidth: gpano.CroppedAreaImageWidthPixels, cropHeight: gpano.CroppedAreaImageHeightPixels,
  cropLeft: gpano.CroppedAreaLeftPixels, cropTop: gpano.CroppedAreaTopPixels,
});

viewer.on('change', () => {
  const v = clampView({ yaw: viewer.yaw, pitch: viewer.pitch, fov: viewer.fov }, limits, canvas.width / canvas.height);
  viewer.lookAt(v.yaw, v.pitch);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { clampView, clampViewLikeOriginal, coverage, getPartialLimits, getPartialLimitsWithThresholds } from './panoLimits';

const half = { fullWidth: 3600, fullHeight: 1800, cropLeft: 900, cropWidth: 1800, cropTop: 450, cropHeight: 900 };

describe('giới hạn từ vùng cắt', () => {
  it('khớp với mép ảnh tính theo độ', () => {
    const l = getPartialLimits(half);
    const c = coverage(half);
    expect(l).toEqual({ left: 90, right: 90, top: 45, bottom: 45 });
    expect(-l.left!).toBe(c.yawMin);
    expect(l.right!).toBe(c.yawMax);
    expect(l.top!).toBe(c.pitchMax);
    expect(-l.bottom!).toBe(c.pitchMin);
  });

  it('chạm mép trên thì không giới hạn phía trên', () => {
    expect(getPartialLimits({ ...half, cropTop: 0 }).top).toBeNull();
  });

  it('phủ từ 350 độ thì bản có ngưỡng bỏ giới hạn ngang', () => {
    const l = getPartialLimitsWithThresholds({ ...half, cropLeft: 0, cropWidth: 3550 });
    expect(l.left).toBeNull();
    expect(l.right).toBeNull();
  });
});

describe('kẹp hướng nhìn', () => {
  it('mép khung nhìn chạm đúng mép ảnh', () => {
    const v = clampView({ yaw: -80, pitch: 30, fov: 60 }, getPartialLimits(half));
    expect(v.yaw).toBe(-60);
    expect(v.pitch).toBe(15);
  });

  it('giới hạn 0 độ: bản gốc bỏ qua, bản viết lại giữ', () => {
    const equator = { ...half, cropTop: 900, cropHeight: 900 };
    expect(clampViewLikeOriginal({ yaw: 0, pitch: 40, fov: 60 }, getPartialLimitsWithThresholds(equator)).pitch).toBe(40);
    expect(clampView({ yaw: 0, pitch: 40, fov: 60 }, getPartialLimits(equator)).pitch).toBe(-30);
  });

  it('khoảng hẹp hơn khung nhìn thì đặt giữa', () => {
    const narrow = getPartialLimits({ ...half, cropLeft: 1600, cropWidth: 400 });
    expect(clampViewLikeOriginal({ yaw: 15, pitch: 0, fov: 60 }, narrow).yaw).toBeCloseTo(-10);
    expect(clampView({ yaw: 15, pitch: 0, fov: 60 }, narrow).yaw).toBeCloseTo(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Photo Sphere XMP (GPano).** Chuẩn mô tả ảnh 360 của Google; các trường `CroppedArea*` và `FullPano*` là đầu vào của bài này.
- **Pannellum.** Trình xem 360 mã nguồn mở có `haov`, `vaov`, `vOffset` cho ảnh không trọn vòng, và `minYaw`/`maxYaw`/`minPitch`/`maxPitch` để chặn; nó tự tính phần khung nhìn.
- **Photo Sphere Viewer.** Đọc GPano từ XMP và hỗ trợ ảnh cắt một phần, với tuỳ chọn giới hạn góc quay.
- **Three.js `OrbitControls`.** Có `minAzimuthAngle`, `maxAzimuthAngle`, `minPolarAngle`, `maxPolarAngle`; bạn tự trừ phần khung nhìn như bản viết lại.
- Trong series: [#182 đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere), [#153 đường dẫn hướng cho video 360](/blogs/facebook-360-video-guide-path).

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
- **#219 Giới hạn góc nhìn ảnh 360 không trọn vòng** (bài này)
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




