---
title: 'Học từ Facebook #108: Nhiều video trên một trang, chỉ một tiếng'
description: 'CometAudioManager của Facebook: mỗi lần tắt tiếng đều ghi lý do, lý do có độ ưu tiên, video tự phát không được giành tiếng của video người dùng chọn, bộ điều phối chỉ trả lại tiếng cho những gì chính nó đã tắt, và lựa chọn có tiếng hay không được nhớ cho video sau.'
date: '2026-12-13T09:04'
series: facebook
seriesOrder: 108
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-audio-manager.png
tags: ['facebook', 'video', 'audio', 'react', 'state-management']
---

Bảng tin có video tự phát khi cuộn tới, Reels chạy liền mạch, một video được "ghim" ở góc khi bạn cuộn đi, quảng cáo chèn giữa video, livestream trong một tab khác của cùng trang. Nếu mỗi trình phát tự quyết định có tiếng hay không, người dùng sẽ nghe hai tiếng chồng nhau, hoặc tệ hơn: bấm bật tiếng một video thì video khác tự tắt tiếng mà không ai bấm.

Facebook giải chuyện này bằng một bộ điều phối âm thanh dùng chung cho cả trang, `CometAudioManager`. Không có thuật toán phức tạp: chỉ là vài luật rõ ràng về **ai được giành tiếng** và **ai được trả lại tiếng**, cộng với một chi tiết quan trọng: mọi lần tắt hay bật tiếng đều đi kèm **lý do**.

> [!TIP]
> **Tóm tắt**
> - Mỗi lệnh `setMuted(muted, reason)` mang theo lý do: `user_initiated`, `autoplay_initiated`, `audio_manager_initiated`, `loop_initiated`… Mỗi trình phát nhớ lý do của lần tắt/bật tiếng và lần play gần nhất.
> - Tại một thời điểm chỉ một video (hoặc một **nhóm**: video và quảng cáo chèn của nó) được phát ra tiếng. Video mới có tiếng **do người dùng** thì giành tiếng, mọi video khác bị tắt. Video có tiếng do **tự phát** thì tự tắt tiếng chính nó.
> - Bộ điều phối chỉ bật lại tiếng cho video **mà chính nó đã tắt** (lý do `audio_manager_initiated`), và chỉ khi video đó đang dừng. Không bao giờ bật lại thứ người dùng tự tắt.
> - Lựa chọn "muốn nghe tiếng" và âm lượng của người dùng được nhớ ở một scope chung; video xuất hiện sau khởi động theo đó. Các lệnh dồn lại trong một lượt được sắp theo độ ưu tiên của lý do, mỗi video chỉ nhận lệnh đầu tiên.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/audio-arbiter" title="Demo audio-arbiter" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/audio-arbiter" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/audioArbiter.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/audioArbiter.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### `CometAudioManager.react` (bundle `2.js`)

Một Provider React đặt ở gốc trang. Mỗi trình phát video đăng ký vào đó một "audio unit": `symbol` (định danh), `groupID`, trạng thái `muted`, `paused`, `volume`, hai lý do gần nhất `lastMuteReason` và `lastPlayReason`, và một `controller` có `setMuted(muted, reason)` và `setVolume(v)`. Mỗi khi trạng thái của trình phát đổi, nó báo lên manager, và manager chạy một chuỗi bước cố định.

Bảng lý do có thứ tự ưu tiên (số nhỏ đứng trước):

```js
const REASON_PRIORITY = new Map([
  ['user_initiated', 0],
  ['tahoe_transition_phase_initiated', 1],          // chuyển sang trình phát toàn màn hình
  ['watch_and_scroll_transition_phase_initiated', 2], // chuyển sang trình phát nổi khi cuộn
  ['audio_manager_initiated', 3],
  ['warning_screen_cover', 4],                       // màn che nội dung nhạy cảm
  ['autoplay_initiated', 5],
  ['raid_initiated', 6],
  ['loop_initiated', 7],
  ['product_initiated', 8],
  ['commercial_break', 9],                           // quảng cáo chèn giữa video
  ['other_user_initiated', 10],
]);
```

Các bước (nhiều bước có vài biến thể, chọn bằng gatekeeper, tức là cờ thử nghiệm phía server):

