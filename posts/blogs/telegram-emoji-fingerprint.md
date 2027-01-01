---
title: 'Học từ Telegram #46: Bốn emoji bắt kẻ nghe lén, và vì sao phải hứa trước'
description: 'Cuộc gọi Telegram hiện bốn emoji để hai người so với nhau. 12 tỉ khả năng nghe có vẻ nhiều nhưng máy dò được, nên giao thức bắt người gọi cam kết trước khi lộ số.'
date: '2027-01-01T08:42'
series: telegram
seriesOrder: 46
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-emoji-fingerprint.png
tags: ['telegram', 'security', 'cryptography', 'calls', 'protocol']
---

Gọi điện trên Telegram, góc màn hình có bốn emoji. Hai người đọc cho nhau nghe, giống nhau thì không ai đứng giữa nghe lén. Giao diện nhỏ xíu đó trả lời được một câu mà mật mã một mình không trả lời được: khoá này có đúng là khoá với **người kia**, hay là khoá với kẻ đứng giữa?

Nhưng bốn emoji chọn từ 333 cái chỉ có khoảng 12 tỉ khả năng. Với máy tính, đó là con số nhỏ. Kẻ đứng giữa chỉ cần thử khoá cho tới khi emoji hai bên trùng. Điều khiến cách này vẫn an toàn là một bước không thấy trên màn hình: **hứa trước, lộ sau**.

> [!TIP]
> **Tóm tắt**
> - Emoji là dấu vân tay của khoá chung, rút gọn tới mức người đọc được.
> - Rút gọn thì dò được. Kẻ đứng giữa biết số của người gọi trước là có thể thử hàng tỉ số của mình.
> - Người gọi gửi **mã băm** của số mình trước, nhận số của bên kia, rồi mới lộ số thật. Kẻ đứng giữa phải chốt số khi chưa biết gì để dò.
> - Từ "dò thoải mái" còn "một lần đoán": xác suất 1 trên 12 tỉ.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-emoji-fingerprint" title="Demo tg-emoji-fingerprint" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-emoji-fingerprint" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgEmojiFingerprint.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgEmojiFingerprint.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Mallory đứng giữa An và Bình. Để 2 emoji, bấm **Tấn công, không cam kết**: Mallory thử vài nghìn số là hai màn hình hiện cùng emoji, và An với Bình tin là an toàn. Giờ bấm **Tấn công, có cam kết**: Mallory chỉ được đoán một lần, emoji hai bên khác nhau. Tăng số emoji lên để thấy số lần thử tăng theo cấp nhân, nhưng vẫn là chuyện vài giây tới vài phút. Khoá trong demo nhỏ tới mức đồ chơi để bạn thấy được kết quả.

## Telegram làm thế nào?

### Từ khoá ra emoji

