---
title: 'Học từ Facebook #113: video nào được tự phát? Chuỗi luật nhỏ và một phép so sánh có vùng hoà'
description: 'Mỗi video trên bảng tin tự chạy một chuỗi luật ngắn (luật đầu tiên lên tiếng thắng) để ra ALLOW, PAUSE hay IGNORE. Một manager gom các video ALLOW và chọn đúng một video gần tâm màn hình nhất. Phép so sánh của nó có vùng hoà nên không bắc cầu: đổi thứ tự đầu vào là đổi video được phát.'
date: '2026-12-13T10:30'
series: facebook
seriesOrder: 113
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-autoplay.png
tags: ['facebook', 'video', 'autoplay', 'architecture', 'algorithm']
---

Cuộn bảng tin Facebook, video nào ở giữa màn hình thì tự chạy (không tiếng), cuộn qua thì dừng, video kế tiếp chạy thay. Bấm dừng một video thì cuộn đi cuộn lại nó cũng không tự chạy nữa. Bật tiếng một video thì nó được để yên dù đã cuộn qua một nửa. Mạng chậm thì không video nào tự chạy.

Hành vi đó không nằm trong một hàm `if` khổng lồ. Facebook tách thành hai tầng rõ ràng: **mỗi video tự quyết** mình có được tự phát không, bằng một chuỗi luật nhỏ; rồi **một manager chọn một** video trong số những video được phép. Bài [#108](/blogs/facebook-audio-manager-one-sound) đã nói về chuyện "nhiều video, một tiếng"; bài này là nửa còn lại: "nhiều video, một cái chạy".

> [!TIP]
> **Tóm tắt**
> - Một **luật** là hàm thuần nhận trạng thái video, trả `SKIP` (không ý kiến), `ALLOW`, `PAUSE` hoặc `IGNORE` (đừng đụng vào, người dùng đang điều khiển). `AutoplayRulesEngine` chạy lần lượt, **luật đầu tiên không trả `SKIP` thắng**; không luật nào lên tiếng thì dùng giá trị mặc định.
> - Mỗi bề mặt có một **bộ luật** riêng (`basic`, `default_feed`, `gif`, `watch_feed`, `watch_live_tab`…): cùng các viên gạch, khác thứ tự và tham số. Thứ tự là chính sách.
> - `VideoAutoplayManagerX` gom các video `ALLOW` trong cùng một scope, xếp theo khoảng cách tới tâm màn hình, rồi phát video đầu, dừng video cũ (chỉ khi video cũ vẫn `ALLOW` và đang chạy). Chạy lại khi cuộn, throttle 200 ms và 750 ms.
> - Phép so sánh có **vùng hoà**: hai video lệch nhau không quá nửa chiều cao ×1,05 được coi là ngang nhau, xét tiếp phần trăm hiển thị rồi tọa độ x. Vùng hoà làm phép so sánh **không bắc cầu**: A hoà B, B hoà C nhưng A gần hơn C. `Array.prototype.sort` với phép so sánh như vậy cho kết quả phụ thuộc thứ tự đầu vào.
> - Bản viết lại: tính cho mỗi video một **điểm cố định** (khoảng cách làm tròn theo nửa chiều cao, rồi phần trăm hiển thị, rồi x), so sánh theo thứ tự từ điển. Vẫn có vùng hoà, nhưng luôn bắc cầu.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/video-autoplay-rules" title="Demo video-autoplay-rules" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/video-autoplay-rules" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/autoplayRules.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/autoplayRules.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### Các luật (bundle `2.js`)

Mỗi luật là một module riêng, tên nói đúng việc nó làm:

| Luật | Trả về khi | Ý nghĩa |
| --- | --- | --- |
| `IgnoreOnFrozen` | video đang "đóng băng" (chuyển sang trình phát khác) | đừng đụng vào |
| `PauseOnInvisible(0.5)` | hiển thị dưới 50% | dừng |
| `PauseOnMutedInvisible(p)` | tắt tiếng **và** hiển thị dưới p | dừng (có tiếng thì để yên) |
| `PauseOnHiddenSubtree` | cây con chứa video bị ẩn (tab khác, dialog che) | dừng |
| `PauseOnMutedBackgrounded` | tab chạy nền và đang tắt tiếng | dừng |
| `PauseOnAdInvisible`, `PauseOnAdMutedBackgrounded` | như trên, riêng cho quảng cáo | dừng |
| `IgnoreOnUnmute` | người dùng đã bật tiếng và video đang chạy | đừng đụng vào |
| `IgnoreOnUserPaused` | lần dừng gần nhất do người dùng | đừng tự phát lại |
| `IgnoreOnUserPlay` | người dùng tự bấm phát, có tiếng | đừng dừng giùm |
| `IgnoreOnEnded` / `IgnoreOnBroadcastEnded` | đã phát hết / buổi live đã kết thúc | đừng phát lại |
| `IgnoreOnLowBandwidth` | băng thông ước lượng dưới ngưỡng (mặc định 250.000 bit/s, chỉnh qua thử nghiệm) | không tự phát |

Ngưỡng hiển thị mặc định `DEFAULT_VIEWABILITY_PERCENTAGE_FOR_PAUSE` là 0,5. Các trường như "lần dừng gần nhất do ai" chính là lý do (`user_initiated`, `autoplay_initiated`…) mà bài [#108](/blogs/facebook-audio-manager-one-sound) đã nói: mỗi lệnh play/pause mang theo lý do, và trạng thái video nhớ lý do của lần gần nhất.

### `AutoplayRulesEngine` (bundle `15.js`)

```js
evaluate(state) {
  let result = getDefault();
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i](state);
    if (r !== 'SKIP') { result = r; this.lastWinningRule = i; break; }
  }
  return result;
}
```

Engine còn giữ chỉ số luật vừa thắng (`getIndexOfLastWinningRule`), để công cụ debug trả lời câu hỏi muôn thuở "sao video này không chạy?".

### `VideoPlayerAutoplayRulesProvider`: thứ tự là chính sách

Chín bộ luật, lấy theo tên bề mặt (`provideAutoplayRules('default_feed')`); tên lạ thì ném lỗi không phục hồi được. Một vài bộ, viết gọn:

```js
basic:          [Frozen, AdInvisible, Invisible(0.5), AdMutedBackgrounded, HiddenSubtree, Unmute, UserPaused, UserPlay, Ended]
default_feed:   [Frozen, AdInvisible, Invisible(0.5), LowBandwidth, MutedBackgrounded, HiddenSubtree, Unmute, UserPaused, UserPlay, Ended]
watch_feed:     [Frozen, AdInvisible, AdMutedBackgrounded, HiddenSubtree, Invisible(0.5), LowBandwidth, UserPaused, gate ? BroadcastEnded : Ended]
watch_live_tab: [Frozen, AdInvisible, gate ? MutedInvisible(0.01) : Invisible(0.5), AdMutedBackgrounded, HiddenSubtree, Unmute, UserPaused, UserPlay, Ended]
wns:            [Frozen, AdInvisible, Invisible(0.5), HiddenSubtree, UserPaused, Ended]
work_knowledge: [Frozen, HiddenSubtree, Unmute, UserPaused, UserPlay, Ended]
```

Đọc bảng này là đọc được chính sách sản phẩm. `work_knowledge` (Workplace) không có luật hiển thị: video không bị dừng khi cuộn qua. `watch_live_tab` sau một gate dùng `MutedInvisible(0.01)`: buổi live đang có tiếng thì cuộn đi vẫn chạy (như nghe radio), chỉ video tắt tiếng mới dừng khi gần như khuất hẳn. `watch_feed` không có `Unmute` và `UserPlay`. Một số bộ chọn luật theo gate lúc module được nạp, ví dụ `BroadcastEnded` thay cho `Ended`.

Thứ tự quan trọng vì `PAUSE` và `IGNORE` có hậu quả khác nhau: `PAUSE` làm video dừng, `IGNORE` để nguyên trạng thái đang có. Trong `default_feed`, `Invisible` đứng **trước** `Unmute`: một video người dùng đã bật tiếng, khi cuộn khuất quá nửa, vẫn bị dừng. `LowBandwidth` đứng **sau** `Invisible`: mạng chậm thì video đang chạy được để yên (`IGNORE`) chừng nào còn thấy, nhưng cuộn khuất thì vẫn dừng. Đổi chỗ hai luật là đổi hành vi.

### `VideoAutoplayManagerX.react`: chọn đúng một

Mỗi video báo cho manager quyết định của nó và thông tin hiển thị (`positionToViewport`, `visiblePercentage`). Manager, sau mỗi lần có thay đổi (throttle bằng `CometThrottle` 200 ms và 750 ms):

1. Lấy các video trong cùng `autoplayScopeID` có quyết định `ALLOW`.
2. Xếp chúng bằng phép so sánh dưới đây, với tâm là `innerHeight / 2`.
3. Đi xuống danh sách, **bỏ qua** những video mà `shouldSkipBestAutoplayVideo` nói "không có gì mới" (xem phần sau), lấy video đầu tiên còn lại.
4. Cho phép một hàm `customAutoplaySelectionFunc` ghi đè lựa chọn.
5. Nếu khác video đang chọn: dừng video cũ bằng `pause('autoplay_initiated')` (chỉ khi video cũ vẫn `ALLOW` và chưa dừng), phát video mới, ghi log sự kiện.

Bước 5 có một chi tiết lịch sự: manager không dừng video mà các luật đã xếp vào `IGNORE`. Nếu người dùng đã bật tiếng video cũ, manager không động vào nó.

Phép so sánh (đặt lại tên):

```js
candidates.sort((a, b) => {
  const da = Math.floor(distanceToCenter(a, center));
  const db = Math.floor(distanceToCenter(b, center));
  const tie = Math.abs(da - db) <= Math.max(a.rect.height, b.rect.height) / 2 * 1.05;
  if (!tie) { if (da < db) return -1; if (da > db) return 1; }
  if (Math.abs(a.visible - b.visible) > 0.01) return a.visible > b.visible ? -1 : 1;
  return b.rect.x - a.rect.x;
});
```

Và hàm bỏ qua:

```js
function shouldSkipBestAutoplayVideo(best, currentSymbol, count) {
  return best != null
    && best.symbol !== currentSymbol
    && best.previousDecision === best.currentDecision
    && DOMRectIsEqual(best.previousViewability?.positionToViewport, best.viewability.positionToViewport)
    && !(currentSymbol == null && count === 1 && best.previousViewability?.visiblePercentage !== best.viewability.visiblePercentage);
}
```

Nghĩa là: một ứng viên không phải video đang phát, mà quyết định không đổi và vị trí không đổi kể từ lần trước, thì không có lý do mới để chuyển sang nó. Video đang phát không bao giờ bị bỏ qua, nên vòng lặp dừng muộn nhất ở nó. Ngoại lệ: chưa có video nào đang phát, chỉ có một ứng viên và phần trăm hiển thị của nó vừa đổi.

## Bên trong: vùng hoà và phép so sánh không bắc cầu

Vùng hoà có lý do rất thực tế. Khi hai video gần tâm như nhau (ví dụ hai video ngắn đặt cạnh nhau, hay một video đang rời đi và một video đang vào), một vài pixel cuộn sẽ làm thứ tự đổi qua đổi lại, video chạy dừng liên tục. Vùng hoà nói: lệch nhau chưa tới nửa chiều cao video thì đừng quyết bằng khoảng cách, hãy xem video nào **thấy được nhiều hơn**.

Nhưng một phép so sánh có vùng hoà kiểu "|a − b| ≤ ngưỡng thì coi như bằng" **không bắc cầu**. Ví dụ trong demo, khung cao 400 px (tâm ở 200), ba video cao 100 px, vùng hoà là 52,5 px:

| Video | Cách tâm | Hiển thị |
| --- | --- | --- |
| A | 0 px | 60% |
| B | 50 px | 80% |
| C | 100 px | 100% |

- A với B: lệch 50 ≤ 52,5, hoà; B thấy nhiều hơn → **B trước A**.
- B với C: lệch 50, hoà; C thấy nhiều hơn → **C trước B**.
- A với C: lệch 100, không hoà; A gần hơn → **A trước C**.

A < C < B < A: một vòng tròn. Không có thứ tự nào thoả cả ba, và `sort` cho ra kết quả tuỳ thuộc vào thuật toán và thứ tự đầu vào. Bảng trong demo chạy `sort` trên sáu hoán vị của ba video: video được chọn lần lượt là C, A, B, A, B, C. Cùng một màn hình, video tự phát phụ thuộc vào thứ tự các video **đăng ký** với manager.

Trên thực tế, ví dụ ba video cao như nhau xếp sát nhau ở tâm là hiếm, và `shouldSkipBestAutoplayVideo` làm dịu bớt (ứng viên không đổi gì thì không chuyển sang), nên hậu quả là thỉnh thoảng một video "lạ" được chọn chứ không phải nhấp nháy liên tục. Nhưng đó vẫn là một lỗi tiềm ẩn đáng biết: **phép so sánh truyền cho `sort` phải là một thứ tự yếu nghiêm ngặt**, và "bằng nhau trong khoảng sai số" thì không phải.

Một chi tiết nhỏ khác: bước cuối trả `b.x - a.x`, tức video bên **phải** thắng khi mọi thứ khác bằng nhau. Có thể là chủ ý (bố cục từ phải sang trái?) hoặc nhầm dấu; tôi không đoán được từ code.

```mermaid
flowchart TD
  S[Cuộn hoặc trạng thái video đổi] --> T[Throttle 200ms]
  T --> R[Mỗi video: chạy chuỗi luật]
  R -->|PAUSE| P[Video tự dừng]
  R -->|IGNORE| I[Để yên]
  R -->|ALLOW| C[Danh sách ứng viên]
  C --> O[Xếp hạng theo khoảng cách tới tâm, vùng hoà]
  O --> K[Bỏ ứng viên không có gì mới]
  K --> X{Khác video đang phát?}
  X -->|có| Y[Dừng video cũ nếu còn ALLOW, phát video mới]
  X -->|không| Z[Giữ nguyên]
```

## Viết lại

::: spoiler `src/lib/autoplayRules.ts`: luật, engine và bộ luật

```ts title=src/lib/autoplayRules.ts
export type Decision = 'ALLOW' | 'PAUSE' | 'IGNORE';
export type RuleResult = Decision | 'SKIP';
export type Rule = ((s: VideoState) => RuleResult) & { displayName?: string };

const named = <T extends Rule>(name: string, fn: T): T => Object.assign(fn, { displayName: name });

export const pauseOnInvisible = (threshold: number) =>
  named(`pauseOnInvisible:${Math.round(threshold * 100)}%`, (s: VideoState): RuleResult =>
    s.visiblePercentage === null || s.visiblePercentage >= threshold ? 'SKIP' : 'PAUSE');
export const ignoreOnUserPaused = named('ignoreOnUserPaused', (s: VideoState): RuleResult =>
  s.paused && s.lastPauseReason === 'user_initiated' ? 'IGNORE' : 'SKIP');
// … mỗi luật một ý, xem file đầy đủ

export const PRESETS: Record<string, Rule[]> = {
  basic: [ignoreOnFrozen, pauseOnInvisible(0.5), pauseOnHiddenSubtree, ignoreOnUnmute, ignoreOnUserPaused, ignoreOnUserPlay, ignoreOnEnded],
  default_feed: [ignoreOnFrozen, pauseOnInvisible(0.5), ignoreOnLowBandwidth(), pauseOnMutedBackgrounded, pauseOnHiddenSubtree, ignoreOnUnmute, ignoreOnUserPaused, ignoreOnUserPlay, ignoreOnEnded],
};

export class AutoplayRulesEngine {
  private lastWinner = -2;
  private readonly rules: Rule[];
  constructor(rules: Rule[]) {
    this.rules = rules;
  }
  evaluate(state: VideoState | null, fallback: () => Decision = () => 'ALLOW'): Decision {
    let result = fallback();
    let winner = -1;
    if (state) {
      for (let i = 0; i < this.rules.length; i++) {
        const r = this.rules[i](state);
        if (r !== 'SKIP') {
          result = r;
          winner = i;
          break;
        }
      }
    }
    this.lastWinner = winner;
    return result;
  }
  winningRuleName(): string {
    if (this.lastWinner < 0) return this.lastWinner === -1 ? '(mặc định)' : '(chưa đánh giá)';
    return this.rules[this.lastWinner].displayName ?? `rule #${this.lastWinner}`;
  }
}
```

:::

::: spoiler Xếp hạng: bản gốc và bản có điểm cố định

```ts title=src/lib/autoplayRules.ts
export function compareCandidates(centerY: number) {
  return (a: Candidate, b: Candidate): number => {
    const da = Math.floor(distanceToCenter(a, centerY));
    const db = Math.floor(distanceToCenter(b, centerY));
    const tie = Math.abs(da - db) <= (Math.max(a.rect.height, b.rect.height) / 2) * 1.05;
    if (!tie && da !== db) return da < db ? -1 : 1;
    if (Math.abs(a.visiblePercentage - b.visiblePercentage) > 0.01) return a.visiblePercentage > b.visiblePercentage ? -1 : 1;
    return b.rect.x - a.rect.x;
  };
}

