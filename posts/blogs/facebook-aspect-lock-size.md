---
title: 'Học từ Facebook #301: Khoá tỉ lệ rộng/cao và điểm ảnh thật: đặt một chiều thì chiều kia tự tính, Math.floor làm 99,999 thành 99, cao bằng 0 làm chiều rộng sụp về 0'
description: 'KeyframesDimensions trong trình phát hoạt hình Keyframes của Facebook giữ kích thước gốc, tỉ lệ và số điểm ảnh thật của canvas. Bài này đọc cách nó tính chiều còn lại, đổi ra điểm ảnh thật theo devicePixelRatio, và bốn chỗ hụt: Math.floor, tỉ lệ 0, đặt cả hai chiều là méo không báo, và dpr đọc một lần. Bản viết lại làm tròn đúng, không sụp khi thiếu tỉ lệ, báo méo, và theo dõi dpr đổi.'
date: '2026-12-24T19:50'
series: facebook
seriesOrder: 301
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-aspect-lock-size.png
tags: ['facebook', 'canvas', 'device-pixel-ratio', 'animation', 'geometry']
---

Một hoạt hình được thiết kế ở 300×200. Chỗ này cần nó rộng 100, chỗ kia cần cao 48, và trên màn hình Retina canvas phải có gấp đôi số điểm ảnh thật để không bị nhoè. Ba con số (kích thước gốc, kích thước hiển thị, kích thước bộ đệm canvas) phải đi cùng nhau, và một lỗi làm tròn nhỏ là đủ để canvas lệch một hàng điểm ảnh so với khung chứa nó.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `KeyframesDimensions` là lớp nhỏ trong trình phát hoạt hình Keyframes (định dạng hoạt hình vector mà Facebook dùng cho biểu cảm và sticker động) lo đúng việc đó. Nó dài chưa tới 60 dòng, và chứa đủ các chỗ hụt mà ai tự viết "khoá tỉ lệ" cũng dễ gặp.

> [!TIP]
> **Tóm tắt**
> - Mỗi chiều giữ ba số: gốc, logic (CSS), thật (bộ đệm). `setWidth(w)` ghi đè chiều rộng, rồi tính chiều cao theo tỉ lệ nếu chiều cao chưa bị ghi đè; `setHeight` ngược lại.
> - Điểm ảnh thật = `Math.floor(logic × dpr)`. 300×200 đặt rộng 100 ở dpr 1,5 cho cao logic 66,666…, nhân 1,5 được 99,999…, sàn thành 99 thay vì 100.
> - Cao gốc bằng 0 thì tỉ lệ là 0, và đặt chiều cao làm chiều rộng thành 0. Đặt cả hai chiều thì cả hai đều bị ghi đè, hình méo mà không ai báo.
> - `devicePixelRatio` đọc một lần lúc nạp module; kéo cửa sổ sang màn hình khác hay phóng to trang thì canvas vẫn vẽ theo dpr cũ.
> - Bản viết lại: làm tròn có chặn dưới 1, thiếu tỉ lệ thì giữ chiều gốc, cờ `distorted`, một hệ số vẽ chung khi không méo, và `watchDevicePixelRatio` đăng ký lại media query mỗi lần dpr đổi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/aspect-lock-size" title="Demo Khoá tỉ lệ rộng/cao và điểm ảnh thật" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/aspect-lock-size" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/aspectLock.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/aspectLock.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo mở với preset "Hoạt hình 300×200", đã đặt rộng 100, dpr 1,5. Dòng "Bản gốc" ghi "logic 100×66.667, thật 150×99", dòng "Bản mới" ghi "thật 150×100", và ô "Lệch điểm ảnh thật" là "0, 1". Chọn "Story 1080×1920" (đặt rộng 150) ở dpr 3: bản gốc 450×799, bản mới 450×800. Với preset 300×200, bỏ chọn "Khoá tỉ lệ", đặt rộng 100 rồi cao 100: cả hai bản đều ra 100×100, nhưng bản gốc chỉ ghi "cả hai bị ghi đè (méo, không báo)", còn bản mới gắn cờ "đã méo (distorted = true)" và ô "Hệ số vẽ (mới)" thành "0.3333 × 0.5000". Bật lại khoá, đặt cao: bản mới bỏ ghi đè chiều rộng và quay về đúng tỉ lệ, bản gốc vẫn giữ chiều rộng cũ. Cuối cùng chọn "Thanh 300×0 (lỗi dữ liệu)", bấm "Về kích thước gốc", đặt cao 50: bản gốc ra chiều rộng 0, bản mới giữ 300.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// KeyframesDimensions (rút gọn, tên đặt lại)
const DPR = WebPixelRatio.get();          // đọc một lần lúc nạp module

