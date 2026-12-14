---
title: 'Học từ Facebook #208: Thanh điều khiển video không tự ẩn khi bạn đang kéo, đếm tương tác bằng một Set theo tên'
description: 'Thanh điều khiển video tự ẩn sau 5 giây, nhưng không được ẩn khi người dùng đang kéo thanh tua, kéo âm lượng, mở menu hay đang rê chuột trên video. Trình phát Comet của facebook.com không cho mỗi nơi tự giữ cờ "đừng ẩn". Mỗi nơi báo "tương tác TÊN X bắt đầu, kết thúc", và một bộ đếm giữ Set các tên đang diễn ra. Bài này đọc VideoPlayerUserInteractionCounter và hook quyết định hiện thanh điều khiển, chỉ ra một chỗ hỏng khi effect chạy hai lần, và viết lại.'
date: '2026-12-15T10:20'
series: facebook
seriesOrder: 208
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-video-interaction-counter.png
tags: ['facebook', 'video', 'react', 'hooks', 'ux']
---

Ai từng kéo thanh tua của một trình phát video tự viết đều gặp lỗi này: đang kéo thì thanh điều khiển biến mất, vì bộ hẹn giờ "5 giây không động chuột thì ẩn" không biết bạn đang giữ chuột. Sửa bằng cách cho thanh tua giữ một cờ `isDragging` toàn cục. Rồi tới thanh âm lượng, menu cài đặt, menu phụ đề, nút chia sẻ... mỗi thứ một cờ, và hàm quyết định hiện hay ẩn phải biết tất cả.

Trình phát video của facebook.com (bản Comet, trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) giải bằng một module nhỏ: `VideoPlayerUserInteractionCounter`. Mỗi thành phần báo "tương tác tên `video_volume_slider` bắt đầu" hay "kết thúc". Bộ đếm giữ một `Set` các tên đang diễn ra, và hàm quyết định chỉ cần biết con số: còn ít nhất một thì không ẩn. Trong dump, thanh tua, thanh âm lượng, menu cài đặt và chính hook hiện thanh điều khiển đều dùng nó.

> [!TIP]
> **Tóm tắt**
> - `useVideoPlayerUserInteractionCounter()` trả `onUserInteraction` và `ongoingInteractionsCount`. Sự kiện `started` hoặc `happening` thêm tên vào Set, `ended` xoá tên.
> - `useVideoPlayerUserInteraction(name, isActive, onUserInteraction)`: báo `started` khi cờ chuyển sang bật (kể cả lần render đầu nếu đã bật), báo `ended` khi cờ chuyển sang tắt, và báo `ended` lúc unmount nếu đang bật.
> - Tên không được đổi giữa các lần render; đổi là lỗi không phục hồi.
> - Hiện thanh điều khiển khi: bị ép hiện; hoặc không có quảng cáo đang bắt đầu và (còn tương tác, hoặc vừa được bật hiện trong 5 giây, hoặc đang dừng mà chưa hết danh sách phát).
> - Bản viết lại sửa một chỗ: khi effect chạy lại (StrictMode), tương tác đang bật bị báo "kết thúc" và không được báo lại.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/interaction-count" title="Demo interaction-count" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/interaction-count" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/interactionCounter.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/interactionCounter.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Để chuột ra ngoài video và chờ 5 giây: thanh điều khiển trượt xuống. Rê chuột vào video: tương tác `pointer_active` bắt đầu, thanh hiện. Đứng yên chuột 2 giây: tương tác đó kết thúc. Giữ chuột trên thanh tua rồi đứng yên bao lâu cũng được: `scrubber` còn đó nên thanh không ẩn. Mở menu cài đặt rồi bấm "Gỡ menu cài đặt": menu bị gỡ khi đang mở, và log cho thấy `settings_menu: kết thúc` được báo lúc unmount, Set không giữ tên mồ côi.

## Facebook làm thế nào?

### Bộ đếm

```js
// VideoPlayerUserInteractionCounter (rút gọn, đổi tên)
function useVideoPlayerUserInteractionCounter() {
  const ongoing = useRef(new Set());
  const [count, setCount] = useState(0);
  const onUserInteraction = useCallback((e) => {
    const set = ongoing.current;
    if (e.type === 'started' || e.type === 'happening') { set.add(e.name); setCount(set.size); }
    else if (e.type === 'ended') { set.delete(e.name); setCount(set.size); }
  }, []);
  return { onUserInteraction, ongoingInteractionsCount: count };
}
```