1. **Cập nhật bản ghi** của unit; nhận cập nhật từ unit chưa đăng ký thì báo `recoverableViolation`, không ném lỗi.
2. **Ai đang phát ra tiếng** (`updateCurrentPlayingAudio`, hoặc bản theo nhóm).
3. **Ghi nhớ lựa chọn** vào scope chung (`updateAudioContext`).
4. **Trả lại tiếng** cho video bị manager tắt (`unmuteAudiosMutedByAudioManager`), hoặc **đồng bộ âm lượng** sang mọi video khác.
5. **Thực thi hàng đợi lệnh** (`consumeAndExecuteAudioActions`).

### `CometAudioManagerUtils` (cùng bundle)

Bước 2, đọc lại cho dễ hiểu:

```js
function updateCurrentPlayingAudio(unit, units, audible /* Set symbol đang có tiếng */) {
  const { symbol, muted, paused, lastMuteReason, lastPlayReason } = unit;
  if (!muted && !paused && !audible.has(symbol)) {
    if (audible.size > 0) {
      if (lastMuteReason === 'user_initiated' || lastPlayReason === 'user_initiated') {
        audible.forEach((s) => {
          units.get(s)?.controller.setMuted(true, 'audio_manager_initiated');
          audible.delete(s);
        });
        audible.add(symbol);
      } else {
        unit.controller.setMuted(true, 'audio_manager_initiated');   // tự phát: tự tắt tiếng mình
      }
    } else audible.add(symbol);
  } else if (audible.has(symbol) && (muted || paused)) {
    audible.delete(symbol);
  }
}
```

Luật nằm gọn trong một nhánh `if`: **có tiếng nhờ người dùng thì thắng, có tiếng nhờ máy thì nhường**. Có một biến thể sau gatekeeper khác, `updateCurrentPlayingAudioIgnoreLastReason`, bỏ qua lý do: video nào có tiếng sau cùng thì thắng. Có lẽ là nhánh thử nghiệm A/B để so hai cách.

Bản theo nhóm (`updateCurrentPlayingAudioGroup`) làm cùng việc nhưng đơn vị là `groupID`, và thay vì tắt tiếng từng unit thì gọi `setAllowSound(false)` cho cả nhóm. Một video và quảng cáo chèn giữa nó là một nhóm: khi quảng cáo chạy, video chính dừng, tiếng chuyển từ unit này sang unit kia **trong cùng nhóm** mà không bị coi là "video khác giành tiếng".

Bước 3, scope chung:

```js
function updateAudioContext({ audioLocalScope: scope, lastMuteReason, muted, previousVolume, volume }, audible) {
  if (!scope) return;
  if (lastMuteReason === 'user_initiated') {
    if (muted && audible.size === 0 && !scope.muted) scope.setMuted(true);   // người dùng muốn im lặng
    else if (!muted && scope.muted) scope.setMuted(false);                   // người dùng muốn nghe
  }
  if (previousVolume !== null && previousVolume !== volume) scope.setVolume(volume);
}
```

Chỉ thao tác **của người dùng** mới đổi lựa chọn đã nhớ. Một video tự tắt tiếng vì bị nhường không làm cả trang "chuyển sang im lặng". Và người dùng tắt tiếng video này trong khi còn video khác đang có tiếng thì cũng không tính (`audible.size === 0`).

Bước 4, trả lại tiếng:

```js
function unmuteAudiosMutedByAudioManager({ controller, lastMuteReason, muted, paused }) {
  if (paused && muted && lastMuteReason === 'audio_manager_initiated') controller.setMuted(false, 'audio_manager_initiated');
}
```

Video A đang có tiếng, người dùng bật tiếng video B, A bị manager tắt tiếng. Sau đó A dừng (cuộn khỏi màn hình). Lúc này manager bật lại tiếng cho A, để lần sau người dùng quay lại bấm play, A có tiếng như trước. Nhưng nếu người dùng **tự** tắt tiếng A, lý do là `user_initiated` và manager không động vào. Lý do chính là "chữ ký" cho biết ai chịu trách nhiệm về trạng thái hiện tại.

Bước 5, hàng đợi lệnh: các bước trước không gọi `setVolume` trực tiếp mà đẩy lệnh `{ audioSymbol, type, newVolume, reason }` vào mảng. Cuối lượt:

```js
function consumeAndExecuteAudioActions(priority, actions) {
  actions.sort((a, b) => (priority.get(a.reason) || 0) - (priority.get(b.reason) || 0));
  const done = new Set();
  for (const a of actions) {
    if (!done.has(a.audioSymbol)) { execute(a); done.add(a.audioSymbol); }
  }
  actions.length = 0;
}
```

Hai lệnh mâu thuẫn cho cùng một video trong một lượt (ví dụ người dùng chỉnh âm lượng, đồng thời manager đồng bộ âm lượng từ video khác): lệnh có lý do ưu tiên cao hơn chạy, lệnh kia bị bỏ.

Ngoài ra, video mới đăng ký mà chưa từng có lý do nào (`lastMuteReason` rỗng) thì lấy âm lượng và trạng thái tắt tiếng **từ scope** (`persistMutedAndVolumeStateForLocalAudioScope`), và khi scope chuyển sang "có tiếng", chỉ những video **đang dừng** được bật tiếng: bật tiếng chung không làm một video đang chạy ở đâu đó bỗng kêu lên.

### `AudioContextSingleton` (bundle `220.js`)

Phần âm thanh tổng hợp (hiệu ứng, phân tích âm lượng) dùng chung một `AudioContext` cho cả trang, tạo lại nếu đã bị đóng, kèm cảnh báo:

```js
get() {
  if (ctx == null) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'closed') { FBLogger('project').warn('AudioContext Singleton has been closed'); ctx = new Ctor(); }
  return ctx;
}
```

Trình duyệt giới hạn số `AudioContext` mỗi trang (Chrome từng giới hạn 6), và mỗi context giữ một luồng âm thanh hệ thống. Một context dùng chung là cách đúng.

```mermaid
flowchart TD
  A[trình phát báo trạng thái mới] --> B{đang có tiếng và chưa có trong tập?}
  B -- không --> C{đang trong tập mà đã tắt tiếng hay dừng?}
  C -- có --> D[bỏ khỏi tập]
  B -- có --> E{tập đang rỗng?}
  E -- có --> F[thêm vào tập]
  E -- không --> G{lý do gần nhất là người dùng?}
  G -- có --> H[tắt tiếng mọi video trong tập, lý do audio_manager]
  H --> F
  G -- không --> I[tự tắt tiếng chính nó, lý do audio_manager]
  D --> J[ghi nhớ lựa chọn nếu do người dùng]
  F --> J
  I --> J
  J --> K[video dừng mà bị manager tắt tiếng: trả lại tiếng]
  K --> L[sắp lệnh theo ưu tiên lý do, mỗi video một lệnh]
```

## Bên trong: tại sao cần lý do

Không có lý do, bộ điều phối chỉ thấy "video A đang tắt tiếng". Nó không biết nên bật lại hay không. Có ba cách trạng thái đó xảy ra, và mỗi cách cần một phản ứng khác:

| A tắt tiếng vì | Khi A dừng rồi chạy lại | Khi người dùng bật tiếng video khác |
|---|---|---|
| người dùng bấm tắt | giữ tắt | không liên quan |
| manager tắt để nhường B | trả lại tiếng | không liên quan |
| tự phát, khởi động không tiếng | theo lựa chọn đã nhớ | không liên quan |

Đây là cùng một ý tưởng với "ai sở hữu trạng thái" trong state management: thay vì một boolean, lưu thêm **nguồn gốc** của giá trị, và chỉ cho phép nguồn đã đặt giá trị đó được gỡ nó. Bạn sẽ gặp lại nó ở nhiều nơi: chế độ tối do hệ thống hay do người dùng chọn, focus do bàn phím hay do chuột (`:focus-visible`), cuộn do người dùng hay do code (chỉ tự cuộn xuống khi người dùng chưa tự cuộn lên).

Thứ hai, chính sách autoplay của trình duyệt: video chỉ được tự phát **có tiếng** nếu người dùng đã tương tác với trang (hoặc trang có điểm "media engagement" cao). Vì vậy video tự phát gần như luôn khởi động không tiếng, và bộ điều phối phải biết lựa chọn của người dùng để quyết định video tiếp theo có được thử bật tiếng không.

## Viết lại

`src/lib/audioArbiter.ts` gom các bước trên vào một class, không phụ thuộc React, có hàng đợi cho cập nhật lồng nhau:

```ts title=src/lib/audioArbiter.ts
export class AudioArbiter {
  private units = new Map<string, Unit>();
  private audibleGroups = new Set<string>();
  private actions: Action[] = [];
  private queue: AudioUnitState[] = [];
  private running = false;
  private readonly opts: Required<ArbiterOptions>;
  scope = { muted: true, volume: 1 };

  /** Video báo trạng thái mới. Gọi lồng nhau (controller gọi lại update) được xếp hàng, không đệ quy. */
  update(state: AudioUnitState) {
    this.queue.push(state);
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) this.process(this.queue.shift()!);
    } finally {
      this.running = false;
    }
    this.emit();
  }

  private process(next: AudioUnitState) {
    const unit = this.units.get(next.id);
    if (!unit) return;
    const prev = unit.state;
    unit.state = next;
    this.arbitrate(next);
    this.rememberScope(prev, next);
    if (this.opts.restoreOnPause) this.restoreIfPaused(next);
    this.flushActions();
  }
}
```

Luật giành tiếng, theo nhóm:

```ts title=src/lib/audioArbiter.ts
private arbitrate(s: AudioUnitState) {
  const audible = !s.muted && !s.paused;
  const g = s.groupId;
  if (audible && !this.audibleGroups.has(g)) {
    if (this.audibleGroups.size === 0) {
      this.audibleGroups.add(g);
      return;
    }
    const byUser = s.lastMuteReason === 'user_initiated' || s.lastPlayReason === 'user_initiated';
    if (byUser) {
      for (const other of this.audibleGroups) {
        for (const u of this.units.values()) {
          if (u.state.groupId === other && !u.state.muted) {
            this.actions.push({ type: 'mute', id: u.state.id, muted: true, reason: 'audio_manager_initiated' });
          }
        }
      }
      this.audibleGroups.clear();
      this.audibleGroups.add(g);
    } else {
      this.actions.push({ type: 'mute', id: s.id, muted: true, reason: 'audio_manager_initiated' });
    }
  } else if (!audible && this.audibleGroups.has(g)) {
    const stillAudible = [...this.units.values()].some((u) => u.state.groupId === g && !u.state.muted && !u.state.paused);
    if (!stillAudible) this.audibleGroups.delete(g);
  }
}
```

::: spoiler Nhớ lựa chọn, trả lại tiếng, thực thi lệnh