class Dimension {
  constructor(intrinsic) { this.overridden = false; this.intrinsic = intrinsic; this.set(intrinsic); }
  set(v) { this.logical = v; this.physical = Math.floor(this.logical * DPR); }
  scale(v, factor) { invariant(!this.overridden, '…'); this.set(v * factor); }
  override(v) { this.overridden = true; this.set(v); }
  reset() { this.overridden = false; this.set(this.intrinsic); }
  getPhysicalChangeRatio() { return this.physical / this.intrinsic; }
}

class Dimensions {
  constructor(w, h) {
    this.ratio = h ? w / h : 0;
    this.width = new Dimension(w);
    this.height = new Dimension(h);
  }
  setWidth(w)  { this.width.override(w);  if (!this.height.overridden) this.height.scale(w, this.ratio ? 1 / this.ratio : 0); }
  setHeight(h) { this.height.override(h); if (!this.width.overridden)  this.width.scale(h, this.ratio); }
  reset() { this.height.reset(); this.width.reset(); }
}
```

Trình phát dùng `physical` làm `canvas.width`/`canvas.height`, `logical` làm kích thước CSS, và `getPhysicalChangeRatio()` của từng chiều làm hệ số `ctx.scale` để vẽ các hình đã thiết kế ở toạ độ gốc (đây là suy luận từ tên hàm; phần trình phát dùng nó không có trong bundle tôi đọc).

## Bên trong: ba số mỗi chiều và bốn chỗ hụt

**Ba số.** Gốc là kích thước lúc thiết kế, logic là kích thước CSS mà bố cục cần, thật là số điểm ảnh của bộ đệm canvas. Vẽ ở toạ độ gốc, nhân với `thật / gốc`, ra đúng kích thước bộ đệm. Tách ba số như vậy là đúng; chỗ hụt nằm ở cách tính.

**1. `Math.floor`.** Số dấu phẩy động hiếm khi nhân ra số nguyên tròn: 200 × (100/300) là 66,666…66 (hơi thiếu), nhân 1,5 là 99,999…99. Sàn biến nó thành 99. Canvas có bộ đệm 99 hàng nhưng CSS cao 66,67 px, tức 100 điểm ảnh thật, trình duyệt kéo giãn 99 hàng ra 100 và hình hơi nhoè. Tệ hơn, `getPhysicalChangeRatio()` của hai chiều khác nhau: rộng 150/300 = 0,5, cao 99/200 = 0,495. Hình tròn vẽ bằng hai hệ số đó thành hình bầu dục, lệch 1%. Với Story 1080×1920 ở dpr 3, chiều cao 266,666…63 × 3 = 799,99… thành 799.

**2. Tỉ lệ 0.** `ratio = h ? w / h : 0` tránh chia cho 0, nhưng 0 lại là một tỉ lệ hợp lệ về mặt số học. `setHeight(50)` trên kích thước gốc 300×0 tính chiều rộng = 50 × 0 = 0. Một hoạt hình có dữ liệu kích thước hỏng (cao 0 do lỗi xuất file) biến mất hoàn toàn khi được đặt chiều cao, thay vì hiện ở kích thước gốc.

**3. Méo không báo.** Đặt rộng rồi đặt cao: chiều rộng bị ghi đè trước, nên `setHeight` không tính lại chiều rộng; cả hai đều bị ghi đè. Không có cờ nào cho biết hình đã méo; cách duy nhất để biết là tự so `width.logical / height.logical` với `ratio`. Và vì không có hàm "bỏ ghi đè một chiều", muốn quay lại khoá tỉ lệ thì phải `reset()` cả hai rồi đặt lại.

**4. dpr đọc một lần.** `WebPixelRatio.get()` chạy lúc module được nạp. Người dùng phóng to trang (Ctrl + +, dpr đổi theo), hay kéo cửa sổ từ màn hình laptop (dpr 2) sang màn hình ngoài (dpr 1): canvas vẫn có bộ đệm theo dpr cũ, hoặc nhoè, hoặc tốn gấp bốn bộ nhớ không cần.

**Bất biến ở `scale`.** `scale` có invariant: không được scale một chiều đã bị ghi đè. `setWidth`/`setHeight` luôn kiểm tra `overridden` trước nên invariant không bao giờ nổ từ hai hàm đó; nó chỉ bảo vệ khỏi chỗ khác gọi `scale` trực tiếp.

## Viết lại

::: spoiler `src/lib/aspectLock.ts`: kích thước có khoá tỉ lệ và điểm ảnh thật
```ts /**
 * Kích thước có khoá tỉ lệ cho canvas, video hay ảnh động: đặt một chiều thì chiều kia tự tính
 * theo tỉ lệ gốc, rồi đổi ra số điểm ảnh thật theo devicePixelRatio.
 *
 * Viết lại từ KeyframesDimensions của Facebook (trình phát hoạt hình Keyframes). Bản gốc:
 * - đọc devicePixelRatio một lần lúc nạp module;
 * - tỉ lệ = rộng / cao, cao bằng 0 thì tỉ lệ là 0 và đặt một chiều làm chiều kia thành 0;
 * - đặt cả hai chiều thì cả hai "bị ghi đè", hình bị kéo méo mà không báo;
 * - số điểm ảnh thật = Math.floor(logic × dpr), nên 66,666… × 1,5 = 99,999… thành 99.
 * `LegacyDimensions` giữ đúng các hành vi đó để so.
 */