### Hook báo tương tác

```js
// (rút gọn)
function useVideoPlayerUserInteraction(name, isActive, onUserInteraction) {
  const nameRef = useRef(name);
  useEffect(() => {
    if (name !== nameRef.current)
      throw unrecoverableViolation(`User interaction name should not change between renders (...)`, 'comet_video_player');
  }, [name]);

  const cbRef = useRef(onUserInteraction);
  useEffect(() => { cbRef.current = onUserInteraction; }, [onUserInteraction]);

  const prev = usePrevious(isActive);      // null ở lần render đầu
  const reported = useRef(false);
  useEffect(() => {
    const cb = cbRef.current;
    if (cb && (prev === null || isActive !== prev)) {
      if (isActive) { reported.current = true; cb({ name: nameRef.current, type: 'started' }); }
      else if (prev !== null) { reported.current = false; cb({ name: nameRef.current, type: 'ended' }); }
    }
  }, [isActive, prev]);

  useEffect(() => {
    const cb = cbRef.current;                 // callback lúc mount
    return () => { if (cb && reported.current) cb({ name: nameRef.current, type: 'ended' }); };
  }, []);
}
```

`usePrevious` của Facebook là kiểu quen thuộc: một ref bắt đầu bằng `null`, được gán giá trị hiện tại trong một effect không có danh sách phụ thuộc, và trả về giá trị của lần render trước.

### Ai dùng

```js
// VideoPlayerVolumeSlider.react (rút gọn)
const isActive = isHovering || isDragging;
useVideoPlayerUserInteraction('video_volume_slider', isActive, onUserInteraction);

// useVideoPlayerDefaultControlsVisibility (rút gọn)
const HIDE_MS = 5000;
const { ongoingInteractionsCount, onUserInteraction } = useVideoPlayerUserInteractionCounter();
useVideoPlayerUserInteraction('video_pointer_active', isHovering && !isMouseIdle, onUserInteraction);

const [recentlyShown, setRecentlyShown] = useState(forceVisibleOnMount === true);
useEffect(() => {
  if (!paused && recentlyShown) {
    const t = setTimeout(() => setRecentlyShown(false), HIDE_MS);
    return () => clearTimeout(t);
  }
}, [recentlyShown, paused]);

let visible;
if (forceVisible === true || forceVisible === false) visible = forceVisible;
else if (instreamAdStarting) visible = false;
else if (ongoingInteractionsCount > 0 || recentlyShown) visible = true;
else if (paused) visible = ended ? playbackEnded : true;
else visible = false;
```

Chính hook quyết định hiện thanh điều khiển cũng tự báo một tương tác: con trỏ đang ở trên video và chưa đứng yên. Hook trả cả `onUserInteraction` ra ngoài để các nút con dùng.

## Bên trong: ba quyết định nhỏ

**Set theo tên, không phải bộ đếm cộng trừ.** Nếu dùng `count++` và `count--`, một lần báo "bắt đầu" thừa (do render lại, do hai sự kiện pointer liền nhau) sẽ làm con số lệch mãi, và thanh điều khiển không bao giờ ẩn nữa. Set làm "bắt đầu" có tính chất idempotent: báo mười lần vẫn là một tên. "Kết thúc" cho một tên không có trong Set cũng vô hại. Cái giá: hai thành phần không được dùng chung một tên, vì tên là đơn vị đếm.

**Tên cố định.** Nếu tên đổi giữa chừng, tên cũ đã nằm trong Set sẽ không bao giờ được báo "kết thúc" (hook chỉ báo theo tên hiện tại). Facebook chọn ném lỗi không phục hồi thay vì cố xử lý, vì tên đổi là dấu hiệu dùng sai (ví dụ tạo tên từ props).

**Dọn lúc unmount.** Một menu đang mở có thể bị gỡ khỏi cây (người dùng chuyển video, trình phát đổi chế độ). Nếu không báo "kết thúc", tên của menu nằm trong Set mãi. Hook nhớ `reported` (đã báo bắt đầu mà chưa báo kết thúc) và báo kết thúc trong cleanup.

## Viết lại

::: spoiler `src/lib/interactionCounter.ts`: bộ đếm tương tác, hook báo tương tác và luật hiện thanh điều khiển