const stableKey = (c: Candidate, center: number): [number, number, number] => [
  Math.floor(distanceToCenter(c, center) / Math.max(1, (c.rect.height / 2) * 1.05)),
  -Math.round(c.visiblePercentage * 100),
  c.rect.x,
];

export function sortCandidates(candidates: Candidate[], viewportHeight: number, mode: 'original' | 'stable' = 'original') {
  const center = viewportHeight / 2;
  if (mode === 'original') return [...candidates].sort(compareCandidates(center));
  return candidates
    .map((c) => ({ c, k: stableKey(c, center) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
    .map((x) => x.c);
}
```

:::

## Đi qua code

1. **Luật là hàm thuần có tên.** `named()` gắn `displayName` vào hàm để engine báo được luật nào thắng. Demo hiện tên đó trên nhãn của mỗi video: "PAUSE · pauseOnInvisible:50%", "IGNORE · ignoreOnUserPaused".
2. **`null` nghĩa là chưa đo.** `pauseOnInvisible` coi `visiblePercentage === null` là đủ hiển thị, như bản gốc: video vừa gắn vào trang, chưa có số đo thì đừng vội dừng.
3. **Engine không biết gì về video.** Nó chỉ chạy một danh sách hàm. Muốn chính sách mới thì thêm một luật hoặc một bộ luật, không sửa engine.
4. **Điểm cố định** chia khoảng cách tới tâm thành các "ô" rộng bằng nửa chiều cao video. Hai video cùng ô thì hoà, xét tiếp phần trăm hiển thị, rồi x (trái trước). Vì mỗi video có một bộ điểm riêng, so sánh theo thứ tự từ điển luôn bắc cầu. Cái giá: hai video lệch 1 px nhưng nằm hai bên ranh giới ô thì không hoà, trong khi bản gốc thì hoà.
5. **Manager trong demo** làm đúng các bước của bản gốc: mỗi lượt (throttle 200 ms khi cuộn) đánh giá luật cho từng video, xếp hạng các video `ALLOW`, đi xuống danh sách bỏ qua ứng viên "không có gì mới", rồi dừng video cũ (nếu còn `ALLOW`) và phát video mới.

Trong demo, mỗi video có nút ▶/⏸ và 🔇/🔊 để bạn làm "người dùng": bấm dừng một video rồi cuộn qua lại, nó không tự chạy nữa (`ignoreOnUserPaused`). Các công tắc "Mạng chậm", "Tab chạy nền", "Dialog che bảng tin" đổi trạng thái chung; ô "Chọn bằng pickBestStable" đổi cách xếp hạng. Hàng video 4 và 5 nằm cạnh nhau, cao bằng nhau, để thấy bước so sánh tọa độ x.

## Tại sao không làm cách khác?

**Một hàm `shouldAutoplay(video)` lớn.** Viết nhanh lúc đầu, nhưng mỗi bề mặt (bảng tin, Watch, live, Workplace, quảng cáo) muốn một chính sách hơi khác, và hàm đó sẽ thành một rừng `if (surface === …)`. Chuỗi luật biến chính sách thành **dữ liệu**: một mảng có thứ tự, đọc là hiểu.

**Luật trả `boolean`.** Hai giá trị không đủ: "dừng nó", "để yên, người dùng đang điều khiển" và "tôi không có ý kiến" là ba thứ khác nhau. `IGNORE` là thứ làm manager lịch sự: không dừng video người dùng đã bật tiếng.

**Mỗi video tự phát khi thấy mình ở giữa.** Không có điều phối thì hai video cùng thấy mình "ở giữa" sẽ cùng chạy. Cần một chỗ chọn **một**: manager theo scope.

**Chọn video có phần trăm hiển thị cao nhất.** Trên bảng tin, video ngắn nằm trọn trong màn hình (100%) sẽ luôn thắng video dài đang ở giữa nhưng tràn hai mép (70%). Khoảng cách tới tâm phản ánh "người dùng đang nhìn vào đâu" tốt hơn; phần trăm hiển thị chỉ là tiêu chí phụ.

**Không có vùng hoà.** Thứ tự đổi theo từng pixel cuộn, video đổi liên tục khi hai video gần tâm như nhau. Vùng hoà cần thiết; chỉ cần làm nó bắc cầu.

## Edge case và cạm bẫy

- **Phép so sánh không bắc cầu trong `sort`**: V8 dùng TimSort, kết quả với phép so sánh không nhất quán là "do cài đặt quyết định" theo đặc tả. Ngoài kết quả lạ, không có lỗi nào được ném ra để bạn biết.
- **Đo hiển thị**: dùng `IntersectionObserver` với nhiều ngưỡng (`[0, 0.25, 0.5, 0.75, 1]`), đừng gọi `getBoundingClientRect` cho mọi video trong mỗi sự kiện cuộn. Bài [#1](/blogs/facebook-shared-intersection-observer) nói về observer dùng chung của Facebook.
- **`DOMRectIsEqual` so sánh chính xác từng số**: tọa độ lẻ pixel sau khi zoom có thể dao động, làm ứng viên luôn "có gì mới". Làm tròn trước khi so.
- **Throttle khi cuộn**: lượt chọn cuối cùng phải chạy sau khi cuộn dừng (throttle có trailing call), nếu không video ở vị trí dừng có thể không được chọn.
- **Trình duyệt chặn tự phát có tiếng**: luật chỉ quyết **được phép**, còn `video.play()` vẫn có thể bị từ chối (Promise reject với `NotAllowedError`). Tự phát luôn tắt tiếng, và xử lý reject.
- **Tab ẩn**: `PauseOnMutedBackgrounded` dừng video tắt tiếng; video có tiếng tiếp tục (người dùng có thể đang nghe). Đừng dừng mọi thứ khi `visibilitychange`.
- **`prefers-reduced-motion` và tiết kiệm dữ liệu** (`navigator.connection.saveData`): là ứng viên tự nhiên cho hai luật nữa, theo đúng khuôn của `IgnoreOnLowBandwidth`.

## Dùng trong dự án

```ts
import { AutoplayRulesEngine, PRESETS, sortCandidates, type Candidate } from './autoplayRules';

const engines = new Map<string, AutoplayRulesEngine>();

function selectVideo(videos: VideoInfo[], viewportHeight: number, currentId: string | null): string | null {
  const allowed: Candidate[] = [];
  for (const v of videos) {
    const engine = engines.get(v.id) ?? engines.set(v.id, new AutoplayRulesEngine(PRESETS.default_feed)).get(v.id)!;
    const decision = engine.evaluate(v.state);
    if (decision === 'PAUSE' && !v.state.paused) v.pause('autoplay_initiated');
    if (decision === 'ALLOW') allowed.push({ id: v.id, rect: v.rect, visiblePercentage: v.state.visiblePercentage ?? 1 });
  }
  return sortCandidates(allowed, viewportHeight, 'stable')[0]?.id ?? currentId;
}
```

Khuôn "chuỗi luật, luật đầu tiên lên tiếng thắng" dùng được ở rất nhiều nơi khác: có hiện banner không, có gửi thông báo không, có prefetch trang này không. Mỗi luật một ý, mỗi bề mặt một danh sách.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { AutoplayRulesEngine, PRESETS, pickBest, pickBestStable, type Candidate } from './autoplayRules';

const base = { visiblePercentage: 0.8, muted: true, paused: true, ended: false, lastPlayReason: null, lastPauseReason: null, backgrounded: false, hiddenSubtree: false, bandwidthEstimate: 4e6, isAd: false, frozen: false } as const;

describe('autoplay rules', () => {
  it('luật đầu tiên lên tiếng thắng', () => {
    const e = new AutoplayRulesEngine(PRESETS.default_feed);
    expect(e.evaluate({ ...base, visiblePercentage: 0.3, bandwidthEstimate: 1e5 })).toBe('PAUSE'); // Invisible đứng trước LowBandwidth
    expect(e.winningRuleName()).toBe('pauseOnInvisible:50%');
    expect(e.evaluate({ ...base, bandwidthEstimate: 1e5 })).toBe('IGNORE');
    expect(e.evaluate({ ...base, lastPauseReason: 'user_initiated' })).toBe('IGNORE');
    expect(e.evaluate(base)).toBe('ALLOW');
  });

  it('bản gốc phụ thuộc thứ tự đầu vào, bản điểm cố định thì không', () => {
    const A: Candidate = { id: 'A', rect: { x: 0, y: 150, height: 100 }, visiblePercentage: 0.6 };
    const B: Candidate = { id: 'B', rect: { x: 0, y: 200, height: 100 }, visiblePercentage: 0.8 };
    const C: Candidate = { id: 'C', rect: { x: 0, y: 250, height: 100 }, visiblePercentage: 1 };
    const perms = [[A, B, C], [A, C, B], [B, A, C], [B, C, A], [C, A, B], [C, B, A]];
    expect(new Set(perms.map((p) => pickBest(p, 400)!.id)).size).toBeGreaterThan(1);
    expect(new Set(perms.map((p) => pickBestStable(p, 400)!.id))).toEqual(new Set(['B']));
  });
});
```

:::

## So với thư viện và chuẩn web

- **`IntersectionObserver`**: nguồn số đo hiển thị chuẩn; `intersectionRatio` chính là `visiblePercentage`. `IntersectionObserver v2` (`trackVisibility`) còn biết phần tử có bị che bởi lớp khác không, tương đương một phần `PauseOnHiddenSubtree`.
- **Chính sách tự phát của trình duyệt**: Chrome và Safari cho tự phát tắt tiếng, chặn có tiếng nếu chưa có tương tác; `navigator.getAutoplayPolicy('mediaelement')` (Firefox, đang được bàn ở trình duyệt khác) cho biết trước.
- **`navigator.connection`** (`effectiveType`, `downlink`, `saveData`): đầu vào cho luật băng thông, chỉ có trên Chromium.
- **Video.js, Plyr**: không có điều phối nhiều trình phát; thường tự viết một "autoplay manager" nhỏ quanh `IntersectionObserver` như trên.
- **Rule engine kiểu chain of responsibility**: middleware của Express/Koa, `ESLint` rules, các bộ lọc trong `fetch` interceptor đều cùng một khuôn: một danh sách hàm, hàm nào xử lý thì dừng.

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
- **#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà** (bài này)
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