export interface Size {
  width: number;
  height: number;
}

export interface SizeOverrides {
  width?: number;
  height?: number;
}

export interface ResolvedSize {
  /** Kích thước CSS (điểm ảnh logic). */
  width: number;
  height: number;
  /** Kích thước bộ đệm canvas (điểm ảnh thật). */
  physicalWidth: number;
  physicalHeight: number;
  /** Hệ số nhân từ toạ độ gốc ra điểm ảnh thật, dùng cho ctx.setTransform. */
  scaleX: number;
  scaleY: number;
  /** Đặt cả hai chiều khác tỉ lệ gốc: hình bị kéo méo. */
  distorted: boolean;
}

function checkLength(v: number, what: string) {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(`${what} phải là số dương, nhận ${v}`);
}

/** Đặt chiều rộng. `lock` (mặc định): bỏ ghi đè chiều cao để chiều cao đi theo tỉ lệ. */
export function withWidth(o: SizeOverrides, width: number, lock = true): SizeOverrides {
  checkLength(width, 'Chiều rộng');
  return lock ? { width } : { ...o, width };
}

export function withHeight(o: SizeOverrides, height: number, lock = true): SizeOverrides {
  checkLength(height, 'Chiều cao');
  return lock ? { height } : { ...o, height };
}

/** Làm tròn ra số nguyên gần nhất, chịu sai số dấu phẩy động, và không bao giờ về 0 khi giá trị dương. */
export function toDevicePixels(logical: number, dpr: number): number {
  const raw = logical * dpr;
  return raw > 0 ? Math.max(1, Math.round(raw)) : 0;
}

/**
 * Tính kích thước cuối. Chỉ đặt một chiều thì chiều kia theo tỉ lệ gốc; kích thước gốc có chiều
 * bằng 0 thì không có tỉ lệ, chiều kia giữ giá trị gốc thay vì sụp về 0.
 */
export function resolveSize(intrinsic: Size, overrides: SizeOverrides, dpr: number): ResolvedSize {
  if (!Number.isFinite(dpr) || dpr <= 0) throw new RangeError(`devicePixelRatio không hợp lệ: ${dpr}`);
  const hasRatio = intrinsic.width > 0 && intrinsic.height > 0;
  const ratio = hasRatio ? intrinsic.width / intrinsic.height : NaN;
  let width = overrides.width ?? intrinsic.width;
  let height = overrides.height ?? intrinsic.height;
  if (overrides.width !== undefined && overrides.height === undefined && hasRatio) height = width / ratio;
  if (overrides.height !== undefined && overrides.width === undefined && hasRatio) width = height * ratio;
  const physicalWidth = toDevicePixels(width, dpr);
  const physicalHeight = toDevicePixels(height, dpr);
  const distorted = hasRatio && Math.abs(width / height - ratio) > 1e-6 * ratio;
  // Không méo thì dùng một hệ số chung: hai chiều làm tròn riêng sẽ lệch nhau một chút.
  const sx = intrinsic.width > 0 ? physicalWidth / intrinsic.width : 0;
  const sy = intrinsic.height > 0 ? physicalHeight / intrinsic.height : 0;
  const uniform = Math.min(sx || sy, sy || sx);
  return {
    width,
    height,
    physicalWidth,
    physicalHeight,
    scaleX: distorted ? sx : uniform,
    scaleY: distorted ? sy : uniform,
    distorted,
  };
}

