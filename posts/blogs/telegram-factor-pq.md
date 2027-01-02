---
title: 'Học từ Telegram #74: Tách một số 62 bit trước khi được nói chuyện với server'
description: 'Lần đầu kết nối, app Telegram nào cũng phải tách một số khoảng 62 bit thành hai số nguyên tố. Chia thử mất hàng tỉ phép. Thuật toán rho xong trong vài mili giây, nhất là khi gộp 128 lần gcd thành một.'
date: '2027-01-01T14:30'
series: telegram
seriesOrder: 74
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-factor-pq.png
tags: ['telegram', 'performance', 'algorithm', 'cryptography', 'bigint']
---

Mở Telegram lần đầu trên một máy mới, trước khi có khoá mã hoá, server gửi một số gọi là `pq` và đợi app trả lại hai thừa số nguyên tố của nó. Đó là *bằng chứng đã làm việc*: tốn công một chút ở phía bạn để kẻ muốn mở triệu kết nối phải tốn triệu lần công.

Việc này chạy đúng lúc người dùng đang nhìn màn hình chờ, nên nó phải nhanh. Trên web còn khó hơn, vì JavaScript phải dùng `BigInt`. Chia thử từng số lẻ thì cần vài trăm triệu phép chia, demo ước tính khoảng 6 giây. Bản cuối bài mất chừng 5 ms.

> [!TIP]
> **Tóm tắt**
> - **Rho của Pollard:** đi theo dãy `x → x² + c (mod n)`. Dãy này sớm lặp lại theo `p`, và chỗ lặp lộ ra `p` qua một phép gcd.
> - Với thừa số cỡ 31 bit, cần khoảng vài chục nghìn bước thay vì một tỉ.
> - gcd đắt hơn nhân nhiều. **Nhân dồn 128 hiệu lại rồi gcd một lần**: số lần gcd giảm hơn một trăm lần.
> - Số `n` tới từ mạng, chưa xác thực. Phải có giới hạn số bước, nếu không một số xấu treo cả app.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-factor-pq" title="Demo tg-factor-pq" loading="lazy" style="height: 400px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-factor-pq" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFactor.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFactor.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Tách ngẫu nhiên và đo**. Mỗi lần là 12 cặp số nguyên tố mới. Nhìn dòng số lần gcd bên dưới: đó là chỗ thời gian biến mất.

## Telegram làm thế nào?

Cả ba bản tôi đọc đều dùng cùng một thuật toán, và mỗi bản cho thấy một mối lo khác nhau.

### TDLib: nhanh hết mức