Web K: [getEmojisFingerprint](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/calls/helpers/getEmojisFingerprint.ts#L70-L88) băm SHA-256 khoá chung nối với `g_a` (số công khai của người gọi), chia 32 byte thành bốn khúc 8 byte, mỗi khúc chia lấy dư cho số emoji trong bảng.

Chia số 63 bit cho 333 thì phần lệch do chia lấy dư gần như bằng 0. Nếu chỉ dùng 1 byte mỗi emoji thì vài emoji sẽ hay ra hơn hẳn, và số khả năng thật sự ít hơn 333⁴.

Bảng emoji phải **giống hệt** ở mọi ứng dụng, đúng cả thứ tự. Comment trong [emojiFingerprint.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/calls/e2e/emojiFingerprint.ts#L6-L13) nói thẳng việc khớp với các app khác là bài kiểm tra nghiệm thu của cả phần mật mã được chuyển sang TypeScript.

### Lời hứa

Khi có cuộc gọi tới, thứ đầu tiên máy nhận không phải `g_a` mà là mã băm của nó. Trong TDLib, [do_update_call](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/CallActor.cpp#L477):

```cpp
dh_handshake_.set_g_a_hash(call.g_a_hash_.as_slice());
```

Máy người nghe gửi lại `g_b`. Sau đó người gọi mới lộ `g_a`, và máy người nghe kiểm xem nó có khớp mã băm đã nhận không.

### Cuộc gọi nhóm: ai cũng phải hứa

Cuộc gọi nhóm mã hoá đầu cuối có nhiều người, và ai cũng có thể là kẻ dò. Tài liệu [Emoji Generation](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Encryption.md#L146-L168) trong TDLib mô tả hai pha: mỗi người bốc 32 byte ngẫu nhiên và công bố **mã băm**; đợi đủ mọi người rồi mới ai nấy lộ số thật; emoji tính từ tất cả các số gộp lại với mã băm của trạng thái cuộc gọi. Chỉ cần một người bốc số trung thực là không ai điều khiển được kết quả.

## Cơ chế bên dưới

```mermaid
sequenceDiagram
  participant A as An (gọi)
  participant M as Mallory
  participant B as Bình
  A->>M: hash(g_a)
  Note over M: phải gửi hash(g_m) cho Bình<br/>khi chưa biết g_a
  M->>B: hash(g_m)
  B->>M: g_b
  M->>A: g_m2
  A->>M: g_a
  Note over M: giờ mới biết g_a<br/>nhưng g_m đã lỡ hứa
  M->>B: g_m
```

Không có lời hứa, Mallory biết `g_a` và `g_b` rồi thong thả thử `m` cho tới khi hai dãy emoji trùng. Thử 12 tỉ lần với máy thuê theo giờ không đắt. Có lời hứa thì lúc chốt số, Mallory chưa có gì để so.

Đây là lý do bốn emoji đủ dùng trong khi khoá cần 256 bit: bốn emoji không chống dò, chúng chỉ chống **đoán một lần**.

## Viết lại

Dấu vân tay, và cách Mallory dò:

```ts title=src/lib/tgEmojiFingerprint.ts
/** Dấu vân tay tính từ khoá chung và số công khai của người gọi, đổi ra emoji. */
export function fingerprint(shared: bigint, callerPublic: bigint, count: number) {
  let rest = mix(shared, callerPublic);
  return Array.from({ length: count }, () => {
    const index = Number(rest % BigInt(EMOJI.length));
    rest /= BigInt(EMOJI.length);
    return EMOJI[index];
  }).join('');
}

export const commit = (publicValue: bigint) => mix(publicValue, 0xc0331n);

/**
 * Kẻ đứng giữa đã có khoá riêng với mỗi bên. Còn lại một việc: làm hai dãy emoji giống nhau.
 * Không có cam kết thì nó biết trước số của người gọi, nên cứ thử số của mình cho tới khi trùng.
 */
export function* grind(callerPublic: bigint, wanted: string, count: number, batch = 2000) {
  for (let tries = 1; ; tries++) {
    const secret = randomSecret();
    if (fingerprint(powMod(callerPublic, secret), callerPublic, count) === wanted) return { tries, secret };
    if (tries % batch === 0) yield tries;
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgEmojiFingerprint.ts

```ts title=src/lib/tgEmojiFingerprint.ts
/**
 * Bốn emoji để hai người đọc cho nhau nghe, và vì sao phải "cam kết trước". Ý tưởng từ cuộc gọi của Telegram
 * (Web K: lib/calls/helpers/getEmojisFingerprint.ts, TDLib: tde2e/td/e2e/Encryption.md). Viết lại từ đầu.
 * Khoá ở đây nhỏ tới mức đồ chơi, để tấn công chạy xong trong vài giây. Đừng dùng cho việc thật.
 */
export const TOY_P = 2305843009213693951n; // 2^61 − 1, số nguyên tố
export const TOY_G = 7n;
export const EMOJI = [...'🍎🍌🍇🍓🍒🍑🍍🥝🍋🍉🥥🥕🌽🍄🌰🍞🧀🍔🍟🍕🌭🍿🍩🍪🎂🍫🍭🍯🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🦆🦉🐴🦄🐝🐛🦋🐌🐞🐢🐍🐙🦀🐬'];

export function powMod(base: bigint, exponent: bigint) {
  let result = 1n;
  let factor = base % TOY_P;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = (result * factor) % TOY_P;
    factor = (factor * factor) % TOY_P;
  }
  return result;
}

/** Hàm trộn 64 bit cho demo chạy nhanh. Bản thật dùng SHA-256. */
export function mix(...values: bigint[]) {
  let h = 0x9e3779b97f4a7c15n;
  for (const value of values) {
    h = BigInt.asUintN(64, (h ^ value) * 0xbf58476d1ce4e5b9n);
    h ^= h >> 27n;
    h = BigInt.asUintN(64, h * 0x94d049bb133111ebn);
    h ^= h >> 31n;
  }
  return h;
}

export const randomSecret = () => BigInt(Math.floor(Math.random() * 2 ** 52)) + 2n;

/** Dấu vân tay tính từ khoá chung và số công khai của người gọi, đổi ra emoji. */
export function fingerprint(shared: bigint, callerPublic: bigint, count: number) {
  let rest = mix(shared, callerPublic);
  return Array.from({ length: count }, () => {
    const index = Number(rest % BigInt(EMOJI.length));
    rest /= BigInt(EMOJI.length);
    return EMOJI[index];
  }).join('');
}

export const commit = (publicValue: bigint) => mix(publicValue, 0xc0331n);

/**
 * Kẻ đứng giữa đã có khoá riêng với mỗi bên. Còn lại một việc: làm hai dãy emoji giống nhau.
 * Không có cam kết thì nó biết trước số của người gọi, nên cứ thử số của mình cho tới khi trùng.
 */
export function* grind(callerPublic: bigint, wanted: string, count: number, batch = 2000) {
  for (let tries = 1; ; tries++) {
    const secret = randomSecret();
    if (fingerprint(powMod(callerPublic, secret), callerPublic, count) === wanted) return { tries, secret };
    if (tries % batch === 0) yield tries;
  }
}
```

:::

## Đi qua code

- **`grind` là generator** để trang không đứng hình: cứ 2.000 lần thử thì nhả ra một nhịp cho giao diện vẽ số đếm và nghe nút Dừng.
- **Băm kèm `callerPublic`**, không chỉ băm khoá chung, giống bản gốc.
- **Số nguyên tố 2⁶¹ − 1** chọn vì nhân hai số 61 bit bằng BigInt còn nhanh. Khoá cỡ này phá được trong nháy mắt.

**Khác bản gốc:** bảng 60 emoji, hàm trộn 64 bit thay cho SHA-256, khoá 61 bit thay cho 2048 bit. Chỉ có cấu trúc giao thức là giữ nguyên.

## Edge case và cạm bẫy

- **Người dùng không so.** Đây là điểm yếu thật của mọi cách kiểm bằng mắt. Đặt emoji ngay trên màn hình cuộc gọi, và để họ đọc bằng **giọng nói**, vì giọng khó giả hơn chữ.
- **So qua kênh khác, không qua chính kênh đang nghi ngờ.** Chat gửi emoji qua cùng server thì kẻ đứng giữa sửa luôn được.
- **Emoji na ná nhau** (ba loại mặt cười) làm người ta tưởng khớp. Bảng của Telegram chọn hình khác nhau và đọc tên được.
- **Lời hứa phải chứa đủ entropy.** Hứa bằng `hash("kéo")` trong trò oẳn tù tì thì thử ba lần là biết. Phải băm kèm số ngẫu nhiên.

## Dùng trong dự án

"Hứa trước, lộ sau" dùng được cho mọi trò hai người cùng chọn một lúc mà không ai tin ai: oẳn tù tì, đấu giá kín, bốc thăm. Ván 1v1 cần bàn chơi ngẫu nhiên công bằng thì mỗi bên hứa một số, lộ ra, rồi gộp hai số làm hạt giống; không bên nào, kể cả server, chọn được bàn có lợi.

Dấu vân tay bằng emoji thì hợp để ghép thiết bị: máy tính hiện bốn emoji, điện thoại hiện bốn emoji, người dùng xác nhận giống nhau.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgEmojiFingerprint.test.ts
import { describe, expect, it } from 'vitest';
import { EMOJI, TOY_G, commit, fingerprint, grind, powMod, randomSecret } from './tgEmojiFingerprint';

describe('emoji fingerprint', () => {
  it('không có kẻ đứng giữa thì hai bên thấy cùng dãy emoji', () => {
    const [a, b] = [randomSecret(), randomSecret()];
    const A = powMod(TOY_G, a);
    const B = powMod(TOY_G, b);
    expect(fingerprint(powMod(B, a), A, 4)).toBe(fingerprint(powMod(A, b), A, 4));
  });

  it('không có cam kết thì kẻ đứng giữa dò được một emoji sau vài chục lần thử', () => {
    const A = powMod(TOY_G, randomSecret());
    let step = grind(A, EMOJI[3], 1).next();
    expect(step.done).toBe(true);
    const { secret, tries } = step.value as { secret: bigint; tries: number };
    expect(fingerprint(powMod(A, secret), A, 1)).toBe(EMOJI[3]);
    expect(tries).toBeLessThan(2000);
  });

  it('đổi số công khai sau khi cam kết thì bị lộ', () => {
    const A = powMod(TOY_G, randomSecret());
    expect(commit(A) === commit(powMod(TOY_G, randomSecret()))).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **WebRTC** mã hoá sẵn bằng DTLS, nhưng dấu vân tay chứng chỉ đi qua server báo hiệu. Muốn chống server thì phải tự so, đúng như ở đây.
- **Signal** và **WhatsApp** dùng dãy 60 chữ số hoặc mã QR: dài hơn nên không cần bước hứa, đổi lại ít người chịu đọc.
- **ZRTP** (RFC 6189) có đúng cấu trúc này từ trước: hứa trước, rồi so một chuỗi rất ngắn.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#46 Bốn emoji bắt kẻ nghe lén cuộc gọi** (bài này)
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