/**
 * Theo dõi devicePixelRatio đổi (phóng to trang, kéo cửa sổ sang màn hình khác).
 * Mỗi lần đổi phải đăng ký lại media query với giá trị mới. Trả hàm gỡ.
 */
export function watchDevicePixelRatio(onChange: (dpr: number) => void, win: Window = window): () => void {
  let mql: MediaQueryList | null = null;
  const listener = () => {
    arm();
    onChange(win.devicePixelRatio);
  };
  function arm() {
    mql?.removeEventListener('change', listener);
    mql = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    mql.addEventListener('change', listener);
  }
  arm();
  return () => mql?.removeEventListener('change', listener);
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

class LegacyDimension {
  intrinsic: number;
  logical = 0;
  physical = 0;
  overridden = false;
  private readonly dpr: number;

  constructor(intrinsic: number, dpr: number) {
    this.intrinsic = intrinsic;
    this.dpr = dpr;
    this.set(intrinsic);
  }

  private set(v: number) {
    this.logical = v;
    this.physical = Math.floor(this.logical * this.dpr);
  }

  scale(v: number, factor: number) {
    if (this.overridden) throw new Error('invariant: không scale chiều đã bị ghi đè');
    this.set(v * factor);
  }

  override(v: number) {
    this.overridden = true;
    this.set(v);
  }

  reset() {
    this.overridden = false;
    this.set(this.intrinsic);
  }

  physicalChangeRatio() {
    return this.physical / this.intrinsic;
  }
}

export class LegacyDimensions {
  ratio: number;
  width: LegacyDimension;
  height: LegacyDimension;

  /** `dpr` là giá trị đọc lúc nạp module ở bản gốc; ở đây truyền vào để demo. */
  constructor(width: number, height: number, dpr: number) {
    this.ratio = height ? width / height : 0;
    this.width = new LegacyDimension(width, dpr);
    this.height = new LegacyDimension(height, dpr);
  }

  setWidth(w: number) {
    this.width.override(w);
    if (!this.height.overridden) this.height.scale(w, this.ratio ? 1 / this.ratio : 0);
  }

  setHeight(h: number) {
    this.height.override(h);
    if (!this.width.overridden) this.width.scale(h, this.ratio);
  }

  reset() {
    this.height.reset();
    this.width.reset();
  }
}
```
:::

## Đi qua code

**Ghi đè là dữ liệu, không phải trạng thái.** `SizeOverrides` chỉ là `{ width?, height? }`. `withWidth(o, w, lock)` trả object mới: `lock` bật thì chỉ còn `{ width }` (chiều cao đi theo tỉ lệ), tắt thì giữ chiều cao cũ. Không có thứ tự gọi nào làm "kẹt" trạng thái: muốn quay lại khoá tỉ lệ thì đặt lại một chiều với `lock` bật.

**`resolveSize(intrinsic, overrides, dpr)`** là hàm thuần. Chỉ một chiều được đặt và có tỉ lệ (cả hai chiều gốc đều dương) thì tính chiều kia; không có tỉ lệ thì chiều kia giữ giá trị gốc. Kích thước gốc 300×0 đặt cao 50 ra 300×50 thay vì 0×50.

**`toDevicePixels`** dùng `Math.round` thay cho `Math.floor`, nên 99,999… thành 100. Kèm `Math.max(1, …)` cho giá trị dương: một đường kẻ rộng 0,2 px ở dpr 1 vẫn có 1 điểm ảnh thay vì biến mất. Làm tròn gần nhất có thể vượt kích thước CSS nửa điểm ảnh, nhưng trình duyệt cũng làm tròn khung CSS ra điểm ảnh thật theo cách tương tự, nên khớp hơn sàn.

**Một hệ số chung khi không méo.** Hai chiều làm tròn riêng nên `physicalWidth / width` và `physicalHeight / height` có thể lệch nhau chút ít. Khi hình không méo, cả `scaleX` lẫn `scaleY` là `min(sx, sy)`: vẽ bằng một hệ số đồng đều, hình tròn vẫn tròn, phần dư (nếu có) là nửa điểm ảnh trống ở mép. Khi `distorted` thì hai hệ số riêng, vì đó là điều người gọi đã yêu cầu.

**`distorted`** so `width / height` với tỉ lệ gốc, dung sai tương đối 1e-6 để không báo nhầm vì sai số dấu phẩy động.

**`watchDevicePixelRatio`.** Không có sự kiện "dpr đổi". Cách thường dùng là `matchMedia('(resolution: 2dppx)')`: query khớp đúng dpr hiện tại, và `change` bắn khi dpr không còn bằng nó. Sau đó phải tạo query mới với dpr mới, vì query cũ chỉ báo khi rời 2dppx, không báo khi đi từ 1,5 sang 1,25. Hàm trả hàm gỡ.

**`LegacyDimensions`** giữ bản gốc, nhận `dpr` qua constructor để demo so được ở nhiều dpr.

## Tại sao không làm cách khác?

**CSS `aspect-ratio`.** Với ảnh và video, `aspect-ratio: 3 / 2` cộng `width: 100px` cho trình duyệt tự tính chiều cao, đúng và không cần JavaScript. Canvas thì khác: CSS chỉ định kích thước hiển thị, còn bộ đệm (`canvas.width`) vẫn phải đặt bằng số nguyên điểm ảnh thật. Bạn vẫn cần tính, chỉ có thể đọc kích thước CSS đã được trình duyệt tính sẵn.

**`ResizeObserver` với `devicePixelContentBoxSize`.** Đây là cách chính xác nhất hiện nay: trình duyệt báo thẳng số điểm ảnh thật của hộp nội dung, đã làm tròn đúng như lúc vẽ, nên không có lệch nửa điểm ảnh. Theo tôi biết, Chromium và Firefox hỗ trợ, Safari chưa (cần kiểm tra lại ở thời điểm bạn đọc). Bản viết lại hợp với chỗ cần tính trước khi gắn vào DOM, hoặc làm phương án dự phòng.

**Chỉ lưu tỉ lệ, không lưu kích thước gốc.** Đủ để tính chiều còn lại, nhưng không đủ để vẽ: hình được thiết kế ở toạ độ gốc, cần `thật / gốc` làm hệ số.

**Ném lỗi khi đặt cả hai chiều.** Có lúc người gọi thật sự muốn kéo giãn (một banner ngang cố định). Báo bằng cờ cho người gọi quyết định hợp hơn chặn.

## Edge case và cạm bẫy

- **Bộ đệm quá lớn.** Đặt rộng theo kích thước gốc 1080×1920 ở dpr 3 cho bộ đệm 3240×5760, hơn 18 triệu điểm ảnh, khoảng 75 MB RAM cho một canvas 2D (4 byte mỗi điểm). Trình duyệt có giới hạn diện tích canvas (theo tôi biết, Safari trên iOS khoảng 16,7 triệu điểm ảnh) và canvas vượt giới hạn sẽ trắng. Demo không vẽ khi vượt 4 triệu điểm ảnh; dự án thật nên giới hạn dpr (ví dụ `Math.min(dpr, 2)`) với hình lớn.
- **dpr lẻ.** Điện thoại Android hay có dpr 2,625 hay 2,75. Mọi phép làm tròn đều lộ ra ở đây; thử demo với 2,625.
- **Đặt kích thước canvas xoá nội dung.** Gán `canvas.width` (kể cả cùng giá trị) xoá bộ đệm và trạng thái context (transform, fillStyle). Chỉ gán khi số thật sự đổi, và đặt lại `setTransform` sau đó.
- **Kích thước gốc âm hoặc NaN.** Dữ liệu từ file xuất có thể hỏng; `resolveSize` coi chiều không dương là "không có tỉ lệ". `withWidth`/`withHeight` ném RangeError với giá trị không dương.
- **Phóng to trang và dpr.** Phóng to trên máy tính đổi `devicePixelRatio`, nhưng pinch-zoom trên điện thoại thì không (theo tôi biết). Canvas có thể nhoè khi người dùng pinch-zoom mà không có sự kiện nào báo.

## Dùng trong dự án

```ts
import { resolveSize, watchDevicePixelRatio, withWidth, type SizeOverrides } from './lib/aspectLock';

export function mountAnimation(canvas: HTMLCanvasElement, intrinsic: { width: number; height: number }, draw: (ctx: CanvasRenderingContext2D) => void) {
  let overrides: SizeOverrides = withWidth({}, canvas.parentElement!.clientWidth);
  const ctx = canvas.getContext('2d')!;
  const render = () => {
    const r = resolveSize(intrinsic, overrides, Math.min(window.devicePixelRatio, 2));
    if (canvas.width !== r.physicalWidth) canvas.width = r.physicalWidth;
    if (canvas.height !== r.physicalHeight) canvas.height = r.physicalHeight;
    canvas.style.width = `${r.width}px`;
    canvas.style.height = `${r.height}px`;
    ctx.setTransform(r.scaleX, 0, 0, r.scaleY, 0, 0);
    draw(ctx);
  };
  render();
  const stop = watchDevicePixelRatio(render);
  const ro = new ResizeObserver(() => { overrides = withWidth({}, canvas.parentElement!.clientWidth); render(); });
  ro.observe(canvas.parentElement!);
  return () => { stop(); ro.disconnect(); };
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { LegacyDimensions, resolveSize, toDevicePixels, withHeight, withWidth } from './aspectLock';

describe('resolveSize', () => {
  it('làm tròn đúng chỗ bản gốc sàn mất một điểm ảnh', () => {
    const r = resolveSize({ width: 300, height: 200 }, { width: 100 }, 1.5);
    expect(r).toMatchObject({ physicalWidth: 150, physicalHeight: 100, scaleX: 0.5, scaleY: 0.5, distorted: false });
    const l = new LegacyDimensions(300, 200, 1.5);
    l.setWidth(100);
    expect([l.width.physical, l.height.physical]).toEqual([150, 99]);
    expect(l.height.physicalChangeRatio()).toBeCloseTo(0.495);
  });

  it('không sụp khi thiếu tỉ lệ', () => {
    expect(resolveSize({ width: 300, height: 0 }, withHeight({}, 50), 1.5)).toMatchObject({ width: 300, height: 50 });
    const l = new LegacyDimensions(300, 0, 1.5);
    l.setHeight(50);
    expect(l.width.logical).toBe(0);
  });

  it('báo méo khi đặt cả hai chiều không khoá', () => {
    const r = resolveSize({ width: 300, height: 200 }, withHeight(withWidth({}, 100), 100, false), 1);
    expect(r.distorted).toBe(true);
    expect(r.scaleX).toBeCloseTo(1 / 3);
    expect(r.scaleY).toBe(0.5);
  });

  it('khoá tỉ lệ: đặt chiều sau bỏ ghi đè chiều trước', () => {
    expect(withHeight(withWidth({}, 100), 48)).toEqual({ height: 48 });
    expect(resolveSize({ width: 300, height: 200 }, { height: 48 }, 1).width).toBe(72);
  });

  it('toDevicePixels không về 0 và từ chối giá trị không dương', () => {
    expect(toDevicePixels(0.2, 1)).toBe(1);
    expect(toDevicePixels(266.66666666666663, 3)).toBe(800);
    expect(() => withWidth({}, 0)).toThrow(RangeError);
  });
});
```
:::

## So với thư viện và chuẩn web

- **CSS `aspect-ratio`** giải quyết phần bố cục cho ảnh, video, khung nhúng; với canvas chỉ giải quyết kích thước hiển thị.
- **`ResizeObserverEntry.devicePixelContentBoxSize`** cho số điểm ảnh thật chính xác nhất khi trình duyệt hỗ trợ.
- **Lottie** (`lottie-web`) và **Rive** có tuỳ chọn `preserveAspectRatio`/`fit` kiểu SVG (`xMidYMid meet`, `cover`, `contain`) thay vì khoá theo một chiều; Rive tự theo dõi dpr (theo tôi biết, cần kiểm tra theo phiên bản).
- **SVG `viewBox` + `preserveAspectRatio`** là cách khai báo cho đồ hoạ vector: trình duyệt tự scale và làm tròn.
- Trong series: [khung xem ảnh vừa màn hình và chọn bản ảnh vừa đủ nét theo devicePixelRatio](/blogs/facebook-photo-viewer-best-fit), [bốn cái pool nhỏ, object, khung hình, canvas và kích thước ảnh](/blogs/facebook-object-canvas-pools), [một vòng rAF chung và solver cubic-bezier tự viết](/blogs/facebook-keyframes-loop-cubic-bezier).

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
- **#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật** (bài này)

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