```ts title=src/lib/audioArbiter.ts
/** Chỉ thao tác của người dùng mới đổi scope. */
private rememberScope(prev: AudioUnitState, s: AudioUnitState) {
  if (!this.opts.rememberChoice) return;
  if (s.lastMuteReason === 'user_initiated' && prev.muted !== s.muted) {
    if (s.muted && this.audibleGroups.size === 0 && !this.scope.muted) this.scope.muted = true;
    else if (!s.muted && this.scope.muted) this.scope.muted = false;
  }
  if (prev.volume !== s.volume && this.scope.volume !== s.volume) {
    this.scope.volume = s.volume;
    for (const u of this.units.values()) {
      if (u.state.id !== s.id && u.state.volume !== s.volume) {
        this.actions.push({ type: 'volume', id: u.state.id, volume: s.volume, reason: 'audio_manager_initiated' });
      }
    }
  }
}

/** Video bị bộ điều phối tắt tiếng, giờ đang dừng: trả lại tiếng để lần play sau có tiếng. */
private restoreIfPaused(s: AudioUnitState) {
  if (s.paused && s.muted && s.lastMuteReason === 'audio_manager_initiated') {
    this.actions.push({ type: 'mute', id: s.id, muted: false, reason: 'audio_manager_initiated' });
  }
}

/** Sắp theo ưu tiên lý do, mỗi video (theo loại lệnh) chỉ nhận lệnh đầu tiên. */
private flushActions() {
  if (!this.actions.length) return;
  const list = this.actions.splice(0).sort((a, b) => REASON_PRIORITY[a.reason] - REASON_PRIORITY[b.reason]);
  const seen = new Set<string>();
  for (const a of list) {
    const key = `${a.type}:${a.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const u = this.units.get(a.id);
    if (!u) continue;
    if (a.type === 'mute') u.controller.setMuted(a.muted, a.reason);
    else u.controller.setVolume(a.volume);
  }
}
```

:::

## Đi qua code

- **Hàng đợi `update`.** `controller.setMuted` của trình phát thường báo trạng thái mới ngược lên `update`. Bản gốc gọi `setMuted` của video khác ngay trong vòng `forEach` của tập đang có tiếng; nếu trình phát báo lại một cách đồng bộ thì manager bị gọi lồng trong lúc đang duyệt tập. Bản viết lại xếp cập nhật lồng nhau vào hàng và xử lý tuần tự, nên mỗi lượt thấy trạng thái nhất quán.
- **Mọi lệnh đi qua `actions`**, kể cả lệnh tắt tiếng (bản gốc chỉ xếp hàng lệnh âm lượng). Khoá khử trùng là `loại:id`, nên một lượt có thể vừa đổi âm lượng vừa đổi tắt tiếng cho cùng một video.
- `initialMuted()` cho trình phát mới biết nên khởi động có tiếng hay không, tương đương việc unit mới lấy trạng thái từ scope.
- Demo dùng **Web Audio thật** (tuỳ chọn): mỗi video là một nốt nhạc phát qua `getAudioContext()` dùng chung, `gain` bằng 0 khi tắt tiếng hay dừng. Tắt bộ điều phối rồi bật tiếng hai video là nghe hai nốt chồng nhau.

**Khác bản gốc:** một class thay vì Provider với nhiều ref và gatekeeper; chỉ có biến thể theo nhóm; bỏ các lý do chỉ có nghĩa trong sản phẩm của Facebook (chuyển trình phát, màn che cảnh báo, raid).

## Tại sao không làm cách khác?

- **"Video có tiếng sau cùng thì thắng".** Đơn giản, và Facebook cũng thử (biến thể bỏ qua lý do). Nhưng một video tự phát cuộn vào màn hình sẽ cướp tiếng của video người dùng đang nghe.
- **Mỗi trình phát tự lắng nghe sự kiện `play` của trình phát khác.** Không có nơi nào giữ lựa chọn của người dùng, và không phân biệt được ai đã tắt tiếng ai.
- **Một boolean `muted` toàn cục.** Không biểu diễn được "người dùng muốn nghe, nhưng video này đang nhường tiếng cho video kia".
- **Dùng thuộc tính `muted` của `<video>` làm nguồn sự thật.** Trình duyệt có thể tự tắt tiếng (chính sách autoplay), và `volumechange` không cho biết lý do.

## Edge case và cạm bẫy

- **Video và quảng cáo chèn** phải cùng nhóm, nếu không quảng cáo (tự phát, `commercial_break`) sẽ tự tắt tiếng vì video chính "đang có tiếng" trong tích tắc chuyển giao.
- **Gỡ đăng ký** phải xoá unit khỏi tập đang có tiếng; nếu không, tập không bao giờ rỗng và mọi video tự phát sau đó đều tự tắt tiếng. Bản gốc xoá nhóm khỏi các map khi nhóm không còn unit nào.
- **Chính sách autoplay:** bật tiếng bằng code (`video.muted = false`) khi người dùng chưa tương tác có thể làm trình duyệt dừng video. Chỉ đổi scope sang "có tiếng" từ một cử chỉ thật của người dùng.
- **Picture-in-Picture và tab ẩn:** video trong cửa sổ PiP vẫn có tiếng khi trang bị ẩn; tính nó vào tập đang có tiếng như mọi video khác.
- **`AudioContext` bị `suspended`** cho tới khi có cử chỉ người dùng; gọi `ctx.resume()` trong handler click (demo làm vậy ở nút "Nghe tiếng thật").

## Dùng trong dự án

Bọc `<video>` vào bộ điều phối:

```tsx
function useArbitratedVideo(arbiter: AudioArbiter, id: string, groupId = id) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current!;
    let state: AudioUnitState = { id, groupId, muted: arbiter.initialMuted(), paused: true, volume: arbiter.scope.volume, lastMuteReason: null, lastPlayReason: null };
    v.muted = state.muted;
    const reg = arbiter.register(state, {
      setMuted: (m, r) => { state = { ...state, muted: m, lastMuteReason: r }; v.muted = m; arbiter.update(state); },
      setVolume: (vol) => { state = { ...state, volume: vol }; v.volume = vol; arbiter.update(state); },
    });
    const report = (patch: Partial<AudioUnitState>) => { state = { ...state, ...patch }; arbiter.update(state); };
    const onPlay = () => report({ paused: false, lastPlayReason: navigator.userActivation?.isActive ? 'user_initiated' : 'autoplay_initiated' });
    const onPause = () => report({ paused: true });
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    return () => { v.removeEventListener('play', onPlay); v.removeEventListener('pause', onPause); reg.dispose(); };
  }, [arbiter, id, groupId]);
  return ref;
}
```

`navigator.userActivation.isActive` cho biết sự kiện có xảy ra ngay sau một cử chỉ của người dùng hay không, một cách khá tốt để đoán lý do khi không tự điều khiển được nút play. Nút tắt tiếng của bạn thì gọi `report({ muted, lastMuteReason: 'user_initiated' })`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { AudioArbiter, type AudioUnitState, type Reason } from './audioArbiter';

function setup() {
  const a = new AudioArbiter();
  const st: Record<string, AudioUnitState> = {};
  const add = (id: string, groupId = 'g' + id) => {
    st[id] = { id, groupId, muted: a.initialMuted(), paused: true, volume: 1, lastMuteReason: null, lastPlayReason: null };
    a.register(st[id], {
      setMuted: (m: boolean, r: Reason) => { st[id] = { ...st[id], muted: m, lastMuteReason: r }; a.update(st[id]); },
      setVolume: (v: number) => { st[id] = { ...st[id], volume: v }; a.update(st[id]); },
    });
  };
  const act = (id: string, p: Partial<AudioUnitState>) => { st[id] = { ...st[id], ...p }; a.update(st[id]); };
  return { a, st, add, act };
}

describe('AudioArbiter', () => {
  it('tự phát không giành tiếng, người dùng thì giành', () => {
    const { st, add, act } = setup();
    add('A'); add('B');
    act('A', { paused: false, muted: false, lastMuteReason: 'user_initiated' });
    act('B', { paused: false, muted: false, lastPlayReason: 'autoplay_initiated' });
    expect([st.A.muted, st.B.muted]).toEqual([false, true]);
    act('B', { muted: false, lastMuteReason: 'user_initiated' });
    expect([st.A.muted, st.B.muted]).toEqual([true, false]);
    expect(st.A.lastMuteReason).toBe('audio_manager_initiated');
  });

  it('chỉ trả lại tiếng mình đã tắt', () => {
    const { st, add, act } = setup();
    add('A'); add('B');
    act('A', { paused: false, muted: false, lastMuteReason: 'user_initiated' });
    act('B', { paused: false, muted: false, lastMuteReason: 'user_initiated' });
    act('A', { paused: true });
    expect(st.A.muted).toBe(false);                 // bị manager tắt, dừng rồi thì được trả
    act('B', { muted: true, lastMuteReason: 'user_initiated' });
    act('B', { paused: true });
    expect(st.B.muted).toBe(true);                  // người dùng tự tắt thì giữ nguyên
  });

  it('nhớ lựa chọn cho video sau', () => {
    const { a, st, add, act } = setup();
    add('A');
    act('A', { paused: false, muted: false, lastMuteReason: 'user_initiated' });
    add('C');
    expect(st.C.muted).toBe(false);
    expect(a.scope.muted).toBe(false);
  });

  it('cùng nhóm không giành tiếng của nhau', () => {
    const { st, add, act } = setup();
    add('V', 'g1'); add('Ad', 'g1');
    act('V', { paused: false, muted: false, lastMuteReason: 'user_initiated' });
    act('Ad', { paused: false, muted: false, lastPlayReason: 'autoplay_initiated' });
    expect(st.Ad.muted).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Media Session API** (`navigator.mediaSession`): cho hệ điều hành biết media nào đang phát để hiện nút điều khiển; không điều phối giữa các phần tử trong trang.
- **Chính sách autoplay** của Chrome, Safari, Firefox: chỉ cho tự phát có tiếng sau tương tác; `navigator.getAutoplayPolicy()` (Firefox, đang được đề xuất cho các trình duyệt khác) cho biết trước có được không.
- **`navigator.audioSession`** (Safari): khai báo loại âm thanh của trang (`playback`, `transient`, `ambient`) để hệ điều hành biết có nên ngắt nhạc nền.
- **Trình phát như Video.js, Plyr**: quản lý một trình phát; điều phối nhiều trình phát là việc của ứng dụng.
- **Instagram, TikTok trên web** dùng quy tắc tương tự: lựa chọn bật tiếng được nhớ khi cuộn sang video tiếp theo.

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
- **#108 Nhiều video, một tiếng: tắt tiếng có lý do** (bài này)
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




