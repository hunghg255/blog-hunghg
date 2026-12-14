---
title: 'Học từ Facebook #165: Timer theo trang, huỷ hết setTimeout và setInterval của trang cũ khi chuyển trang mềm'
description: 'Ứng dụng một trang thay nội dung mà không tải lại, nên interval của trang cũ vẫn chạy, requestAnimationFrame vẫn vẽ cho thứ đã biến mất. Quickling, bộ chuyển trang mềm đời đầu của Facebook, ghi sổ mọi timer qua lớp bọc setTimeout, huỷ hết khi chuyển trang, cho timer cần sống tiếp một bản riêng không ghi sổ, tải cứng sau một số lần chuyển, và đo thời gian bỏ phí khi phát hiện máy chủ đã lên bản mới. Bài này đọc Quickling, TimerStorage, setTimeoutBlue và QuicklingRefreshOverheadUtil. Rồi viết lại.'
date: '2026-12-14T04:10'
series: facebook
seriesOrder: 165
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-soft-nav-page-timers.png
tags: ['facebook', 'spa', 'timers', 'memory-leak', 'navigation']
---

Khi trình duyệt tải một trang mới, mọi thứ của trang cũ biến mất: biến, listener, `setInterval`, vòng lặp `requestAnimationFrame`. Ứng dụng một trang (SPA) bỏ cái "dọn dẹp miễn phí" đó để đổi lấy tốc độ. Nếu component quên huỷ interval trong cleanup, interval sống mãi. Đi qua mười trang là mười interval cùng chạy, gọi vào DOM không còn tồn tại, giữ lại closure của dữ liệu cũ.