```ts /**
 * Viết lại ý tưởng của `VideoPlayerUserInteractionCounter` + `useVideoPlayerDefaultControlsVisibility`
 * (facebook.com): thanh điều khiển video tự ẩn sau vài giây, nhưng không được ẩn khi người dùng đang
 * kéo thanh tua, kéo âm lượng, mở menu cài đặt hay đang di chuột trên video. Thay vì mỗi nơi tự báo
 * "đừng ẩn", mỗi nơi báo "tương tác TÊN X bắt đầu / kết thúc", và bộ đếm giữ một Set các tên đang diễn ra:
 * - Set theo tên, nên báo "bắt đầu" hai lần cho cùng một tên vẫn chỉ tính một;
 * - hook của từng nơi chỉ báo khi cờ đổi giá trị; lần render đầu chỉ báo nếu cờ đang bật;
 * - tên không được đổi giữa các lần render (đổi tên sẽ để lại tên cũ trong Set mãi), nên đổi tên là lỗi;
 * - lúc unmount, nếu tương tác đang diễn ra thì báo "kết thúc" (menu bị gỡ khi đang mở vẫn được dọn);
 * - còn ít nhất một tương tác → thanh điều khiển hiện.
 * Khác bản gốc: tách phần đếm ra lớp thuần để test; hook lưu giá trị trước bằng ref của chính nó;
 * lúc unmount dùng callback mới nhất (bản gốc dùng callback lúc mount) và xoá giá trị trước, để khi
 * effect chạy lại (StrictMode) tương tác đang bật được báo lại.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export type InteractionType = 'started' | 'happening' | 'ended';

export interface InteractionEvent {
  name: string;
  type: InteractionType;
}

export type OnInteraction = (e: InteractionEvent) => void;

export class InteractionTracker {
  private readonly ongoing = new Set<string>();

  /** trả về số tương tác đang diễn ra sau sự kiện */
  handle(e: InteractionEvent): number {
    if (e.type === 'started' || e.type === 'happening') this.ongoing.add(e.name);
    else this.ongoing.delete(e.name);
    return this.ongoing.size;
  }

  get size(): number {
    return this.ongoing.size;
  }

  names(): string[] {
    return [...this.ongoing];
  }
}

export function useInteractionCounter(): { onInteraction: OnInteraction; ongoingCount: number; names: () => string[] } {
  const tracker = useRef<InteractionTracker | null>(null);
  if (tracker.current === null) tracker.current = new InteractionTracker();
  const [ongoingCount, setCount] = useState(0);
  const onInteraction = useCallback<OnInteraction>((e) => setCount(tracker.current!.handle(e)), []);
  const names = useCallback(() => tracker.current!.names(), []);
  return { onInteraction, ongoingCount, names };
}

/**
 * Báo một tương tác có tên cố định. `active` là cờ "đang tương tác" của nơi gọi, ví dụ đang kéo.
 */
export function useUserInteraction(name: string, active: boolean, onInteraction: OnInteraction | undefined): void {
  const nameRef = useRef(name);
  useEffect(() => {
    if (name !== nameRef.current) {
      throw new Error(`Tên tương tác không được đổi giữa các lần render ('${nameRef.current}' -> '${name}').`);
    }
  }, [name]);

  const cbRef = useRef(onInteraction);
  useEffect(() => {
    cbRef.current = onInteraction;
  }, [onInteraction]);

  const prev = useRef<boolean | null>(null);
  const reported = useRef(false);
  useEffect(() => {
    const cb = cbRef.current;
    const before = prev.current;
    prev.current = active;
    if (!cb || before === active) return;
    if (active) {
      reported.current = true;
      cb({ name: nameRef.current, type: 'started' });
    } else if (before !== null) {
      reported.current = false;
      cb({ name: nameRef.current, type: 'ended' });
    }
  }, [active]);

  useEffect(() => {
    return () => {
      const cb = cbRef.current;
      if (cb && reported.current) cb({ name: nameRef.current, type: 'ended' });
      reported.current = false;
      // để lần mount lại (StrictMode chạy effect hai lần) coi như lần render đầu và báo lại "bắt đầu"
      prev.current = null;
    };
  }, []);
}

export interface ControlsState {
  /** ép hiện hoặc ép ẩn; undefined là để tự quyết */
  forceVisible?: boolean;
  /** quảng cáo chèn giữa đang bắt đầu */
  adStarting: boolean;
  ongoingInteractions: number;
  /** vừa được bật hiện (ví dụ lúc mount), tự tắt sau 5 giây nếu video đang chạy */
  recentlyShown: boolean;
  paused: boolean;
  ended: boolean;
  /** hết cả danh sách phát, không còn video tiếp theo */
  playbackEnded: boolean;
}

export const CONTROLS_HIDE_MS = 5000;

export function controlsVisible(s: ControlsState): boolean {
  if (s.forceVisible === true || s.forceVisible === false) return s.forceVisible;
  if (s.adStarting) return false;
  if (s.ongoingInteractions > 0 || s.recentlyShown) return true;
  if (s.paused) return s.ended ? s.playbackEnded : true;
  return false;
}
```