[pq_factorize](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/crypto.cpp#L89-L148) ghi ngay đầu: "Pollard's rho algorithm with Brent's cycle detection, batched GCD and Montgomery multiplication". Bốn ý trong một dòng. Lô gcd của nó tới 512 bước.

Phép đắt nhất là `a * b % n` với số 64 bit. [pq_mul_montgomery](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/crypto.cpp#L79-L87) tránh phép chia bằng cách đổi cả bài toán sang một hệ số khác, nơi chia cho 2⁶⁴ chỉ là lấy nửa trên của kết quả. Hàm [pq_gcd](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/crypto.cpp#L60-L77) cũng không chia: nó trừ và dịch bit.

### Web A: không tin server

[Factorizator.ts](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/crypto/Factorizator.ts#L5-L41) có phần chú thích đáng chép lại:

> Bound Pollard-Brent work because `pq` is unauthenticated

Tại bước này chưa có khoá, nên bất cứ ai chen giữa cũng có thể gửi một `pq` tuỳ ý. Họ kiểm trước: số chẵn, số quá nhỏ hay số nguyên tố đều bị từ chối. Mỗi lần thử tối đa 250.000 bước, tối đa 8 lần thử. Tìm ra rồi còn kiểm lại hai thừa số có thật sự là số nguyên tố khác nhau không.

### Web K: đặt ngân sách

[BrentPollard.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/crypto/utils/factorize/BrentPollard.ts#L6-L23) giải thích vì sao cần giới hạn: vòng lặp này chạy trong worker mã hoá, nơi **mọi** dữ liệu mạng đi qua. Nó treo thì cả app mất mạng. Chú thích nói một số thật cần "a few tens of thousands of iterations", và giới hạn của họ là 3 triệu.

## Cơ chế bên dưới

Lấy số dư theo `p`, dãy `x² + c` chỉ có `p` giá trị. Theo nghịch lý ngày sinh, nó lặp lại sau khoảng căn bậc hai của `p` bước. Ta không biết `p`, nhưng khi hai số `x` và `y` trùng nhau theo `p` thì `x - y` chia hết cho `p`. Vậy `gcd(x - y, n)` ra đúng `p`.

| cách | số bước với p cỡ 31 bit | mỗi bước |
| --- | --- | --- |
| chia thử số lẻ | tới 1 tỉ | một phép chia |
| rho, rùa và thỏ | khoảng 90.000 | một nhân, một gcd mỗi 3 bước |
| rho kiểu Brent, gộp 128 | khoảng 60.000 | hai nhân, một gcd mỗi 128 bước |

Gộp gcd hoạt động vì: nếu một trong 128 hiệu chia hết cho `p` thì **tích** của chúng cũng chia hết cho `p`. Nhân thì rẻ, nên dồn lại rồi hỏi một lần.

Đo bằng Node 22, trung bình 29 cặp ngẫu nhiên: rho thường 18,1 ms với 29.678 lần gcd, bản Brent 5,8 ms với 204 lần. Trong Chromium, 12 cặp cho 18,7 và 4,1 ms.

## Viết lại

```ts title=src/lib/tgFactor.ts
/** Brent: chỉ một con chạy, và nhân dồn 128 hiệu lại rồi mới gcd một lần. */
export function brentRho(n: bigint, c = 1n): Result {
  const next = (x: bigint) => (x * x + c) % n;
  let y = 2n;
  let steps = 0;
  let gcds = 0;
  for (let range = 1; ; range *= 2) {
    const x = y; // mốc đứng yên, mỗi vòng xa gấp đôi
    for (let i = 0; i < range; i++) y = next(y);
    steps += range;
    for (let done = 0; done < range; done += BATCH) {
      const saved = y;
      const count = Math.min(BATCH, range - done);
      let product = 1n;
      for (let i = 0; i < count; i++) {
        y = next(y);
        product = (product * abs(x - y)) % n;
      }
      steps += count;
      gcds++;
      let g = gcd(product, n);
      if (g === 1n) continue;
      if (g === n) {
        // cả p lẫn q cùng lộ trong một lô (hoặc tích về 0): đi lại lô đó từng bước
        y = saved;
        do {
          y = next(y);
          steps++;
          gcds++;
          g = gcd(abs(x - y), n);
        } while (g === 1n);
        if (g === n) return brentRho(n, c + 1n);
      }
      return { factor: g, steps, gcds };
    }
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgFactor.ts

```ts title=src/lib/tgFactor.ts
/**
 * Tách n = p · q với n cỡ 62 bit, việc mọi app Telegram phải làm khi bắt tay lần đầu với server.
 * Thuật toán: rho của Pollard, tìm chu trình kiểu Brent, gộp gcd. Viết lại từ đầu theo các bản trong
 * TDLib, Web A và Web K.
 */
const abs = (x: bigint) => (x < 0n ? -x : x);

function gcd(a: bigint, b: bigint) {
  while (b) [a, b] = [b, a % b];
  return a;
}

export interface Result {
  factor: bigint;
  /** số lần đi một bước x → x² + c */
  steps: number;
  gcds: number;
}

/** Chia thử. Với n 62 bit có thể cần tới cả tỉ phép chia, nên có giới hạn. */
export function trialDivision(n: bigint, limit: number): Result | undefined {
  let steps = 0;
  for (let d = 3n; d * d <= n; d += 2n) {
    if (n % d === 0n) return { factor: d, steps, gcds: 0 };
    if (++steps >= limit) return undefined;
  }
  return undefined;
}

/** Rho bản sách giáo khoa: rùa đi một, thỏ đi hai, mỗi bước một lần gcd. */
export function simpleRho(n: bigint, c = 1n): Result {
  const next = (x: bigint) => (x * x + c) % n;
  let slow = 2n;
  let fast = 2n;
  let steps = 0;
  let gcds = 0;
  for (;;) {
    slow = next(slow);
    fast = next(next(fast));
    steps += 3;
    gcds++;
    const g = gcd(abs(slow - fast), n);
    if (g === n) return simpleRho(n, c + 1n);
    if (g > 1n) return { factor: g, steps, gcds };
  }
}

const BATCH = 128;

/** Brent: chỉ một con chạy, và nhân dồn 128 hiệu lại rồi mới gcd một lần. */
export function brentRho(n: bigint, c = 1n): Result {
  const next = (x: bigint) => (x * x + c) % n;
  let y = 2n;
  let steps = 0;
  let gcds = 0;
  for (let range = 1; ; range *= 2) {
    const x = y; // mốc đứng yên, mỗi vòng xa gấp đôi
    for (let i = 0; i < range; i++) y = next(y);
    steps += range;
    for (let done = 0; done < range; done += BATCH) {
      const saved = y;
      const count = Math.min(BATCH, range - done);
      let product = 1n;
      for (let i = 0; i < count; i++) {
        y = next(y);
        product = (product * abs(x - y)) % n;
      }
      steps += count;
      gcds++;
      let g = gcd(product, n);
      if (g === 1n) continue;
      if (g === n) {
        // cả p lẫn q cùng lộ trong một lô (hoặc tích về 0): đi lại lô đó từng bước
        y = saved;
        do {
          y = next(y);
          steps++;
          gcds++;
          g = gcd(abs(x - y), n);
        } while (g === 1n);
        if (g === n) return brentRho(n, c + 1n);
      }
      return { factor: g, steps, gcds };
    }
  }
}
```

:::

## Đi qua code

- **`x` đứng yên, `y` chạy.** Mỗi vòng `y` đi xa gấp đôi rồi `x` nhảy tới chỗ đó. Cách của Floyd bắt rùa đi lại những bước thỏ đã đi, Brent thì không tính lại gì.
- **Khi gcd ra chính `n`.** Cả `p` và `q` cùng lộ ra trong một lô. Quay lại đầu lô (`saved`) và đi từng bước. Đây là cái giá của việc gộp, hiếm khi phải trả.
- **Vẫn ra `n` thì đổi `c`** và làm lại với dãy khác.
- **`BigInt` là chỗ chậm.** Mỗi phép cộng tạo một giá trị mới trên heap. Bản C++ của TDLib nhanh hơn nhiều lần, nhưng 5 ms thì không ai để ý.

**Khác bản gốc:** hàm của tôi **không** có giới hạn số bước, để code gọn. Dùng với số tới từ mạng thì phải thêm, như cả hai bản web.

## Edge case và cạm bẫy

- **`n` là số nguyên tố:** vòng lặp không bao giờ dừng. Kiểm nguyên tố trước.
- **`n = p²`:** rho hay thất bại. Kiểm căn bậc hai trước nếu có thể xảy ra.
- **Chạy trên luồng chính:** 5 ms là trung bình. Vài số kém may mắn mất 20 ms trở lên. Đưa vào worker.
- **Đừng dùng để phá mã.** Với RSA 2048 bit thì số bước là cỡ 2⁵¹². Thuật toán này chỉ hợp với số nhỏ.

## Dùng trong dự án

Bạn sẽ hiếm khi phải tách số. Thứ mang về được là **cách gộp phép kiểm đắt**: khi kiểm từng món rất tốn mà có cách kiểm một lô cho ra câu trả lời "có gì trong này không", hãy kiểm lô trước rồi mới lục trong lô có vấn đề. Ví dụ: băm cả khối dữ liệu trước khi so từng dòng, xét nghiệm gộp mẫu, chạy cả nhóm test rồi chia đôi khi đỏ.

Còn nếu cần bắt người lạ làm việc trước khi dùng API, hãy tìm *proof of work* kiểu hashcash. Nó chỉnh được độ khó và kiểm ở server chỉ mất một phép băm.

## Kiểm thử

Nhân ngược lại là đủ để kiểm. Dùng số có sẵn đáp án, và cả trường hợp hai thừa số gần nhau.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFactor.test.ts
import { describe, expect, it } from 'vitest';
import { brentRho, simpleRho } from './tgFactor';

describe('tách n = p · q', () => {
  const pairs = [[1229739323n, 1402015859n], [2147483647n, 2147483629n], [3n, 5n], [1000003n, 1000003n]];
  for (const [p, q] of pairs) {
    it(`${p * q}`, () => {
      for (const find of [simpleRho, brentRho]) {
        const { factor } = find(p * q);
        expect(factor === p || factor === q).toBe(true);
      }
    });
  }
});
```

:::

## So với thư viện và chuẩn web

- **Web Crypto** không có phép tách số. Nó cũng không cho bạn số lớn thô.
- **WebAssembly** có số nguyên 64 bit thật, nên viết được Montgomery như TDLib. Đáng làm nếu việc này chạy thường xuyên. Ở Telegram nó chỉ chạy một lần cho mỗi khoá mới.
- **[Bài 45](/blogs/telegram-srp-password)** và **[bài 46](/blogs/telegram-emoji-fingerprint)** dùng `BigInt` cho các bước sau của việc bảo mật.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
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
- **#74 Tách số 62 bit trong vài mili giây** (bài này)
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
