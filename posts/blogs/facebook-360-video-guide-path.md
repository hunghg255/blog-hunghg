---
title: 'Học từ Facebook #153: Đường dẫn hướng cho video 360 độ, xoay góc nhìn theo mốc và quay về êm khi người xem buông tay'
description: 'Video 360 độ trên Facebook có thể kèm một đường dẫn hướng: tác giả đặt vài mốc (thời điểm, pitch, yaw), trình phát tự xoay góc nhìn theo. Góc nhìn đứng yên ở mốc cũ rồi xoay mềm trong 2 giây cuối trước mốc mới, luôn theo đường ngắn quanh vòng 360. Người xem kéo đi chỗ khác thì hướng dẫn tắt; bật lại thì có bốn nhánh để chọn đích quay về. Bài này đọc SphericalVideoGuideAnimation, chỉ ra chỗ hai mốc gần nhau hơn 2 giây làm góc nhìn nhảy, và viết lại.'
date: '2026-12-14T02:10'
series: facebook
seriesOrder: 153
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-360-video-guide-path.png
tags: ['facebook', 'video', '360', 'animation', 'easing']
---

Video 360 độ có một vấn đề mà video thường không có: người xem có thể nhìn sai chỗ. Con cá voi nhảy lên phía sau lưng họ, còn họ đang nhìn đường chân trời. Facebook cho tác giả đặt một **đường dẫn hướng** (guide): danh sách các mốc, mỗi mốc là một thời điểm và một góc nhìn. Khi phát, trình phát tự xoay góc nhìn theo các mốc. Người xem vẫn kéo được để nhìn quanh; khi đó hướng dẫn tắt, và có nút để bật lại.

Phần thú vị nằm ở hai câu hỏi nhỏ. Giữa hai mốc thì góc nhìn đi thế nào để không làm người xem chóng mặt? Và khi người xem bật lại hướng dẫn ở một góc bất kỳ, đích quay về là đâu?

