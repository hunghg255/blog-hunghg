---
title: 'Học từ Facebook #110: sticker động bằng sprite sheet, chống lem viền và phát hiện WebP động'
description: 'Sticker động trong Messenger web là một ảnh sprite sheet chạy bằng background-position: tải sprite trước rồi mới đổi ảnh, chỉ dừng ở frame đầu, bốn kiểu kích hoạt, sprite có đệm để frame bên cạnh không lem sang khi thu nhỏ, và một ảnh WebP động 1×1 để hỏi trình duyệt có giải mã được không.'
date: '2026-12-13T10:00'
series: facebook
seriesOrder: 110
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-sticker-sprite.png
tags: ['facebook', 'sticker', 'animation', 'css', 'image']
---

Sticker động là thứ ai dùng Messenger cũng thấy hằng ngày: con mèo vẫy tay, chú gấu nhảy múa. Trên web, Facebook không dùng GIF hay video cho chúng. Mỗi sticker là **một ảnh lớn chứa tất cả các frame** xếp thành lưới (sprite sheet), và một component React dịch `background-position` mỗi 83 ms để lộ ra frame tiếp theo.

Nghe đơn giản, nhưng component `Sticker.react` có vài quyết định rất đáng học: khi nào bắt đầu chạy, khi nào dừng, tải sprite thế nào để không nháy trắng, và một lỗi hiển thị chỉ xuất hiện khi thu nhỏ sticker mà Facebook sửa bằng cách thêm đệm quanh từng frame. Bên cạnh đó là `isAnimatedWebPSupported`, một hàm 20 dòng hỏi trình duyệt có hiển thị được WebP động không, bằng cách bắt nó giải mã thử một ảnh 1×1.