:::

## Đi qua code

- **`InteractionTracker`** là phần Set tách khỏi React, `handle()` trả về số tên sau sự kiện. Test không cần render.
- **`useInteractionCounter`** tạo một tracker cho mỗi component (khởi tạo lười trong ref), và cập nhật state bằng con số `handle()` trả về.
- **`useUserInteraction`** dùng một ref `prev` riêng thay cho `usePrevious`, cập nhật ngay trong effect của chính nó. Điều kiện báo giữ như bản gốc: lần đầu chỉ báo khi đang bật; về sau báo khi đổi.
- **Cleanup lúc unmount** đọc callback mới nhất từ ref (bản gốc đọc callback lúc mount), đặt `reported = false` và `prev = null`. Hai dòng cuối là phần sửa, giải thích ở dưới.
- **`controlsVisible`** là chuỗi luật của `useVideoPlayerDefaultControlsVisibility` thành hàm thuần.

## Tại sao không làm cách khác?

**Một cờ `isInteracting` chung, ai cũng bật tắt.** Hai nơi cùng bật, một nơi tắt, thanh điều khiển ẩn trong khi nơi kia vẫn đang kéo. Đây chính là lỗi mà Set theo tên tránh.

**Context giữ một mảng "ai đang giữ", thành phần tự push và splice.** Cùng ý tưởng, nhưng đẩy logic vào từng thành phần. Hook ở đây gói phần "chỉ báo khi đổi" và "dọn lúc unmount", nên mỗi thành phần chỉ cần một dòng với một cờ boolean mà nó vốn đã có.

**Hoãn bộ hẹn giờ ẩn mỗi khi có `pointermove` hay `keydown`.** Đủ cho chuột di chuyển, nhưng không đủ khi chuột đứng yên mà vẫn đang giữ (kéo chậm, giữ nút), hay khi menu mở và người dùng đang đọc. Tương tác ở đây là trạng thái, không phải sự kiện.

## Edge case và cạm bẫy