Module `SphericalVideoGuideAnimation` trả lời cả hai. Bài này đọc nó và viết lại. Phần đọc metadata video 360 trong file MP4 đã có ở [#61](/blogs/facebook-mp4-metadata-client); bài này ở tầng phát.

> [!TIP]
> **Tóm tắt**
> - **Mốc** là bộ ba `[thời điểm ms, pitch, yaw]`, cộng một góc ban đầu (`initialHeading`, `initialPitch`) dùng cho khoảng trước mốc đầu.
> - **Giữa hai mốc**: đứng yên ở góc của mốc hiện tại, chỉ bắt đầu xoay 2 giây trước mốc kế, với đường cong ease-in-out theo cos. Mỗi đoạn được tính một lần rồi lấy mẫu mỗi khung hình.
> - **Đường ngắn**: độ lệch yaw được đưa về `[-180°, 180°]`, nên từ 170° sang -170° là xoay 20°.
> - **Bật lại hướng dẫn**: xuất phát từ góc người xem đang nhìn, chọn đích theo khoảng cách tới mốc kế: xa thì về góc hiện tại của đường dẫn trong 2 giây, vừa thì đi thẳng tới mốc kế, rất gần thì nhắm luôn mốc sau nữa.
> - **Chỗ nhảy**: khi hai mốc cách nhau dưới 2 giây, đoạn xoay bắt đầu từ trước mốc hiện tại, nên vừa tới mốc là góc nhìn đã đi được một phần đường.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/spherical-guide" title="Demo spherical-guide" loading="lazy" style="height: 980px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/spherical-guide" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/sphericalGuide.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/sphericalGuide.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo trải khung cảnh 360 độ thành một dải ngang có vài cột mốc, với đồng hồ giả để phát và tua. Bấm Phát và nhìn khung hình đứng yên rồi xoay trước mỗi mốc. Kéo khung hình để tự nhìn (hướng dẫn tắt), rồi bấm "Bật lại hướng dẫn" ở các thời điểm khác nhau để thấy các nhánh chọn đích. Hai mốc 6 s và 7 s chỉ cách nhau 1 giây; tắt "chống nhảy" để thấy góc nhìn giật đúng ở giây thứ 6, như bản gốc.

## Facebook làm thế nào?

### Dữ liệu

Trình phát truyền vào module: danh sách mốc `guideKeyframes` (sắp theo thời gian), góc ban đầu, và bốn hàm: đặt góc nhìn, đọc góc nhìn, đọc thời điểm phát (giây), và hỏi video có đang phát không. Module không biết gì về WebGL hay canvas; nó chỉ tính góc. Nơi dùng duy nhất trong codebase là thành phần `VideoWithSphericalGuide`.

Hằng số nằm trong một module cấu hình: `MIN_INTERVAL_MS = 2000` (thời gian xoay giữa hai mốc và thời gian quay về), `MS_PER_SECOND = 1000`, và `RETURN_ANIMATION_TIME = 1000` (không được dùng trong module này).

### Đoạn đường dẫn

Thay vì tính lại từ đầu mỗi khung hình, module giữ một **đoạn** (interval): thời điểm bắt đầu và kết thúc, góc bắt đầu, độ lệch pitch và độ lệch yaw. Mỗi khung hình chỉ lấy mẫu: tiến độ `p = (t - bắt đầu) / độ dài`, góc = góc bắt đầu + độ lệch × `easeInOut(p)`. Khi thời điểm phát ra khỏi đoạn (phát qua mốc, tua tới, tua lui), module tính đoạn mới.

Tính đoạn ở thời điểm `t`:

1. Tìm mốc cuối cùng có thời điểm `<= t` bằng tìm kiếm nhị phân. Chưa tới mốc đầu thì dùng góc ban đầu ở thời điểm 0.
2. Không còn mốc sau: đứng yên mãi (kết thúc ở `Infinity`, tiến độ luôn 0).
3. Mốc sau còn xa hơn 2 giây: đứng yên ở góc hiện tại tới thời điểm "mốc sau trừ 2 giây".
4. Đã vào 2 giây cuối: xoay từ góc hiện tại tới góc mốc sau, bắt đầu ở "mốc sau trừ 2 giây".

Đường cong là `cos((p + 1)π) / 2 + 0.5`: bằng 0 và 1 ở hai đầu, đạo hàm bằng 0 ở hai đầu, nên góc nhìn bắt đầu xoay chậm, nhanh dần, rồi chậm lại khi tới nơi. Hàm này kiểm tra `p` trong `[0, 1]` và ném lỗi nếu không.

### Đường ngắn quanh vòng tròn

Yaw là góc quanh trục đứng, 360° là một vòng. Từ 170° sang -170° có hai đường: đi lùi 340° hoặc đi tới 20°. Hàm `normalizeDeltaYaw` lấy độ lệch, bỏ các vòng đầy, rồi nếu vẫn lớn hơn nửa vòng thì trừ (hoặc cộng) một vòng. Hàm nhận thêm cờ để làm việc bằng radian. Pitch (nhìn lên, nhìn xuống) không vòng, nên không cần.

### Vòng lặp khung hình

Vòng `requestAnimationFrame` chỉ chạy khi hướng dẫn đang bật **và** video đang phát. Video dừng thì vòng tự thoát; trình phát gọi `resumeAnimation()` khi phát lại. Một khung hình chỉ là: đọc thời điểm, tính đoạn mới nếu cần, lấy mẫu, gọi hàm đặt góc nhìn.

### Bật lại hướng dẫn

Người xem kéo khung hình thì trình phát tắt hướng dẫn. Bật lại bằng `setEnabledOnResume(true)`: nếu đang tắt, module tính một đoạn đặc biệt xuất phát từ **góc người xem đang nhìn** ở thời điểm hiện tại. Đích được chọn theo khoảng cách tới mốc kế:

| Mốc kế còn | Đích | Thời gian tới đích |
| --- | --- | --- |
| hơn 4 giây | góc của mốc hiện tại (nơi đường dẫn đang đứng yên) | 2 giây |
| 2 tới 4 giây | mốc kế | đúng lúc mốc kế tới |
| dưới 2 giây, mốc sau nữa còn dưới 4 giây | mốc sau nữa | đúng lúc mốc sau nữa tới |
| dưới 2 giây, không có mốc sau nữa gần | góc của mốc kế | 2 giây |
| không còn mốc kế | góc của mốc hiện tại | 2 giây |

Lý do của các nhánh: quay về đường dẫn phải mất khoảng 2 giây để không giật. Nếu mốc kế còn xa, đường dẫn đang đứng yên, về chỗ nó đứng là đủ. Nếu mốc kế vừa đủ xa (2 tới 4 giây), đi thẳng tới đó thay vì về chỗ cũ rồi lại xoay đi. Nếu mốc kế quá gần (dưới 2 giây), không kịp tới đúng lúc, nên nhắm mốc sau nữa nếu nó còn trong tầm 4 giây. Hết đoạn quay về, thời điểm phát ra khỏi đoạn và module quay lại cách tính thường.

## Bên trong: vì sao hai mốc gần nhau làm góc nhìn nhảy

Bước 4 ở trên đặt điểm bắt đầu xoay là "mốc sau trừ 2 giây", và góc bắt đầu là góc của mốc hiện tại. Khi hai mốc cách nhau ít nhất 2 giây, điểm bắt đầu nằm sau mốc hiện tại, mọi thứ khớp.

Khi hai mốc cách nhau dưới 2 giây, ví dụ mốc A ở 6 s và mốc B ở 7 s, điểm bắt đầu là 5 s, **trước** mốc A. Ở thời điểm 6 s, module chuyển sang đoạn A → B với tiến độ `(6 - 5) / 2 = 0,5`. Góc nhìn vừa tới A thì ngay khung hình kế đã ở giữa đường A → B. Trên màn hình là một cú giật. Demo dùng đúng hai mốc 6 s và 7 s để cho thấy điều này.

Cách chữa đơn giản: điểm bắt đầu là giá trị lớn hơn giữa "mốc sau trừ 2 giây" và thời điểm của mốc hiện tại. Đoạn A → B khi đó dài 1 giây thay vì 2, xoay nhanh hơn nhưng liền mạch. Bản viết lại bật cách này mặc định, và giữ cờ `smoothShortGaps: false` để tái hiện bản gốc.

Hai chi tiết nhỏ khác:

- `setKeyframes` của bản gốc chỉ thay mảng, không tính lại đoạn hiện tại. Đoạn cũ chạy tiếp tới khi thời điểm ra khỏi nó. Bản viết lại tính lại ngay.
- Vòng lặp kiểm tra `!keyframes`, nhưng mảng rỗng vẫn là truthy, nên với đường dẫn rỗng vòng vẫn chạy (và chỉ giữ yên góc ban đầu). Bản viết lại kiểm tra độ dài.

## Viết lại

::: spoiler `src/lib/sphericalGuide.ts`: đoạn đường dẫn, easing, đường ngắn, bốn nhánh quay về, bộ điều khiển

```ts
/**
 * "Đường dẫn hướng" cho video 360 độ: tác giả đặt vài mốc (thời điểm, pitch, yaw),
 * trình phát tự xoay góc nhìn theo, đứng yên ở mốc cũ rồi xoay mềm trong 2 giây
 * cuối trước mốc mới. Người xem kéo đi chỗ khác rồi bật lại thì góc nhìn quay
 * về đường dẫn trong vòng 2 giây, không giật.
 * Ý tưởng từ SphericalVideoGuideAnimation của Facebook. Đây là bản viết lại,
 * không phải mã của Meta.
 */

/** [thời điểm ms, pitch độ, yaw độ], sắp tăng dần theo thời điểm. */
export type Keyframe = readonly [timeMs: number, pitch: number, yaw: number];

export interface View {
  pitch: number;
  yaw: number;
}

export interface Interval {
  baseTime: number;
  nextTime: number;
  deltaTime: number;
  basePitch: number;
  deltaPitch: number;
  baseYaw: number;
  deltaYaw: number;
}

/** Thời gian xoay giữa hai mốc, như MIN_INTERVAL_MS của Facebook. */
export const MIN_INTERVAL_MS = 2000;

/**
 * Đưa độ lệch yaw về khoảng [-180, 180] (hoặc [-π, π]) để luôn xoay đường ngắn:
 * từ 170° sang -170° là xoay 20°, không phải 340°.
 */
export function normalizeDeltaYaw(delta: number, radians = false): number {
  const half = radians ? Math.PI : 180;
  const full = 2 * half;
  let d = delta;
  if (Math.abs(d) > full) d -= Math.sign(d) * Math.trunc(Math.abs(d) / full) * full;
  if (Math.abs(d) > half) d -= Math.sign(d) * full;
  return d;
}

/** Yaw để hiển thị, trong [-180, 180). */
export function wrapYaw(yaw: number): number {
  return ((((yaw + 180) % 360) + 360) % 360) - 180;
}

/** Ease-in-out theo cos: 0 → 0, 0,5 → 0,5, 1 → 1, đạo hàm bằng 0 ở hai đầu. */
export function easeInOut(t: number): number {
  if (!(t >= 0 && t <= 1)) throw new RangeError(`easeInOut cần t trong [0, 1], nhận được ${t}`);
  return Math.cos((t + 1) * Math.PI) / 2 + 0.5;
}

/** Chỉ số mốc cuối cùng có thời điểm <= t; -1 nếu t trước mốc đầu. Tìm nhị phân. */
export function greatestLowerBound(keyframes: readonly Keyframe[], t: number): number {
  let lo = 0;
  let hi = keyframes.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (keyframes[mid][0] <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export function makeInterval(from: Keyframe, to: Keyframe): Interval {
  return {
    baseTime: from[0],
    nextTime: to[0],
    deltaTime: to[0] - from[0],
    basePitch: from[1],
    deltaPitch: to[1] - from[1],
    baseYaw: from[2],
    deltaYaw: normalizeDeltaYaw(to[2] - from[2]),
  };
}

export interface IntervalOptions {
  /**
   * Bản của Facebook lấy mốc bắt đầu xoay là (mốc sau - 2 giây) kể cả khi hai mốc
   * gần nhau hơn 2 giây, nên vừa tới mốc trước là góc nhìn nhảy cóc. Bật cờ này
   * (mặc định) để không bắt đầu xoay trước mốc hiện tại.
   */
  smoothShortGaps?: boolean;
  minIntervalMs?: number;
}

/**
 * Đoạn đường dẫn đang chạy ở thời điểm t:
 * - còn xa mốc sau (hơn 2 giây): đứng yên ở mốc hiện tại tới (mốc sau - 2 giây);
 * - đã vào 2 giây cuối: xoay từ mốc hiện tại sang mốc sau;
 * - hết mốc: đứng yên mãi (nextTime = Infinity).
 */
export function intervalAt(keyframes: readonly Keyframe[], t: number, initial: View, opts: IntervalOptions = {}): Interval {
  const gap = opts.minIntervalMs ?? MIN_INTERVAL_MS;
  const start: Keyframe = [0, initial.pitch, initial.yaw];
  if (keyframes.length === 0) return makeInterval(start, [Infinity, initial.pitch, initial.yaw]);
  const i = greatestLowerBound(keyframes, t);
  const cur: Keyframe = i === -1 ? start : keyframes[i];
  const next = keyframes[i + 1];
  if (!next) return makeInterval(cur, [Infinity, cur[1], cur[2]]);
  if (next[0] - t > gap) return makeInterval(cur, [next[0] - gap, cur[1], cur[2]]);
  const smooth = opts.smoothShortGaps ?? true;
  const base = smooth ? Math.max(next[0] - gap, cur[0]) : next[0] - gap;
  return makeInterval([base, cur[1], cur[2]], next);
}

/**
 * Đoạn để quay về đường dẫn khi người xem bật lại hướng dẫn ở thời điểm t,
 * xuất phát từ góc họ đang nhìn. Theo đúng các nhánh của Facebook:
 * - mốc sau còn hơn 4 giây: về góc của mốc hiện tại trong 2 giây;
 * - mốc sau còn 2 tới 4 giây: đi thẳng tới mốc sau, tới đúng lúc;
 * - mốc sau gần hơn 2 giây và mốc kế tiếp nữa cũng gần (dưới 4 giây): nhắm luôn mốc kế tiếp nữa;
 * - còn lại: về góc của mốc sau trong 2 giây.
 */
export function intervalOnResume(keyframes: readonly Keyframe[], t: number, current: View, initial: View, minIntervalMs = MIN_INTERVAL_MS): Interval {
  const gap = minIntervalMs;
  const from: Keyframe = [t, current.pitch, current.yaw];
  if (keyframes.length === 0) return makeInterval(from, [Infinity, current.pitch, current.yaw]);
  const i = greatestLowerBound(keyframes, t);
  const hold: Keyframe = i < 0 ? [0, initial.pitch, initial.yaw] : keyframes[i];
  const next = keyframes[i + 1];
  const after = keyframes[i + 2];
  let to: Keyframe;
  if (!next) to = [t + gap, hold[1], hold[2]];
  else if (next[0] - t > 2 * gap) to = [t + gap, hold[1], hold[2]];
  else if (next[0] - t > gap) to = next;
  else if (after && after[0] - t < 2 * gap) to = after;
  else to = [t + gap, next[1], next[2]];
  return makeInterval(from, to);
}

/**
 * Góc nhìn trong một đoạn ở thời điểm t. Kẹp tiến độ vào [0, 1]; đoạn dài 0 coi như đã tới nơi.
 * Bản gốc không kẹp: tiến độ ra ngoài [0, 1] (hoặc 0/0 ra NaN) thì hàm easing ném lỗi. Các nhánh
 * của bản gốc giữ t trong đoạn nên thường không chạm tới, nhưng bản viết lại vẫn chặn.
 */
export function sample(iv: Interval, t: number): View {
  let p: number;
  if (iv.deltaTime === Infinity) p = 0;
  else if (iv.deltaTime <= 0) p = 1;
  else p = Math.min(1, Math.max(0, (t - iv.baseTime) / iv.deltaTime));
  const e = easeInOut(p);
  return { pitch: iv.basePitch + iv.deltaPitch * e, yaw: wrapYaw(iv.baseYaw + iv.deltaYaw * e) };
}

export interface GuideHost {
  /** Thời điểm phát hiện tại, giây (như video.currentTime). */
  currentTime(): number;
  isPlaying(): boolean;
  getView(): View;
  setView(view: View): void;
  requestFrame?: (cb: () => void) => number;
}

type Events = {
  toggle: (enabled: boolean, reason?: string) => void;
  interval: (iv: Interval) => void;
};

/**
 * Bộ điều khiển: giữ một đoạn hiện tại, mỗi khung hình lấy mẫu,
 * tính đoạn mới khi thời gian ra khỏi đoạn (tua, phát qua mốc).
 * Vòng requestAnimationFrame chỉ chạy khi đang bật và đang phát.
 */
export class GuidePlayer {
  private enabled = false;
  private frame: number | null = null;
  private keyframes: readonly Keyframe[];
  private initial: View;
  private host: GuideHost;
  private opts: IntervalOptions;
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { toggle: new Set(), interval: new Set() };
  interval: Interval;

  constructor(keyframes: readonly Keyframe[], initial: View, host: GuideHost, opts: IntervalOptions = {}) {
    this.keyframes = keyframes;
    this.initial = { ...initial };
    this.host = host;
    this.opts = opts;
    this.interval = intervalAt(keyframes, 0, initial, opts);
  }

  on<K extends keyof Events>(type: K, fn: Events[K]): () => void {
    this.listeners[type].add(fn);
    return () => this.listeners[type].delete(fn);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setKeyframes(keyframes: readonly Keyframe[]): void {
    this.keyframes = keyframes;
    this.tick(true);
  }

  /** Bật lại sau khi người xem tự kéo: tính đoạn quay về từ góc đang nhìn. */
  setEnabledOnResume(on: boolean, reason?: string): void {
    if (!this.enabled && on) {
      const t = this.host.currentTime() * 1000;
      this.setInterval(intervalOnResume(this.keyframes, t, this.host.getView(), this.initial, this.opts.minIntervalMs));
    }
    this.setEnabled(on, reason);
  }

  setEnabled(on: boolean, reason?: string): void {
    if (this.enabled !== on) this.listeners.toggle.forEach((fn) => fn(on, reason));
    this.enabled = on;
    this.resume();
  }

  /** Gọi khi video bắt đầu phát lại. */
  resume(): void {
    if (this.enabled && this.frame === null) this.frame = this.request(this.loop);
  }

  /** Lấy mẫu một lần; force để tính lại đoạn (sau khi tua). */
  tick(force = false): View {
    const t = this.host.currentTime() * 1000;
    if (force || t < this.interval.baseTime || t > this.interval.nextTime) {
      this.setInterval(intervalAt(this.keyframes, t, this.initial, this.opts));
    }
    const view = sample(this.interval, t);
    if (this.enabled) this.host.setView(view);
    return view;
  }

  private setInterval(iv: Interval): void {
    this.interval = iv;
    if (this.enabled) this.listeners.interval.forEach((fn) => fn(iv));
  }

  private request(cb: () => void): number {
    return (this.host.requestFrame ?? requestAnimationFrame)(cb);
  }

  private readonly loop = () => {
    if (!this.enabled || !this.host.isPlaying() || this.keyframes.length === 0) {
      this.frame = null;
      return;
    }
    this.tick();
    this.frame = this.request(this.loop);
  };
}
```

:::

## Đi qua code

- **`normalizeDeltaYaw(delta, radians)`** bỏ vòng đầy rồi gập độ lệch về nửa vòng, như bản gốc. **`wrapYaw`** chỉ để hiển thị góc trong `[-180, 180)`; bản gốc để yaw tự do và để trình vẽ lo.
- **`easeInOut(t)`** giữ nguyên công thức cos và phép kiểm tra khoảng.
- **`greatestLowerBound`** là tìm kiếm nhị phân mốc cuối có thời điểm `<= t`, trả −1 khi `t` trước mốc đầu.
- **`makeInterval(from, to)`** dựng đoạn từ hai bộ ba, chuẩn hoá độ lệch yaw.
- **`intervalAt(keyframes, t, initial, opts)`** là bốn bước ở trên, thêm tuỳ chọn `smoothShortGaps`.
- **`intervalOnResume(keyframes, t, current, initial)`** là bảng năm nhánh, giữ đúng thứ tự so sánh của bản gốc.
- **`sample(iv, t)`** kẹp tiến độ vào `[0, 1]` và coi đoạn dài 0 là đã tới nơi. Bản gốc không kẹp: tiến độ ra ngoài khoảng (hoặc 0/0 ra NaN) sẽ làm hàm easing ném lỗi. Các nhánh của bản gốc giữ `t` trong đoạn nên thường không chạm tới, nhưng chặn ở một chỗ thì rẻ.
- **`GuidePlayer`** nhận mốc, góc ban đầu, và một `host` có `currentTime()` (giây, như `video.currentTime`), `isPlaying()`, `getView()`, `setView()`, `requestFrame` tuỳ chọn (để test không cần trình duyệt). Có `setEnabled`, `setEnabledOnResume`, `resume`, `tick(force)` để tính lại sau khi tua, `setKeyframes`, và sự kiện `toggle`, `interval`.

## Tại sao không làm cách khác?

- **Nội suy liên tục giữa mọi cặp mốc** (góc luôn di chuyển). Người xem không có lúc nào nhìn yên để xem cảnh. Đứng yên rồi xoay trong 2 giây cho mắt thời gian nghỉ, và báo trước rằng "có gì đó ở phía này".
- **Spline qua các mốc.** Mượt hơn nhưng có thể vượt quá mốc (overshoot), và khó đảm bảo đứng yên đúng góc tác giả chọn.
- **Nhảy thẳng tới góc mới.** Trong video 360, đặc biệt là trên kính VR, đổi góc nhìn đột ngột dễ gây chóng mặt. Ease-in-out với đạo hàm 0 ở hai đầu tránh cú giật khi bắt đầu và khi dừng.
- **Quay về bằng cùng một thời lượng tới mốc kế.** Nếu mốc kế còn 30 giây, quay về trong 30 giây là quá chậm; nếu còn 0,5 giây thì quá nhanh. Bảng nhánh giữ thời gian quay về quanh 2 giây.

## Edge case và cạm bẫy

- **Mốc không sắp xếp.** Tìm kiếm nhị phân giả định mảng tăng dần theo thời gian. Sắp lại khi nạp dữ liệu từ server.
- **Tua lui.** Thời điểm nhỏ hơn đầu đoạn thì tính đoạn mới; đừng chỉ kiểm tra "lớn hơn cuối đoạn".
- **Trường hợp yaw đúng 180°.** `normalizeDeltaYaw(180)` giữ nguyên 180 (chỉ gập khi lớn hơn nửa vòng). Hai hướng đều dài bằng nhau, nên chiều xoay phụ thuộc dấu.
- **Đơn vị.** `currentTime` của video tính bằng giây, mốc tính bằng mili giây. Bản gốc nhân với `MS_PER_SECOND`; quên nhân là góc nhìn đứng yên ở mốc đầu mãi.
- **Người xem đang kéo.** Đừng gọi `setView` trong lúc người xem đang kéo; tắt hướng dẫn ngay ở `pointerdown`, không đợi `pointerup`.
- **Video dừng giữa lúc xoay.** Vòng lặp thoát, góc giữ nguyên chỗ đang dở. Khi phát lại, `resume()` khởi động lại vòng và góc đi tiếp từ đúng tiến độ của thời điểm phát.

## Dùng trong dự án

```ts
import { GuidePlayer, type Keyframe } from './sphericalGuide';

const keyframes: Keyframe[] = [
  [0, 0, 0],
  [8000, 10, 90],
  [15000, -5, -120],
];

const guide = new GuidePlayer(keyframes, { pitch: 0, yaw: 0 }, {
  currentTime: () => video.currentTime,
  isPlaying: () => !video.paused && !video.ended,
  getView: () => ({ pitch: camera.pitch, yaw: camera.yaw }),
  setView: (v) => camera.lookAt(v.pitch, v.yaw),
});

guide.setEnabled(true);
video.addEventListener('play', () => guide.resume());
video.addEventListener('seeked', () => guide.tick(true));
canvas.addEventListener('pointerdown', () => guide.setEnabled(false, 'user-drag'));
resumeButton.addEventListener('click', () => guide.setEnabledOnResume(true, 'button'));
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { intervalAt, intervalOnResume, normalizeDeltaYaw, sample } from './sphericalGuide';

const kf = [
  [0, 0, 0],
  [6000, 10, 90],
  [7000, 0, 150],
  [14000, -15, -150],
] as const;
const init = { pitch: 0, yaw: 0 };

test('đường ngắn quanh vòng', () => {
  expect(normalizeDeltaYaw(-340)).toBe(20);
  expect(normalizeDeltaYaw(720 + 30)).toBe(30);
});

test('đứng yên rồi xoay trong 2 giây cuối', () => {
  expect(sample(intervalAt(kf, 3000, init), 3000)).toEqual({ pitch: 0, yaw: 0 });
  const iv = intervalAt(kf, 5000, init);
  expect(sample(iv, 5000).yaw).toBeCloseTo(45);
});

test('hai mốc gần nhau: bản gốc nhảy, bản chống nhảy không', () => {
  const jump = sample(intervalAt(kf, 6000, init, { smoothShortGaps: false }), 6000);
  const smooth = sample(intervalAt(kf, 6000, init), 6000);
  expect(jump.yaw).toBeCloseTo(120);
  expect(smooth.yaw).toBeCloseTo(90);
});

test('bật lại khi mốc kế còn 2–4 giây thì đi thẳng tới mốc kế', () => {
  const iv = intervalOnResume(kf, 11000, { pitch: 30, yaw: 0 }, init);
  expect(iv.nextTime).toBe(14000);
});
```

:::

## So với thư viện và chuẩn web

- **Three.js** và **A-Frame** có camera và điều khiển kéo cho cảnh 360, nhưng không có khái niệm "đường dẫn theo thời gian video"; phần này luôn là mã của ứng dụng.
- **Web Animations API** dùng được cho tween với `easing`, nhưng ở đây thời gian chạy theo `video.currentTime` chứ không theo đồng hồ, nên tự lấy mẫu theo thời điểm phát (tua, dừng, tốc độ phát đều tự đúng) đơn giản hơn.
- **Spherical Video V2** (metadata `st3d`, `sv3d` trong MP4) mô tả cách chiếu khung hình lên mặt cầu, không mô tả góc nhìn theo thời gian; đường dẫn hướng là dữ liệu riêng đi kèm.
- Trong series: [#61](/blogs/facebook-mp4-metadata-client) (đọc metadata MP4 trên client), [#128](/blogs/facebook-video-thumbnails) (ảnh xem trước khi tua video), [#150](/blogs/facebook-portable-video-places) (video không bị tải lại khi đổi chỗ).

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
- **#153 Đường dẫn hướng cho video 360 độ** (bài này)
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