Bundle web đời cũ của facebook.com (trước Comet) có một bộ chuyển trang mềm tên **Quickling**: bấm link thì tải nội dung bằng AJAX và thay vào khung chính, không tải lại trang. Phần lớn mã ở đó không phải component React có cleanup để trông vào, nên Quickling giải ở tầng thấp hơn: mọi timer đi qua một lớp bọc ghi sổ, và lúc chuyển trang thì huỷ hết những gì còn trong sổ. Ở [#20](/blogs/facebook-spa-router-resilient-loading) mình đã viết về router của bản Comet (tự tải lại sau 50 lần điều hướng hoặc khi có bản mới); bài này là thế hệ trước, và phần đáng học nhất của nó: sổ timer.

> [!TIP]
> **Tóm tắt**
> - **Sổ timer**: `TimerStorage` giữ năm tập id theo loại: timeout, interval, animation frame, idle callback, immediate. Lớp bọc `setTimeout` ghi id vào sổ và xoá khỏi sổ khi callback chạy.
> - **Huỷ khi chuyển trang**: trước khi gửi request lấy trang mới, Quickling gọi `clearAll` cho cả năm loại, mỗi loại với hàm huỷ tương ứng.
> - **Timer sống qua chuyển trang** dùng bản `setTimeoutAcrossTransitions`, không ghi sổ. Ví dụ: chính bộ chuyển trang dùng nó.
> - **URL nào được chuyển mềm**: cùng domain, không qua trang chuyển hướng ra ngoài, không mang tham số bị cấm, không khớp danh sách trang phải tải cứng.
> - **Tải cứng sau N lần** (`sessionLength`): lần chuyển thứ N để trình duyệt tải cả trang, dọn mọi rò rỉ.
> - **Lệch phiên bản**: phản hồi mang phiên bản khác bản đang chạy thì client bỏ chuyển mềm và tải cứng URL đó. Thời gian từ lúc bấm link tới lúc biết phải tải lại được ghi vào sessionStorage, trang mới đọc ra nếu chưa quá 10 giây.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/soft-navigation" title="Demo soft-navigation" loading="lazy" style="height: 880px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/soft-navigation" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/softNavigation.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/softNavigation.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một "trình duyệt" nhỏ với vài link. Mỗi trang bật một interval 200 ms, một timeout 3 giây hiện gợi ý, và trang Video thêm một vòng lặp `requestAnimationFrame`. Ô "callback mỗi giây" đếm số lần các callback đó chạy. Tắt "Dọn timer khi chuyển mềm" rồi đi qua vài trang, nhất là Video: số callback tăng dần vì timer cũ không ai huỷ. Bật lại và bấm một link: mọi timer trong sổ bị huỷ một lượt. Link "Bảo mật", link mang tham số cấm và link ra ngoài luôn tải cứng. Bấm "Máy chủ deploy bản mới" rồi chuyển trang để thấy lần chuyển mềm bị đổi thành tải cứng và thời gian đã mất.

## Facebook làm thế nào?

### Sổ timer

`TimerStorage` là module nhỏ nhất trong chuyện này: một object có năm khoá (`ANIMATION_FRAME`, `IDLE_CALLBACK`, `IMMEDIATE`, `INTERVAL`, `TIMEOUT`), mỗi khoá là một object dùng làm tập id. Ba hàm: `set(loại, id)`, `unset(loại, id)`, và `clearAll(loại, hàmHuỷ)` gọi hàm huỷ cho từng id rồi làm rỗng tập.

Trong bundle, module `setTimeout` là một lớp chuyển hướng tới bản cài đặt cụ thể. Ở bản web cũ, đó là `setTimeoutBlue`:

```js
function setTimeoutBlue(fn, ms, ...args) {
  let id;
  const wrapped = function (...a) {
    TimerStorage.unset(TimerStorage.TIMEOUT, id);
    fn.apply(this, a);
  };
  id = setTimeoutAcrossTransitions(wrapped, ms, ...args);
  TimerStorage.set(TimerStorage.TIMEOUT, id);
  return id;
}
```

(rút gọn: bản thật còn chép thông tin theo dõi lỗi từ hàm gốc sang hàm bọc). `requestAnimationFrame` làm y hệt với loại `ANIMATION_FRAME`. `setIntervalBlue` ghi sổ nhưng không xoá, vì interval không tự kết thúc. Và `setTimeoutAcrossTransitions` gọi thẳng `setTimeout` gốc của trình duyệt (lấy bản đã lưu từ trước nếu có), không ghi sổ: đó là "cửa sau" cho timer cần sống qua lần chuyển trang.

Code của tính năng không cần biết sổ tồn tại. Nó gọi `setTimeout` như thường, chỉ là `setTimeout` ở đây là module của Facebook chứ không phải hàm toàn cục.

### Lúc chuyển trang

Quickling đăng ký một hàm xử lý chuyển trang. Khi người dùng bấm link, hàm đó lần lượt:

1. Tăng bộ đếm số lần đã chuyển. Đạt `sessionLength` thì trả `false`: để trình duyệt tải cứng.
2. Cho các module khác thêm tham số vào URL, rồi kiểm tra URL có được chuyển mềm không (phần dưới). Không thì trả `false`.
3. Gọi `clearAll` cho cả năm loại timer, mỗi loại với hàm huỷ của nó (`cancelAnimationFrame`, `cancelIdleCallback`, `clearImmediate`, `clearInterval`, `clearTimeout`).
4. Ghi `window.ExitTime`, bắt đầu đồng hồ đo, gỡ các hook `onload` và `domready` còn treo của trang cũ, phát sự kiện "trang AJAX sắp rời", chạy cleanup của component trong khung nội dung và các hook "onleave".
5. Bật hiệu ứng chuyển trên thanh trên cùng, gửi request lấy trang mới, và báo cho bộ quản lý lịch sử là sẽ đẩy URL sau (khi nội dung về).

Thứ tự này đáng để ý: timer bị huỷ **trước** khi request được gửi, nên trong lúc chờ mạng không còn callback nào của trang cũ chạy vào DOM sắp bị thay.

### URL nào được chuyển mềm

`isPageActive(url)` trả `false` (phải tải cứng) khi:

- URL chỉ là `#`;
- URL có domain và khác domain trang hiện tại;
- đường dẫn là `/l.php` (trang chuyển hướng an toàn ra ngoài của Facebook) và tham số `u` trỏ tới domain khác;
- query có một trong các tham số bị cấm (cấu hình từ máy chủ);
- đường dẫn kèm query khớp một biểu thức chính quy "trang không chuyển mềm" (cũng từ máy chủ).

Danh sách cấm từ máy chủ là chỗ thoát hiểm: trang nào chưa sẵn sàng cho chuyển mềm (dùng script cũ không dọn được, cần tải lại để áp dụng thiết lập bảo mật) thì thêm vào biểu thức, không phải sửa client.

### Lệch phiên bản và cái giá đo được

Phản hồi của request chuyển mềm có trường `version`. `QuickPipeRequest` so nó với phiên bản client đang chạy. Nếu khác, client không thể chèn HTML và JS mới vào một trang đang chạy JS cũ, nên nó gọi `goOrReplace(window.location, url)` với URL đích đã bỏ các tham số nội bộ (`quickling`, `ajaxpipe`, `ajaxpipe_token`, `ajaxpipe_fetch_stream`), tức là tải cứng. Module `goOrReplace` không có trong bundle; theo tên thì nó đi tới URL hoặc thay mục lịch sử hiện tại.

Lần tải cứng này tốn hơn bình thường: người dùng đã chờ một request chuyển mềm vô ích trước khi chờ tải cả trang. `QuicklingRefreshOverheadUtil` đo phần thừa đó:

- lúc bắt đầu chuyển mềm: ghi lại thời điểm bằng đồng hồ đơn điệu;
- phiên bản khớp: xoá mốc;
- phiên bản lệch, ngay trước khi tải lại: ghi vào sessionStorage hai giá trị, `quickling_refresh_overhead` (bao nhiêu mili giây đã trôi) và `quickling_refresh_start` (giờ hệ thống lúc ghi);
- trang mới gọi `getOverhead(thời_điểm)`: nếu mốc ghi quá 10 giây trước thì trả `null`, không thì trả số đã ghi.

sessionStorage hợp cho việc này: sống qua lần tải lại trong cùng tab, không lan sang tab khác. Giới hạn 10 giây tránh gắn nhầm số đo cũ vào một lần tải không liên quan sau đó. Cả cơ chế chỉ bật khi cờ cấu hình cho phép ghi số đo.

## Bên trong: id timer, clearTimeout và clearInterval

Hai chi tiết trong lớp bọc của Facebook dựa vào cách trình duyệt cấp id timer:

- `clearTimeoutBlue` chỉ gọi `clearTimeout` gốc, **không** xoá id khỏi sổ. Timer đã huỷ thì không bao giờ chạy, nên lớp bọc cũng không bao giờ `unset`. Id nằm trong sổ cho tới lần chuyển trang sau. Thường vô hại vì trên thực tế các trình duyệt lớn tăng id dần và không cấp lại id đã dùng trong cùng một trang (chuẩn HTML để việc chọn id cho trình duyệt), nên gọi `clearTimeout` lần nữa với id cũ không đụng timer khác. Chỉ có sổ phình ra.
- `clearIntervalBlue` gọi `clearTimeout` gốc chứ không phải `clearInterval`. Vẫn đúng, vì theo chuẩn, timeout và interval nằm chung một bảng timer, `clearTimeout` và `clearInterval` dùng thay nhau được.

Bản viết lại xoá id khỏi sổ trong `clearTimeout`/`clearInterval` để sổ luôn phản ánh đúng số timer còn sống, và gọi đúng hàm huỷ cho từng loại cho dễ đọc.

## Viết lại

::: spoiler `src/lib/softNavigation.ts`: sổ timer, luật chuyển mềm, giới hạn số lần, đo thời gian bỏ phí

```ts
/**
 * Chuyển trang "mềm" (thay nội dung bằng JS, không tải lại trang) mà không mang rác theo:
 * - timer của trang được ghi sổ: setTimeout, setInterval, requestAnimationFrame đi qua một lớp bọc,
 *   timeout tự xoá khỏi sổ khi chạy, và khi chuyển trang thì huỷ hết những gì còn trong sổ;
 *   timer nào cần sống qua lần chuyển trang thì gọi bản "across transitions", không ghi sổ;
 * - chỉ chuyển mềm khi URL cùng domain, không đi qua trang chuyển hướng ra ngoài, không mang tham số
 *   bị cấm và không khớp danh sách trang phải tải cứng;
 * - sau N lần chuyển mềm thì tải cứng một lần, để bộ nhớ rò rỉ có chỗ được dọn;
 * - nếu máy chủ báo phiên bản đã khác, tải cứng và ghi lại thời gian đã mất vào sessionStorage,
 *   trang mới đọc ra trong vòng 10 giây.
 * Ý tưởng từ Quickling, QuickPipeRequest, TimerStorage, QuicklingRefreshOverheadUtil của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export type TimerKind = 'timeout' | 'interval' | 'frame';

export interface TimerHost {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
  requestAnimationFrame(fn: (t: number) => void): number;
  cancelAnimationFrame(id: number): void;
}

export interface PageTimers {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
  requestAnimationFrame(fn: (t: number) => void): number;
  cancelAnimationFrame(id: number): void;
  /** Không ghi sổ: sống qua lần chuyển trang. */
  acrossTransitions: Pick<TimerHost, 'setTimeout' | 'setInterval'>;
  /** Huỷ mọi timer trong sổ. Trả về số timer đã huỷ theo loại. */
  clearAll(): Record<TimerKind, number>;
  pending(): Record<TimerKind, number>;
}

export function createPageTimers(host: TimerHost): PageTimers {
  const book: Record<TimerKind, Set<number>> = { timeout: new Set(), interval: new Set(), frame: new Set() };
  const cancel: Record<TimerKind, (id: number) => void> = {
    timeout: (id) => host.clearTimeout(id),
    interval: (id) => host.clearInterval(id),
    frame: (id) => host.cancelAnimationFrame(id),
  };
  const count = () => ({ timeout: book.timeout.size, interval: book.interval.size, frame: book.frame.size });

  return {
    setTimeout(fn, ms) {
      // id chỉ có sau khi gọi host, nên callback đọc nó qua biến đóng
      let id = 0;
      id = host.setTimeout(() => {
        book.timeout.delete(id);
        fn();
      }, ms);
      book.timeout.add(id);
      return id;
    },
    clearTimeout(id) {
      host.clearTimeout(id);
      // bản gốc không xoá khỏi sổ ở đây; sổ vẫn đúng nhưng phình dần tới lần chuyển trang kế
      book.timeout.delete(id);
    },
    setInterval(fn, ms) {
      const id = host.setInterval(fn, ms);
      book.interval.add(id);
      return id;
    },
    clearInterval(id) {
      host.clearInterval(id);
      book.interval.delete(id);
    },
    requestAnimationFrame(fn) {
      let id = 0;
      id = host.requestAnimationFrame((t) => {
        book.frame.delete(id);
        fn(t);
      });
      book.frame.add(id);
      return id;
    },
    cancelAnimationFrame(id) {
      host.cancelAnimationFrame(id);
      book.frame.delete(id);
    },
    acrossTransitions: {
      setTimeout: (fn, ms) => host.setTimeout(fn, ms),
      setInterval: (fn, ms) => host.setInterval(fn, ms),
    },
    clearAll() {
      const before = count();
      for (const kind of Object.keys(book) as TimerKind[]) {
        book[kind].forEach(cancel[kind]);
        book[kind].clear();
      }
      return before;
    },
    pending: count,
  };
}

export interface SoftNavRules {
  /** Domain của trang hiện tại. */
  currentHost: string;
  /** Đường dẫn trang chuyển hướng ra ngoài, tham số `u` là đích. Facebook dùng `/l.php`. */
  redirectPath?: string;
  /** Có tham số này thì phải tải cứng. */
  blockedParams?: string[];
  /** Đường dẫn (kèm query) khớp thì phải tải cứng. */
  hardOnly?: RegExp;
}

export type NavVerdict =
  | { kind: 'soft' }
  | { kind: 'hard'; reason: 'hash-only' | 'other-host' | 'redirect-out' | 'blocked-param' | 'hard-only' | 'limit' };

/** URL này có chuyển mềm được không (chưa xét giới hạn số lần). */
export function checkSoftNavigable(href: string, rules: SoftNavRules): NavVerdict {
  if (href === '#') return { kind: 'hard', reason: 'hash-only' };
  const url = new URL(href, 'https://' + rules.currentHost + '/');
  if (url.host !== rules.currentHost) return { kind: 'hard', reason: 'other-host' };
  if (rules.redirectPath && url.pathname === rules.redirectPath) {
    const target = url.searchParams.get('u');
    if (target) {
      try {
        const t = new URL(target);
        if (t.host !== rules.currentHost) return { kind: 'hard', reason: 'redirect-out' };
      } catch {
        // đích không phải URL tuyệt đối: coi như cùng trang
      }
    }
  }
  for (const p of rules.blockedParams ?? []) {
    if (url.searchParams.has(p)) return { kind: 'hard', reason: 'blocked-param' };
  }
  const pathWithQuery = url.pathname + url.search;
  if (rules.hardOnly && rules.hardOnly.test(pathWithQuery)) return { kind: 'hard', reason: 'hard-only' };
  return { kind: 'soft' };
}

export interface SoftNavigatorOptions {
  rules: SoftNavRules;
  /** Sau bao nhiêu lần chuyển (kể cả lần này) thì tải cứng. */
  maxSoftNavs: number;
  timers: PageTimers;
  /** Chạy trước khi bỏ trang cũ: gỡ listener, huỷ component. */
  onLeave?: () => void;
}

export function createSoftNavigator(opts: SoftNavigatorOptions) {
  let loads = 0;
  return {
    /**
     * Gọi khi người dùng bấm link. "soft" thì timer cũ đã được huỷ và
     * ứng dụng tự tải nội dung; "hard" thì để trình duyệt tải cả trang.
     */
    navigate(href: string): NavVerdict & { cleared?: Record<TimerKind, number> } {
      // bản gốc đếm trước khi xét URL, nên cả lần sẽ tải cứng vì URL cũng được đếm
      loads++;
      if (loads >= opts.maxSoftNavs) return { kind: 'hard', reason: 'limit' };
      const verdict = checkSoftNavigable(href, opts.rules);
      if (verdict.kind === 'hard') return verdict;
      const cleared = opts.timers.clearAll();
      opts.onLeave?.();
      return { kind: 'soft', cleared };
    },
    softLoads: () => loads,
  };
}

export interface ReloadOverheadOptions {
  storage: KeyValueStoreLike | null;
  /** Đồng hồ đơn điệu, ví dụ performance.timeOrigin + performance.now(). */
  monotonicNow: () => number;
  wallNow?: () => number;
  /** Quá thời gian này thì số đo cũ coi như không thuộc lần tải này. */
  maxAgeMs?: number;
}

export interface KeyValueStoreLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Đo thời gian bỏ phí khi một lần chuyển mềm phải đổi thành tải cứng
 * vì phiên bản máy chủ đã khác: từ lúc bấm link tới lúc biết phải tải lại.
 */
export function createReloadOverhead(o: ReloadOverheadOptions) {
  const wallNow = o.wallNow ?? Date.now;
  const maxAge = o.maxAgeMs ?? 10_000;
  let startedAt: number | null = null;
  return {
    onSoftStart() {
      startedAt = o.monotonicNow();
    },
    onVersionMatch() {
      startedAt = null;
    },
    /** Gọi ngay trước khi tải cứng vì lệch phiên bản. */
    onReloadStart(): boolean {
      if (startedAt === null || !o.storage) return false;
      o.storage.setItem('reload_overhead', String(o.monotonicNow() - startedAt));
      o.storage.setItem('reload_start', String(wallNow()));
      return true;
    },
    /** Trang mới gọi để lấy số đo, null nếu không có hoặc đã quá cũ. */
    read(at = wallNow()): number | null {
      if (!o.storage) return null;
      const start = o.storage.getItem('reload_start');
      if (start == null) return null;
      if (at - parseInt(start, 10) > maxAge) return null;
      const v = o.storage.getItem('reload_overhead');
      return v != null ? parseFloat(v) : null;
    },
  };
}
```

:::

## Đi qua code

- **`TimerHost`** là sáu hàm timer của trình duyệt, truyền vào để test dùng đồng hồ giả.
- **`createPageTimers`** trả về cùng bộ API nhưng ghi sổ. Timeout và frame tự xoá khỏi sổ khi chạy. `acrossTransitions` đi thẳng xuống host. `clearAll` huỷ mọi id theo đúng loại và trả về số lượng để ghi log.
- **`checkSoftNavigable`** cài đặt năm luật của `isPageActive`, trả lý do cụ thể thay vì `true`/`false` để log và demo hiển thị được. Dùng `URL` của trình duyệt thay cho lớp URI riêng.
- **`createSoftNavigator`** giữ thứ tự của bản gốc: đếm trước, xét giới hạn, xét URL, rồi mới huỷ timer và gọi `onLeave`. Vì đếm trước nên lần chuyển bị đổi thành tải cứng vì URL cũng được tính.
- **`createReloadOverhead`** là bản sao của `QuicklingRefreshOverheadUtil` với storage và đồng hồ truyền vào. `onReloadStart` trả `true` khi có ghi số đo.

## Tại sao không làm cách khác?

- **Trông vào từng component tự dọn.** Đúng về nguyên tắc, và React với `useEffect` cleanup làm điều này tốt. Nhưng trong một codebase lớn, chỉ cần một chỗ quên là có rò rỉ, và rò rỉ tích dần theo số lần chuyển trang. Sổ timer là lưới an toàn ở tầng dưới, không thay thế việc tự dọn.
- **Ghi đè `window.setTimeout`.** Bắt được cả thư viện bên thứ ba, nhưng cũng huỷ luôn timer của chính thư viện đó (bộ đếm thử lại của thư viện mạng, timer của công cụ đo lường) mà không ai biết. Facebook để lớp bọc là một module mà code của họ chủ động gọi, còn hàm toàn cục giữ nguyên.
- **Chỉ tải cứng định kỳ, bỏ qua sổ timer.** Giới hạn số lần chuyển dọn được mọi loại rò rỉ (listener, cache, DOM tách rời), nhưng giữa hai lần dọn, timer cũ vẫn chạy và gọi vào trạng thái sai. Hai cơ chế bổ sung cho nhau.
- **Kiểm tra phiên bản bằng polling riêng.** Có thể (router Comet ở [#20](/blogs/facebook-spa-router-resilient-loading) nhận tín hiệu có bản mới), nhưng đọc phiên bản trong chính phản hồi chuyển trang thì không tốn thêm request nào, và phát hiện đúng lúc cần quyết định.

## Edge case và cạm bẫy

- **Timer của trang mới đăng ký trước khi trang cũ dọn xong.** Nếu ứng dụng gắn nội dung mới rồi mới gọi `clearAll`, timer vừa đăng ký của trang mới cũng bị huỷ. Phải huỷ trước khi trang mới bắt đầu chạy, như Quickling làm (huỷ trước khi gửi request).
- **Thứ cần sống qua chuyển trang.** Kết nối realtime, ping trạng thái online, đồng hồ đếm thời gian xem trang tổng: tất cả phải dùng bản "across transitions". Quên là chúng chết ở lần chuyển trang đầu tiên, và lỗi này khó thấy vì chỉ xảy ra sau khi điều hướng.
- **Promise và `await sleep()`.** Sổ chỉ biết timer. Một vòng `while (true) { await fetch(); await sleep(1000); }` sẽ tiếp tục sau lần chuyển trang nếu `sleep` dùng timer không ghi sổ, hoặc treo vĩnh viễn nếu timer của `sleep` bị huỷ (promise không bao giờ resolve, closure bị giữ). Với code bất đồng bộ, dùng `AbortSignal` gắn với vòng đời trang.
- **Listener và observer.** `addEventListener`, `MutationObserver`, `ResizeObserver` không nằm trong sổ. Quickling dựa vào cleanup của component và hook "onleave" cho phần này.
- **Số đo cũ.** sessionStorage giữ số đo cho tới khi bị ghi đè. Trong 10 giây sau một lần tải lại vì lệch phiên bản, mọi lần tải khác trong cùng tab (người dùng bấm F5) cũng đọc ra số đó. Đọc xong nên xoá.

## Dùng trong dự án

```ts
import { createPageTimers, createSoftNavigator } from './softNavigation';

export const timers = createPageTimers({
  setTimeout: (f, ms) => window.setTimeout(f, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  setInterval: (f, ms) => window.setInterval(f, ms),
  clearInterval: (id) => window.clearInterval(id),
  requestAnimationFrame: (f) => window.requestAnimationFrame(f),
  cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
});

const nav = createSoftNavigator({
  rules: { currentHost: location.host, blockedParams: ['debug'], hardOnly: /^\/(logout|settings\/security)/ },
  maxSoftNavs: 50,
  timers,
  onLeave: () => unmountCurrentPage(),
});

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const verdict = nav.navigate(a.href);
  if (verdict.kind === 'hard') return; // để trình duyệt tự đi
  e.preventDefault();
  void renderPage(a.href);
});

// Ping online phải sống qua mọi lần chuyển trang:
timers.acrossTransitions.setInterval(sendPresencePing, 60_000);
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { checkSoftNavigable, createPageTimers, createSoftNavigator } from './softNavigation';

function fakeHost() {
  let id = 0;
  const live = new Set<number>();
  const add = () => (live.add(++id), id);
  const del = (i: number) => void live.delete(i);
  return {
    live,
    host: { setTimeout: add, clearTimeout: del, setInterval: add, clearInterval: del, requestAnimationFrame: add, cancelAnimationFrame: del },
  };
}

test('chuyển mềm huỷ timer trong sổ, giữ timer across', () => {
  const { live, host } = fakeHost();
  const t = createPageTimers(host);
  t.setInterval(() => {}, 100);
  t.setTimeout(() => {}, 100);
  t.acrossTransitions.setInterval(() => {}, 100);
  const nav = createSoftNavigator({ rules: { currentHost: 'a.test' }, maxSoftNavs: 10, timers: t });
  expect(nav.navigate('/next')).toMatchObject({ kind: 'soft', cleared: { timeout: 1, interval: 1, frame: 0 } });
  expect(live.size).toBe(1);
});

test('luật tải cứng', () => {
  const rules = { currentHost: 'a.test', redirectPath: '/l.php', blockedParams: ['x'], hardOnly: /^\/logout/ };
  expect(checkSoftNavigable('https://b.test/', rules)).toEqual({ kind: 'hard', reason: 'other-host' });
  expect(checkSoftNavigable('/l.php?u=https%3A%2F%2Fb.test', rules)).toEqual({ kind: 'hard', reason: 'redirect-out' });
  expect(checkSoftNavigable('/feed?x=1', rules)).toEqual({ kind: 'hard', reason: 'blocked-param' });
});
```

:::

## So với thư viện và chuẩn web

- **React `useEffect` cleanup** và **`AbortController`** là cách dọn theo vòng đời component; Strict Mode của React chạy effect hai lần trong lúc phát triển để lộ chỗ quên dọn.
- **Navigation API** (`navigation.addEventListener('navigate', ...)` với `event.intercept()`) là chuẩn mới cho chuyển trang mềm, thay cho việc bắt click trên link; nó không dọn timer hộ bạn.
- **View Transitions API** lo hiệu ứng chuyển giữa hai trạng thái trang, phần mà Quickling làm bằng thanh tiến trình trên cùng.
- **Turbo** (Hotwire) và **pjax** là thư viện chuyển trang mềm bằng cách thay HTML; Turbo có `data-turbo-track="reload"` để tải cứng khi asset đổi phiên bản, cùng ý với kiểm tra phiên bản của Quickling.
- Trong series: [#20](/blogs/facebook-spa-router-resilient-loading) (router Comet tự tải lại sau 50 lần), [#105](/blogs/facebook-dispose-leak-bugs) (sáu lỗi dọn dẹp kinh điển), [#53](/blogs/facebook-route-cache-prefetch) (cache route và tải trước).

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
- **#165 Timer theo trang, huỷ hết khi chuyển trang mềm** (bài này)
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




