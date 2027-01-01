---
title: 'Học từ Telegram #60: Đốm sáng quanh nút micro, một đường Bézier khép kín'
description: 'Khi bạn nói, đốm xanh quanh nút ghi âm phập phồng như sống. Nó chỉ là 9 điểm trên vòng tròn, mỗi điểm đi tới chỗ ngẫu nhiên kế tiếp, nhanh hay chậm theo âm lượng.'
date: '2027-01-01T09:10'
series: telegram
seriesOrder: 60
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-voice-blob.png
tags: ['telegram', 'svg', 'animation', 'canvas', 'math']
---

Giữ nút ghi âm trên Telegram, quanh nút có hai lớp đốm mờ méo mó theo giọng bạn. Trông như chất lỏng. Thực ra là chín điểm và vài dòng lượng giác, không có mô phỏng vật lý nào.

Điều làm nó "sống" là một lựa chọn ngược với trực giác: âm lượng không làm các điểm đi **xa hơn**, nó làm chúng đi **nhanh hơn**. Im lặng thì đốm trôi lờ đờ, nói to thì nó sôi lên.

> [!TIP]
> **Tóm tắt**
> - N điểm trên vòng tròn, mỗi điểm có bán kính ngẫu nhiên trong một khoảng hẹp.
> - Nối bằng Bézier bậc ba, tay nắm **vuông góc với bán kính**, nên chỗ nối không bao giờ gãy.
> - Độ dài tay nắm là `4/3 × tan(π/2N)` nhân bán kính: mọi bán kính bằng nhau thì ra đúng hình tròn.
> - Mỗi điểm đi tới đích ngẫu nhiên kế tiếp theo nhịp riêng. Âm lượng điều khiển tốc độ.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-voice-blob" title="Demo tg-voice-blob" loading="lazy" style="height: 500px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-voice-blob" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgVoiceBlob.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgVoiceBlob.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bật tắt **Làm mượt âm lượng** để thấy khác biệt lớn nhất: âm lượng thô nhảy mỗi 100ms. Bật **Hiện điểm điều khiển** để xem tay nắm luôn nằm trên tiếp tuyến. Tắt giả giọng nói rồi tự kéo âm lượng. Âm lượng trong demo là giả, trang không xin dùng micro.

## Telegram làm thế nào?

### Con số kỳ lạ