Series đã có bài về [xoay sticker bằng ma trận (#82)](/blogs/facebook-image-crop-rotation-geometry) và [vòng rAF chung của thư viện Keyframes (#27)](/blogs/facebook-keyframes-loop-cubic-bezier). Bài này đi vào loại sticker phổ biến nhất: sticker sprite trong khung chat.

> [!TIP]
> **Tóm tắt**
> - Sticker động = một sprite sheet (lưới frame) + `background-size` bằng cả lưới + `background-position` âm dời tới frame `i`. Một `setInterval` 83 ms tăng `index`, vị trí tính bằng `index % frameCount`.
> - Trước khi chạy, ảnh tĩnh (frame đầu) được hiện. Sprite tải bằng `new Image()`, chỉ khi `onload` mới đổi sang sprite và bắt đầu đếm frame: không có khoảnh khắc trống.
> - Bốn kiểu kích hoạt: `click`, `hover`, `load_and_hover`, `animate_forever`. Luật dừng: chỉ dừng khi đang **ở frame 0** và đã chạy quá `animationTime` (5 giây); với hover thì còn phải đợi chuột rời đi. Sticker không bao giờ dừng giữa động tác.
> - Khi thu nhỏ sticker, trình duyệt lấy mẫu ảnh và vài pixel của frame bên cạnh lem vào mép. Bản sửa: sprite có **đệm trong suốt** quanh mỗi frame, độ dày đệm thu nhỏ theo cùng tỉ lệ.
> - Phát hiện WebP động: gán một data URI WebP động 1×1 cho `Image`, `onload` mà `width === 1` là được. Lần đầu trả về Promise, kết quả lưu `localStorage` để những lần sau trả lời đồng bộ.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/sticker-sprite" title="Demo sticker-sprite" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/sticker-sprite" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/stickerSprite.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/stickerSprite.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### `Sticker.react` (bundle `221.js`)

Component nhận mô tả sprite qua props: `spriteURI`, `paddedSpriteURI`, `frameCount`, `framesPerRow`, `framesPerCol`, `frameRate` (mặc định 83 ms, khoảng 12 hình/giây), `animationTime` (mặc định 5.000 ms), `animationTrigger`, và `sourceURI` là ảnh tĩnh.

Bốn kiểu kích hoạt:

```js
const TRIGGER = { CLICK: 'click', HOVER: 'hover', LOAD_AND_HOVER: 'load_and_hover', ANIMATE_FOREVER: 'animate_forever' };
```

- `click`: bấm để bật hoặc tắt.
- `hover`: rê chuột vào thì chạy (và khi focus bằng bàn phím, `onFocus` cũng bắt đầu chạy).
- `load_and_hover`: chạy một lượt ngay khi gắn vào trang, sau đó như `hover`. Đây là kiểu sticker trong khung chat dùng.
- `animate_forever`: chạy mãi.

Bắt đầu chạy (đặt lại tên cho dễ đọc):

```js
startAnimation() {
  if (!this.state.hasAnimated && this.props.spriteURI) this.preloadSprite();
  else if (!this.isAnimating()) this.startTicking();
}
preloadSprite() {
  const img = new Image();
  img.onload = () => {
    if (this.mounted && !this.state.hasAnimated) { this.setState({ hasAnimated: true }); this.startTicking(); }
  };
  img.src = paddedGateOn && this.props.paddedSpriteURI ? this.props.paddedSpriteURI : this.props.spriteURI;
}
```

Trước khi `hasAnimated` thành `true`, `getStyle()` trả về ảnh tĩnh `sourceURI`. Sprite chỉ được dùng sau khi đã tải xong, nên người dùng không bao giờ thấy ô trống trong lúc chờ một ảnh sprite vài trăm KB.

Mỗi tick tăng `index`, hoặc dừng:

```js
shouldStopAnimating() {
  if (!frameCount) return true;
  if (trigger === ANIMATE_FOREVER) return false;
  const atFirstFrame = index % frameCount === 0;
  if (!(atFirstFrame && index * frameRate > animationTime)) return false;
  return trigger === CLICK ? true : !this.state.isHovered;
}
```

Đây là chi tiết tinh tế nhất: sticker **chỉ dừng ở frame 0**. Hết 5 giây mà đang giữa động tác thì chạy tiếp cho hết vòng. Khi dừng, `index` về 0, nên hình đứng yên luôn là tư thế đầu, khớp với ảnh tĩnh. Với kiểu hover, chuột còn trên sticker thì cứ chạy.

Vị trí frame:

```js
const frame = index % frameCount;
const x = (frame % framesPerRow) * (w + pad * 2) + pad;
const y = Math.floor(frame / framesPerRow) * (h + pad * 2) + pad;
// style: backgroundSize = cả lưới, backgroundPosition = -x px -y px, imageRendering: -webkit-optimize-contrast
```

### Bắt đầu khi cuộn tới

Sticker trong một cuộc trò chuyện dài có thể nằm ngoài màn hình lúc được gắn vào. Khi có `subscribedThreadID`, component đăng ký nghe sự kiện cuộn của khung chat qua `Arbiter` (một event bus kiểu pub/sub có từ thời đầu của facebook.com) và tự kiểm tra:

```js
isScrolledIntoView(scrollTop, viewHeight, containerTop) {
  const pos = getElementPosition(this.ref.current);
  const top = scrollTop + pos.y - containerTop;
  const bottom = top + pos.height;
  if (frameCount > 1 && !this.state.hasAnimated && bottom - 10 <= scrollTop + viewHeight && top + 10 >= scrollTop) this.startAnimation();
}
```

Lề 10 px, và chỉ chạy nếu **chưa từng chạy**: cuộn lên cuộn xuống không làm sticker nhảy lại mỗi lần.

### Sprite có đệm (gate `ChatPaddedAnimatedStickerGK`)

Khi gate bật và có `paddedSpriteURI`, component dùng sprite thứ hai, trong đó mỗi frame có viền trong suốt dày `SPRITE_PADDING` pixel (tính trên bản gốc 240 px):

```js
const ratio = 240 / Math.min(h, w);
pad = Math.floor(parseInt(SPRITE_PADDING, 10) / ratio);
```

Lý do nằm ở phần "Bên trong" ngay dưới.

### `MWChatSticker` và hot like

Bọc ngoài trong Messenger web, `MWChatSticker` chọn sprite 2x khi màn hình retina (`isRetina`), luôn dùng `load_and_hover`, và nếu thiếu kích thước thì dùng 24×24. Ba sticker "like" to nhỏ (bài [#111](/blogs/facebook-hot-like-hold)) thì không dùng sprite: khi trình duyệt có SVG (`createElementNS(...).createSVGRect`), component vẽ một SVG có màu theo gradient của cuộc trò chuyện.

### `isAnimatedWebPSupported` (bundle `183.js`)

```js
let result;
function isAnimatedWebPSupported() {
  if (result == null) {
    const cached = localStorage.getItem('imageFormatSupport/webP/animated');
    if (cached != null) result = cached === '1';
    else {
      result = new Promise((resolve) => {
        const img = new Image();
        img.onerror = () => resolve(false);
        img.onload = () => resolve(img.width == 1);
        img.src = 'data:image/webp;base64,UklGRlIAAABXRUJQ…'; // WebP động 1×1
      });
      result.then((ok) => { result = ok; localStorage.setItem('imageFormatSupport/webP/animated', ok ? '1' : '0'); });
    }
  }
  return result;
}
```

Hàm trả về **hoặc** `boolean` **hoặc** `Promise<boolean>`. Gọi lần đầu trong đời trình duyệt thì phải chờ; mọi lần sau (kể cả sau khi tải lại trang) trả lời ngay từ `localStorage`. Một hàm anh em, `isAnimatedWebPProbablySupported`, dùng khi không chờ được: nếu kết quả còn là Promise thì đoán theo trình duyệt (Chrome ≥ 32 hoặc Opera ≥ 19).

## Bên trong: sprite sheet và vì sao frame bên cạnh lem vào

Một sprite 4 cột × 3 hàng, mỗi frame 120 × 120:

```text
┌────┬────┬────┬────┐
│ 0  │ 1  │ 2  │ 3  │   background-size: 480px 360px
├────┼────┼────┼────┤   frame 5 → cột 1, hàng 1
│ 4  │ 5  │ 6  │ 7  │   background-position: -120px -120px
├────┼────┼────┼────┤
│ 8  │ 9  │ 10 │ 11 │
└────┴────┴────┴────┘
```

Phần tử chỉ rộng 120 × 120, nên chỉ lộ ra đúng một ô. Ưu điểm so với GIF: màu 24-bit, kênh alpha mượt (GIF chỉ có trong suốt bật/tắt, mép bị răng cưa trên nền tối), tự quyết định tốc độ, dừng ở đâu, chạy khi nào.

Vấn đề đến khi **thu nhỏ**. Sticker trong ô chat hiển thị 120 px, nhưng trong bảng chọn hay ở phần xem trước chỉ còn 64 hay 32 px. Lúc đó `background-size` cũng thu nhỏ theo, và tọa độ frame thường không còn là số nguyên. Trình duyệt lấy mẫu ảnh bằng bộ lọc (bilinear hay tốt hơn): mỗi pixel trên màn hình là trung bình của vài pixel ảnh gốc quanh vị trí tương ứng. Pixel ở mép phải của frame 5 sẽ lấy một phần màu từ mép trái của frame 6. Kết quả là một đường viền mảnh, nhấp nháy theo frame, ở mép sticker.

Cách sửa của Facebook là thêm một vùng trong suốt quanh mỗi frame trong ảnh sprite. Bộ lọc giờ chỉ "mượn" được pixel trong suốt. Độ dày đệm trên màn hình phải thu nhỏ theo cùng tỉ lệ với sticker (`floor(SPRITE_PADDING / (240 / min(w, h)))`), nếu không vị trí frame sẽ lệch.

Demo tab 2 cho bạn tự xem: một sprite vẽ bằng canvas, các frame có màu nền khác nhau sát nhau, phóng to bốn lần để thấy từng pixel. Kéo thanh kích thước xuống và đổi frame: bản không đệm có viền màu của frame bên cạnh, bản có đệm thì không.

## Viết lại

::: spoiler `src/lib/stickerSprite.ts`: style của một frame và luật dừng

```ts title=src/lib/stickerSprite.ts
export function scaledPadding(spec: SpriteSpec, scale = 1): number {
  if (!spec.spritePadding) return 0;
  const ratio = (spec.paddedBase ?? 240) / Math.min(spec.width * scale, spec.height * scale);
  return Math.floor(spec.spritePadding / ratio);
}

export function frameStyle(spec: SpriteSpec, index: number, scale = 1, padded = false) {
  const w = spec.width * scale;
  const h = spec.height * scale;
  const pad = padded ? scaledPadding(spec, scale) : 0;
  const frame = index % spec.frameCount;
  const x = (frame % spec.framesPerRow) * (w + pad * 2) + pad;
  const y = Math.floor(frame / spec.framesPerRow) * (h + pad * 2) + pad;
  return {
    width: w,
    height: h,
    backgroundSize: `${(w + pad * 2) * spec.framesPerRow}px ${(h + pad * 2) * spec.framesPerCol}px`,
    backgroundPosition: `${-x}px ${-y}px`,
  };
}

export function shouldStop({ index, frameCount, frameMs, animationTime, trigger, hovered }: StopInput): boolean {
  if (!frameCount) return true;
  if (trigger === 'animate_forever') return false;
  const atLoopStart = index % frameCount === 0;
  if (!(atLoopStart && index * frameMs > animationTime)) return false;
  return trigger === 'click' ? true : !hovered;
}
```

:::

::: spoiler Phát hiện WebP động, trả boolean hoặc Promise

```ts title=src/lib/stickerSprite.ts
const WEBP_KEY = 'imageFormatSupport/webP/animated';
let webpResult: boolean | Promise<boolean> | null = null;

export function isAnimatedWebPSupported(storage = safeLocalStorage()): boolean | Promise<boolean> {
  if (webpResult != null) return webpResult;
  const cached = storage?.getItem(WEBP_KEY);
  if (cached != null) return (webpResult = cached === '1');
  const pending = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(false);
    img.onload = () => resolve(img.width === 1);
    img.src = ANIMATED_WEBP_PROBE;
  });
  webpResult = pending;
  pending.then((ok) => {
    webpResult = ok;
    try {
      storage?.setItem(WEBP_KEY, ok ? '1' : '0');
    } catch {
      /* quota đầy, chế độ riêng tư: lần sau thử lại */
    }
  });
  return pending;
}
```

:::

Demo không cần ảnh thật: `drawSpriteSheet()` vẽ một sprite sheet bằng canvas (mỗi frame một emoji xoay một góc) rồi trả về data URL, có tuỳ chọn đệm để so sánh hai bản.

## Đi qua code

1. **`frameStyle`** nhận `index` tăng mãi và tự lấy modulo, giống bản gốc. Như vậy component chỉ cần một bộ đếm; luật dừng dùng chính bộ đếm đó để biết đã chạy bao lâu (`index * frameMs`).
2. **`shouldStop`** là hàm thuần, test được không cần DOM. Thứ tự điều kiện quan trọng: `animate_forever` thoát trước, sau đó "đang ở frame 0 **và** quá giờ", cuối cùng mới xét hover.
3. Trong demo, `load_and_hover` bắt đầu bằng `IntersectionObserver` với ngưỡng 0,6 và chỉ một lần, thay cho cách nghe sự kiện cuộn và tự tính tọa độ của bản gốc. Ý nghĩa giống nhau: chạy khi người dùng thật sự thấy, chỉ một lần.
4. Ảnh tĩnh hiện trước, sprite tải bằng `preloadImage()` (Promise quanh `new Image()`), chỉ khi resolve mới đổi `background-image`.
5. **`isAnimatedWebPSupported`** nhớ kết quả ở hai tầng: biến module (trong trang) và `localStorage` (giữa các lần mở trang). Lỗi khi ghi `localStorage` bị nuốt, vì đó chỉ là cache.

Demo tab 1 có hai chế độ dừng để so sánh: "dừng ở cuối vòng" (bản gốc) và "dừng ngay" (dừng đúng lúc hết giờ, hình đứng ở một tư thế lửng lơ rồi nhảy về frame đầu khi chạy lại). Tab 3 đo thời gian kiểm tra WebP lần đầu và lần sau, có nút xoá cache để thử lại.

## Tại sao không làm cách khác?

**GIF.** Không có kênh alpha thật (mép sticker răng cưa trên nền tối, mà Messenger có chế độ tối và nền gradient), giới hạn 256 màu, không dừng được ở frame đầu, không chọn được khi nào chạy. File cũng lớn hơn nhiều so với PNG sprite hay WebP.

**Video.** Mỗi sticker một thẻ `<video>` là quá nặng cho một khung chat có hàng chục sticker; trình duyệt di động còn giới hạn số video phát cùng lúc. Video cũng không có alpha trên mọi trình duyệt (WebM có, MP4 H.264 thì không).

**CSS `animation` với `steps()`.** Hoàn toàn được cho sprite một hàng: `animation: play 1s steps(12) infinite` dịch `background-position` mà không cần JavaScript, và không re-render React mỗi frame. Với lưới nhiều hàng thì cần hai animation lồng nhau hoặc keyframes tính sẵn từng ô. Luật "chỉ dừng ở frame 0" làm được bằng `animationiteration`: đến cuối vòng thì kiểm tra hết giờ chưa rồi gỡ class. Nếu viết mới hôm nay, đây là hướng tôi chọn.

**WebP/APNG động.** Trình duyệt tự giải mã và chạy, chỉ cần một thẻ `<img>`. Nhược điểm: không điều khiển được (không dừng ở frame 0, không "chỉ chạy khi hover"), và trình duyệt cũ không hỗ trợ, nên mới có `isAnimatedWebPSupported`. Chính hàm đó cho thấy Facebook dùng WebP động ở những nơi không cần điều khiển.

**`setInterval` cho mỗi sticker.** Đây là chỗ bản gốc tốn kém: mỗi sticker đang chạy có một interval riêng và gọi `setState` mỗi 83 ms. Hai mươi sticker là khoảng 240 lần render mỗi giây. Một bộ đếm `requestAnimationFrame` dùng chung (cập nhật trực tiếp `style.backgroundPosition`, không qua state) rẻ hơn nhiều, và tự ngừng khi tab ẩn.

## Edge case và cạm bẫy

- **Tab ẩn:** `setInterval` bị trình duyệt giảm nhịp còn khoảng một lần mỗi giây, nên một sticker đang chạy sẽ giật khi quay lại tab. Không sai, nhưng `index * frameMs` không còn là thời gian thật; nếu cần chính xác thì tính theo `performance.now()`.
- **Đệm phải làm tròn xuống**, như bản gốc dùng `Math.floor`. Làm tròn lên thì đệm trên màn hình dày hơn đệm thật trong ảnh, frame bị cắt mất một pixel mép.
- **`image-rendering`:** bản gốc dùng `-webkit-optimize-contrast` (Safari cũ) để ảnh thu nhỏ sắc hơn. Đừng dùng `pixelated` cho sticker vẽ tay: sẽ thấy răng cưa khi thu nhỏ.
- **Ảnh tĩnh và frame 0 phải giống nhau**, nếu không mỗi lần dừng sẽ thấy hình nhảy.
- **`isAnimatedWebPSupported` trả hai kiểu:** quên `await` hay kiểm `typeof` thì `if (isAnimatedWebPSupported())` luôn đúng lần đầu (Promise là truthy). Bản gốc có hàm "probably" chính vì vậy.
- **Cache vĩnh viễn trong `localStorage`:** trình duyệt cập nhật lên phiên bản hỗ trợ WebP động thì kết quả "0" cũ vẫn ở đó. Nên gắn kèm phiên bản trình duyệt vào khoá, hoặc thời hạn.
- **Khả năng tiếp cận:** bản gốc có `role="img"`, `aria-label` "Nhãn dán {tên gói} {tên sticker}", `tabIndex` 0, và chạy khi focus. Với người bật "giảm chuyển động" (`prefers-reduced-motion`), nên không tự chạy `load_and_hover`.

## Dùng trong dự án

```tsx
import { frameStyle, shouldStop, preloadImage } from './stickerSprite';

function SpriteSticker({ spec, sprite, still }: Props) {
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let index = 0;
    let raf = 0;
    let last = 0;
    let alive = true;
    preloadImage(sprite).then(() => {
      if (!alive) return;
      setReady(true);
      const tick = (t: number) => {
        if (t - last >= 83) {
          last = t;
          index++;
          if (shouldStop({ index, frameCount: spec.frameCount, frameMs: 83, animationTime: 5000, trigger: 'load_and_hover', hovered: false })) index = 0;
          else raf = requestAnimationFrame(tick);
          Object.assign(ref.current!.style, { backgroundPosition: frameStyle(spec, index).backgroundPosition });
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [sprite]);
  const s = frameStyle(spec, 0);
  return <div ref={ref} role='img' style={{ ...s, backgroundImage: `url(${ready ? sprite : still})` }} />;
}
```

Cập nhật `style` trực tiếp qua ref, không qua state: một trăm sticker cũng không làm React render lại.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { frameStyle, scaledPadding, shouldStop } from './stickerSprite';

const spec = { width: 120, height: 120, frameCount: 12, framesPerRow: 4, framesPerCol: 3, spritePadding: 8, paddedBase: 240 };

describe('stickerSprite', () => {
  it('frame 5 nằm ở cột 1, hàng 1', () => {
    expect(frameStyle(spec, 5).backgroundPosition).toBe('-120px -120px');
    expect(frameStyle(spec, 17).backgroundPosition).toBe('-120px -120px'); // 17 % 12 = 5
  });

  it('đệm thu nhỏ theo tỉ lệ và làm tròn xuống', () => {
    expect(scaledPadding(spec, 1)).toBe(4); // 8 / (240 / 120)
    expect(scaledPadding(spec, 0.5)).toBe(2);
    expect(scaledPadding(spec, 0.3)).toBe(1); // 8 / (240 / 36) = 1.2
  });

  it('chỉ dừng ở frame 0 sau khi hết giờ', () => {
    const base = { frameCount: 12, frameMs: 83, animationTime: 5000, trigger: 'click' as const, hovered: false };
    expect(shouldStop({ ...base, index: 61 })).toBe(false); // quá giờ nhưng đang giữa vòng
    expect(shouldStop({ ...base, index: 72 })).toBe(true); // 72 * 83 > 5000, frame 0
    expect(shouldStop({ ...base, index: 72, trigger: 'hover', hovered: true })).toBe(false);
    expect(shouldStop({ ...base, index: 720, trigger: 'animate_forever' })).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS `steps()`**: chạy sprite không cần JS, kết hợp `animationiteration` để dừng ở cuối vòng; `animation-play-state` để tạm dừng.
- **Web Animations API**: `el.animate([{ backgroundPosition: '0 0' }, { backgroundPosition: '-1440px 0' }], { duration: 1000, easing: 'steps(12)' })` cho thêm `pause()`, `currentTime`, và Promise `finished`.
- **`<img>` với WebP/AVIF động**: đơn giản nhất khi không cần điều khiển; AVIF động nén tốt hơn nữa. Kiểm tra hỗ trợ bằng đúng mẹo giải mã thử một ảnh nhỏ, hoặc dùng `<picture>` với `type="image/webp"` để trình duyệt tự chọn.
- **`ImageDecoder` (WebCodecs)**: giải mã từng frame của GIF/WebP động để tự vẽ lên canvas, điều khiển được hoàn toàn; chưa có ở mọi trình duyệt.
- **Lottie / Rive**: sticker dạng vector có animation, nhỏ hơn sprite nhiều nhưng tốn CPU để vẽ; Facebook có thư viện Keyframes riêng cho loại này (bài [#27](/blogs/facebook-keyframes-loop-cubic-bezier)).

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

- **#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động** (bài này)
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