- **Effect chạy hai lần.** React 18 trở lên ở StrictMode (chế độ phát triển) gắn component, gỡ, rồi gắn lại, chạy cleanup và effect thêm một lần. Với bản gốc: lần đầu cờ đang bật, báo "bắt đầu"; cleanup báo "kết thúc"; lần gắn lại, `prev` (giá trị render trước) đã bằng cờ hiện tại và khác `null`, nên không báo "bắt đầu" lại. Kết quả là tương tác đang diễn ra bị mất khỏi Set. Tôi suy luận điều này từ code, chưa chạy bản gốc. Ở bản production (không có StrictMode) thì không xảy ra. Bản viết lại đặt `prev = null` trong cleanup, nên lần gắn lại được coi như lần đầu và báo lại. Demo chạy trong StrictMode: rê chuột vào video ngay khi trang vừa tải để thấy tương tác vẫn được đếm.
- **Callback lúc mount.** Cleanup của bản gốc giữ callback lấy lúc mount. Nếu callback đổi về sau (ví dụ bộ đếm được tạo lại khi trình phát đổi), "kết thúc" được báo cho bộ đếm cũ. Với `useCallback(..., [])` như ở đây thì callback không đổi, nên không sao trong thực tế.
- **Tên trùng giữa hai thành phần.** Hai thanh âm lượng (thanh nhỏ và thanh trong menu) dùng chung tên `video_volume_slider` sẽ chia nhau một ô trong Set: thanh này kết thúc là xoá luôn phần của thanh kia. Tên phải duy nhất trong một trình phát.
- **`happening` không bao giờ được báo bởi hook.** Kiểu này có trong bộ đếm (thêm tên như `started`) nhưng hook chỉ báo `started` và `ended`; tôi đoán nó dành cho nơi báo trực tiếp không qua hook.
- **Thả chuột ngoài phần tử.** Cờ "đang kéo" phải tắt khi thả ở bất cứ đâu, không chỉ trên thanh tua; demo nghe `pointerup` trên `window` trong lúc kéo. Thanh tua thật của Facebook dùng pointer capture, đọc trong [#191](/blogs/facebook-video-scrubber-drag).

## Dùng trong dự án

```tsx
import { controlsVisible, useInteractionCounter, useUserInteraction } from './interactionCounter';

function Player() {
  const { onInteraction, ongoingCount } = useInteractionCounter();
  const [hovering, setHovering] = useState(false);
  useUserInteraction('pointer', hovering, onInteraction);
  const visible = controlsVisible({ adStarting: false, ongoingInteractions: ongoingCount, recentlyShown: false, paused, ended, playbackEnded: ended });
  return (
    <div onPointerEnter={() => setHovering(true)} onPointerLeave={() => setHovering(false)}>
      <video ... />
      <Controls hidden={!visible}>
        <Scrubber onInteraction={onInteraction} />
        <SubtitleMenu onInteraction={onInteraction} />
      </Controls>
    </div>
  );
}

function SubtitleMenu({ onInteraction }) {
  const [open, setOpen] = useState(false);
  useUserInteraction('subtitle_menu', open, onInteraction);
  ...
}
```

Hợp với mọi giao diện "tự ẩn khi rảnh": thanh công cụ nổi của trình soạn thảo, overlay bản đồ, chế độ đọc toàn màn hình, thanh điều khiển của trình chiếu slide.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { InteractionTracker, controlsVisible } from './interactionCounter';

describe('interactionCounter', () => {
  it('Set theo tên: báo bắt đầu hai lần vẫn là một', () => {
    const t = new InteractionTracker();
    expect(t.handle({ name: 'scrubber', type: 'started' })).toBe(1);
    expect(t.handle({ name: 'scrubber', type: 'started' })).toBe(1);
    expect(t.handle({ name: 'volume', type: 'happening' })).toBe(2);
    expect(t.handle({ name: 'scrubber', type: 'ended' })).toBe(1);
    expect(t.handle({ name: 'không có', type: 'ended' })).toBe(1);
    expect(t.names()).toEqual(['volume']);
  });

  it('luật hiện thanh điều khiển', () => {
    const base = { adStarting: false, ongoingInteractions: 0, recentlyShown: false, paused: false, ended: false, playbackEnded: false };
    expect(controlsVisible(base)).toBe(false);
    expect(controlsVisible({ ...base, ongoingInteractions: 1 })).toBe(true);
    expect(controlsVisible({ ...base, ongoingInteractions: 1, adStarting: true })).toBe(false);
    expect(controlsVisible({ ...base, adStarting: true, forceVisible: true })).toBe(true);
    expect(controlsVisible({ ...base, paused: true })).toBe(true);
    expect(controlsVisible({ ...base, paused: true, ended: true, playbackEnded: false })).toBe(false);
    expect(controlsVisible({ ...base, paused: true, ended: true, playbackEnded: true })).toBe(true);
  });
});
```

:::

Phần hook (báo khi đổi, dọn lúc unmount, chạy lại trong StrictMode) cần một môi trường render như `@testing-library/react` với `renderHook`; bản phác ở trên chỉ kiểm phần thuần.

## So với thư viện và chuẩn web

- **Media Chrome, Video.js, Plyr.** Các trình phát mã nguồn mở đều có "tự ẩn khi không hoạt động" (Video.js gọi là `userActive`). Phần lớn dựa trên sự kiện chuột và bàn phím cộng một bộ hẹn giờ, kèm vài cờ riêng cho lúc kéo thanh tua; không có cơ chế đếm theo tên chung cho mọi thành phần.
- **`:focus-within` và `:hover` trong CSS.** Giữ được thanh điều khiển khi chuột ở trên hay khi một nút có focus, không cần JavaScript. Không xử lý được "menu đang mở nhưng chuột đã ra ngoài" hay "đang kéo nhưng con trỏ đã trượt khỏi thanh".
- **Pointer Events với `setPointerCapture`.** Cách chuẩn để biết lúc nào kéo kết thúc, kể cả khi thả ngoài phần tử.
- Trong series: [#191 thanh tua video kéo được](/blogs/facebook-video-scrubber-drag), [#113 video nào được tự phát](/blogs/facebook-video-autoplay-rules), [#13 Pressable tự viết](/blogs/facebook-pressable).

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
- **#208 Đếm tương tác người dùng với video** (bài này)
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