[BlobDrawable](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/BlobDrawable.java#L68-L86) tính sẵn một hằng số khi tạo:

```java
L = (float) ((4.0 / 3.0) * Math.tan(Math.PI / (2 * N)));
```

Bézier bậc ba không vẽ được cung tròn chính xác, nhưng với tay nắm dài `L × bán kính` thì sai số nhỏ tới mức mắt không thấy. Với 4 điểm, L ≈ 0,5523, con số quen thuộc mà mọi phần mềm vẽ dùng cho hình tròn.

### Mỗi điểm một cuộc đời

[generateBlob](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/BlobDrawable.java#L88-L94) bốc bán kính, góc và tốc độ. Góc chỉ được lệch tối đa 5% khoảng cách giữa hai điểm; lệch nhiều hơn là đường cong tự cắt. [update](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/BlobDrawable.java#L96-L109) đẩy từng điểm:

```java
progress[i] += (speed[i] * MIN_SPEED) + amplitude * speed[i] * MAX_SPEED * speedScale;
```

Tới đích thì đích thành điểm xuất phát, bốc đích mới. Vì các điểm có tốc độ khác nhau nên chúng không bao giờ cùng đổi hướng, và mắt không bắt được chu kỳ.

`MIN_SPEED` là 0,8 còn [MAX_SPEED là 8,2](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/BlobDrawable.java#L15-L16): im lặng thì vẫn động đậy, nói to thì nhanh gấp khoảng mười lần.

### Vẽ

[draw](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/BlobDrawable.java#L117-L156) đặt điểm và tay nắm ở vị trí 12 giờ rồi xoay cả hai theo góc của điểm. Tay nắm nằm ngang ở 12 giờ thì sau khi xoay vẫn vuông góc với bán kính.

### Âm lượng lên nhanh, xuống chậm

[setValue và updateAmplitude](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/BlobDrawable.java#L185-L218) không gán thẳng số mới mà chia quãng đường cho một khoảng thời gian, lúc xuống dài hơn lúc lên. Tiếng nói bắt đầu thì đốm bật lên ngay, ngừng nói thì nó lắng xuống từ từ.

## Cơ chế bên dưới: vì sao không gãy

Hai đoạn cong gặp nhau trơn tru khi tay nắm ở hai bên điểm chung **nằm trên một đường thẳng**. Ở đây cả hai tay nắm đều nằm trên tiếp tuyến của vòng tròn tại góc đó, nên điều kiện luôn đúng, dù bán kính hai bên là bao nhiêu. Không cần sửa gì sau đó.

Nếu nối các điểm bằng cách tự tính tay nắm từ hai điểm láng giềng (Catmull-Rom) thì cũng trơn, nhưng khi mọi bán kính bằng nhau nó không ra đúng hình tròn.

## Viết lại

```ts title=src/lib/tgVoiceBlob.ts
/** `level` từ 0 tới 1. Nói to thì các điểm đi nhanh hơn, không phải xa hơn. */
update(deltaMs: number, level: number) {
  this.points.forEach((point, i) => {
    point.progress += (deltaMs / 1000) * point.speed * mixOf(0.8, 9, level);
    if (point.progress < 1) return;
    // tới đích: đích cũ thành điểm xuất phát, nên không có chỗ nào nhảy
    point.progress = 0;
    point.from = point.to;
    point.to = this.spoke(i);
  });
}

path(cx: number, cy: number, scale = 1) {
  const place = (angle: number, radius: number, along: number) => {
    // điểm trên tia `angle`, rồi dịch `along` theo tiếp tuyến
    const x = cx + (Math.sin(angle) * radius + Math.cos(angle) * along) * scale;
    const y = cy + (-Math.cos(angle) * radius + Math.sin(angle) * along) * scale;
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  let d = '';
  for (let i = 0; i < this.points.length; i++) {
    const a = this.at(i);
    const b = this.at(i + 1);
    const length = this.handle * ((a.radius + b.radius) / 2);
    if (!i) d = `M${place(a.angle, a.radius, 0)}`;
    // tay nắm vuông góc với tia ở cả hai đầu, nên hai đoạn cong gặp nhau không bị gãy
    d += `C${place(a.angle, a.radius, length)} ${place(b.angle, b.radius, -length)} ${place(b.angle, b.radius, 0)}`;
  }
  return `${d}Z`;
}
```

Và phần làm mượt âm lượng:

```ts title=src/lib/tgVoiceBlob.ts
/** Âm lượng đo được nhảy giật. Lên nhanh, xuống chậm, và luôn đi từng chút về phía số mới. */
export class SmoothLevel {
  value = 0;
  private target = 0;
  private speed = 0;
  set(target: number) {
    this.target = target;
    this.speed = (target - this.value) / (target > this.value ? 140 : 300);
  }
  update(deltaMs: number) {
    const next = this.value + this.speed * deltaMs;
    this.value = this.speed > 0 ? Math.min(next, this.target) : Math.max(next, this.target);
    return this.value;
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgVoiceBlob.ts

```ts title=src/lib/tgVoiceBlob.ts
/**
 * Đốm sáng méo mó theo giọng nói quanh nút micro. Theo ý tưởng BlobDrawable của Telegram Android. Viết lại từ đầu, vẽ ra path SVG.
 */
interface Spoke {
  radius: number;
  angle: number;
}

interface BlobPoint {
  from: Spoke;
  to: Spoke;
  progress: number;
  speed: number;
}

export interface BlobOptions {
  points: number;
  minRadius: number;
  maxRadius: number;
  random?: () => number;
}

const mixOf = (a: number, b: number, t: number) => a + (b - a) * t;

export class VoiceBlob {
  private points: BlobPoint[];
  private options: BlobOptions;
  private random: () => number;
  /** độ dài tay nắm để N đoạn bezier bậc ba ghép thành hình tròn, tính theo bán kính */
  private handle: number;

  constructor(options: BlobOptions) {
    this.options = options;
    this.random = options.random ?? Math.random;
    this.handle = (4 / 3) * Math.tan(Math.PI / (2 * options.points));
    this.points = Array.from({ length: options.points }, (_, i) => ({
      from: this.spoke(i),
      to: this.spoke(i),
      progress: this.random(),
      speed: mixOf(0.85, 1, this.random()),
    }));
  }

  private spoke(i: number): Spoke {
    const { points, minRadius, maxRadius } = this.options;
    const step = (Math.PI * 2) / points;
    return {
      radius: mixOf(minRadius, maxRadius, this.random()),
      angle: step * (i + (this.random() * 2 - 1) * 0.05), // lệch góc rất ít: lệch nhiều là hai điểm vượt mặt nhau
    };
  }

  /** `level` từ 0 tới 1. Nói to thì các điểm đi nhanh hơn, không phải xa hơn. */
  update(deltaMs: number, level: number) {
    this.points.forEach((point, i) => {
      point.progress += (deltaMs / 1000) * point.speed * mixOf(0.8, 9, level);
      if (point.progress < 1) return;
      // tới đích: đích cũ thành điểm xuất phát, nên không có chỗ nào nhảy
      point.progress = 0;
      point.from = point.to;
      point.to = this.spoke(i);
    });
  }

  private at(i: number): Spoke {
    const { from, to, progress } = this.points[i % this.points.length];
    const wrap = i >= this.points.length ? Math.PI * 2 : 0;
    return { radius: mixOf(from.radius, to.radius, progress), angle: mixOf(from.angle, to.angle, progress) + wrap };
  }

  path(cx: number, cy: number, scale = 1) {
    const place = (angle: number, radius: number, along: number) => {
      // điểm trên tia `angle`, rồi dịch `along` theo tiếp tuyến
      const x = cx + (Math.sin(angle) * radius + Math.cos(angle) * along) * scale;
      const y = cy + (-Math.cos(angle) * radius + Math.sin(angle) * along) * scale;
      return `${x.toFixed(2)} ${y.toFixed(2)}`;
    };
    let d = '';
    for (let i = 0; i < this.points.length; i++) {
      const a = this.at(i);
      const b = this.at(i + 1);
      const length = this.handle * ((a.radius + b.radius) / 2);
      if (!i) d = `M${place(a.angle, a.radius, 0)}`;
      // tay nắm vuông góc với tia ở cả hai đầu, nên hai đoạn cong gặp nhau không bị gãy
      d += `C${place(a.angle, a.radius, length)} ${place(b.angle, b.radius, -length)} ${place(b.angle, b.radius, 0)}`;
    }
    return `${d}Z`;
  }
}

/** Âm lượng đo được nhảy giật. Lên nhanh, xuống chậm, và luôn đi từng chút về phía số mới. */
export class SmoothLevel {
  value = 0;
  private target = 0;
  private speed = 0;
  set(target: number) {
    this.target = target;
    this.speed = (target - this.value) / (target > this.value ? 140 : 300);
  }
  update(deltaMs: number) {
    const next = this.value + this.speed * deltaMs;
    this.value = this.speed > 0 ? Math.min(next, this.target) : Math.max(next, this.target);
    return this.value;
  }
}
```

:::

## Đi qua code

- **Tính theo mili giây, không theo khung.** Bản gốc cộng một lượng cố định mỗi lần vẽ, nên về lý thuyết nó chạy nhanh gấp đôi trên màn hình 120Hz. Bản này nhân với thời gian đã qua.
- **Tay nắm dùng trung bình hai bán kính**, như bản gốc.
- **`at(i)` cộng thêm 2π khi quay vòng**, để nội suy góc của điểm cuối với điểm đầu không chạy ngược cả vòng.
- **Ra chuỗi `path`** nên dùng được cho SVG, `Path2D` của canvas, và cả `clip-path: path()`.

**Khác bản gốc:** vẽ SVG thay cho Canvas của Android, một bộ thời gian làm mượt thay vì hai.

## Edge case và cạm bẫy

- **Khoảng bán kính quá rộng** (ví dụ 50 tới 150) làm đốm có gai. Bản gốc giữ khoảng hẹp và phóng to cả hình bằng `scale` theo âm lượng.
- **Ít hơn 5 điểm** thì trông như hình đa giác bo góc; nhiều hơn 12 thì lăn tăn.
- **Âm lượng từ micro là số thực rất nhỏ** và thay đổi theo máy. Lấy RMS từ `AnalyserNode`, đổi sang thang log, rồi kẹp về 0 tới 1.
- **Sửa `d` mỗi khung** làm trình duyệt vẽ lại vùng SVG đó. Vài đốm thì được. Nhiều hơn thì dùng canvas.

## Dùng trong dự án

Trợ lý giọng nói, trạng thái "đang nghe", người đang nói trong phòng họp, viền ảnh đại diện. Không cần âm thanh thì cho `level` một giá trị thấp cố định, nó thành nền trang trí động đậy nhẹ.

Hai điều đáng mang theo: âm lượng nên lái **nhịp độ** thay vì chỉ kích thước; và mọi số đo từ thế giới thật (âm lượng, mạng, pin) cần một lớp lên nhanh xuống chậm trước khi đưa lên màn hình.

## Kiểm thử

Phép kiểm hay nhất là trường hợp suy biến: cho mọi bán kính bằng nhau rồi đo xem đường vẽ ra lệch hình tròn bao nhiêu.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgVoiceBlob.test.ts
import { describe, expect, it } from 'vitest';
import { SmoothLevel, VoiceBlob } from './tgVoiceBlob';

describe('voice blob', () => {
  it('bán kính nhỏ nhất bằng lớn nhất thì ra hình gần tròn', () => {
    const blob = new VoiceBlob({ points: 8, minRadius: 100, maxRadius: 100, random: () => 0.5 });
    const numbers = blob.path(0, 0).match(/-?\d+\.\d+/g)!.map(Number);
    // tay nắm nằm ngoài đường tròn một chút, điểm neo nằm đúng trên đường tròn
    for (let i = 0; i < numbers.length; i += 2) {
      const radius = Math.hypot(numbers[i], numbers[i + 1]);
      expect(radius > 99.9 && radius < 104).toBe(true);
    }
  });

  it('đường cong khép kín: điểm cuối trùng điểm đầu', () => {
    const blob = new VoiceBlob({ points: 6, minRadius: 50, maxRadius: 80 });
    for (let i = 0; i < 100; i++) blob.update(16, 0.7);
    const numbers = blob.path(0, 0).match(/-?\d+\.\d+/g)!.map(Number);
    expect(numbers.slice(-2)).toEqual(numbers.slice(0, 2));
  });

  it('âm lượng đi dần tới đích, không vượt', () => {
    const level = new SmoothLevel();
    level.set(1);
    for (let i = 0; i < 30; i++) expect(level.update(16) <= 1).toBe(true);
    expect(level.value).toBe(1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS `border-radius` tám giá trị** kèm `@keyframes` cho một đốm méo đơn giản, không theo âm lượng được.
- **SVG filter `feTurbulence` + `feDisplacementMap`** làm méo hình tròn theo nhiễu, nhưng tính bằng CPU ở nhiều trình duyệt và khá nặng.
- **`blobs`** trên npm tạo hình đốm ngẫu nhiên và có cả phần chuyển động.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- **#60 Đốm sáng giọng nói bằng đường Bézier khép kín** (bài này)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
