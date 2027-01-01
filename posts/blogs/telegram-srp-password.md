---
title: 'Học từ Telegram #45: Mật khẩu không bao giờ rời máy, server vẫn kiểm được (SRP)'
description: 'Mật khẩu hai lớp của Telegram không được gửi lên server, kể cả dạng băm. Giao thức SRP chứng minh "tôi biết mật khẩu" mà người nghe lén lẫn server đều không lấy lại được nó.'
date: '2027-01-01T08:40'
series: telegram
seriesOrder: 45
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-srp-password.png
tags: ['telegram', 'security', 'cryptography', 'authentication', 'webcrypto']
---

Gần như mọi trang web gửi mật khẩu lên server, qua HTTPS, rồi server băm và so. Nghĩa là trong một khoảnh khắc server cầm mật khẩu thật. Một dòng log lỡ tay, một thư viện bị cài mã độc ở phía server, và nó lộ.

Mật khẩu hai lớp của Telegram thì khác: nó **không rời máy**, kể cả dưới dạng mã băm. Server chỉ giữ một con số để kiểm tra, và con số đó không dùng để đăng nhập được. Giao thức tên là SRP, có từ 1998, và cả hai bản web đều tự viết nó bằng BigInt.

> [!TIP]
> **Tóm tắt**
> - Server giữ `v = g^x mod p`, với `x` là mật khẩu đã băm chậm. Từ `v` không tính ngược ra `x` được.
> - Mỗi lần đăng nhập, hai bên trao đổi hai số ngẫu nhiên và cùng tính ra **một khoá chung**. Chỉ người biết `x` mới tính đúng.
> - Client gửi mã băm của khoá đó làm bằng chứng. Nghe lén rồi gửi lại cũng vô ích, vì lần sau số ngẫu nhiên khác.
> - Phải kiểm số bên kia gửi. Nhận `A = 0` mà không từ chối thì ai cũng đăng nhập được.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-srp-password" title="Demo tg-srp-password" loading="lazy" style="height: 580px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-srp-password" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgSrp.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgSrp.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm đăng ký, rồi đăng nhập. Log là **toàn bộ** những gì đi qua mạng giả: không có mật khẩu, không có mã băm của nó. Sửa một chữ trong mật khẩu rồi đăng nhập lại để thấy bằng chứng sai. Nút phát lại gửi đúng những gì nghe lén được ở lần trước, và bị từ chối. Toàn bộ phép tính là thật, với số nguyên tố 2048 bit, chạy bằng BigInt trong trang. Dù vậy, đừng gõ mật khẩu đang dùng vào một trang demo.

## Telegram làm thế nào?

### Băm chậm trước đã

[computeHash](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/Password.ts#L91-L98) trong Web A trộn mật khẩu với hai muối, rồi PBKDF2:

```ts
const hash1 = await sha256(concat(algo.salt1, bufferFromUtf8(password), algo.salt1));
const hash2 = await sha256(concat(algo.salt2, hash1, algo.salt2));
const hash3 = await pbkdf2sha512(hash2, algo.salt1, 100000);
return sha256(concat(algo.salt2, hash3, algo.salt2));
```

100.000 vòng là để ai lấy trộm được cơ sở dữ liệu cũng phải đoán rất chậm. Việc này chạy trên **máy người dùng**, nên server không tốn CPU, và cũng không bị ai dùng form đăng nhập để làm nghẽn.

### Trả lời thử thách

[computeCheck](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/Password.ts#L120-L196) nhận số `B` từ server và trả về đúng ba thứ: mã phiên, `A` và `M1`. Đọc hàm này, phần đáng học nhất là những chỗ **từ chối**:

- `g` và `p` phải nằm trong danh sách đã biết ([so với số nguyên tố cho sẵn](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/Password.ts#L36-L41)). Nếu không, một server giả có thể đưa số `p` yếu để dò mật khẩu.
- `B` phải lớn hơn 0 và nhỏ hơn `p`.
- `A` và `g^b` phải đủ xa hai đầu: [isGoodModExpFirst](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/Password.ts#L57-L69) đòi cả số đó lẫn hiệu của nó với `p` dài ít nhất 1984 bit. `A` không đạt thì bốc số ngẫu nhiên khác.

## Cơ chế bên dưới: hai đường tới cùng một số

```mermaid
sequenceDiagram
  participant C as Máy bạn (biết x)
  participant S as Server (giữ v = g^x)
  S->>C: muối, B = k·v + g^b
  Note over C: A = g^a
  Note over C: S = (B − k·g^x)^(a + u·x)
  Note over S: S = (A · v^u)^b
  C->>S: A, M1 = hash(A, B, hash(S))
  Note over S: tự tính M1, so
```

Bên client, `B − k·g^x` còn lại `g^b`, nên kết quả là `g^(b·(a + u·x))`. Bên server, `A · v^u` là `g^(a + u·x)`, mũ `b` ra đúng số đó. Người nghe lén có `A` và `B` nhưng thiếu cả `a`, `b` lẫn `x`.

Server cộng `k·v` vào `B` để một kẻ giả làm server không thử được hai mật khẩu trong một lần. `u` là mã băm của `A` và `B`, để kẻ trộm được `v` không chọn `A` theo ý nó.

## Viết lại

Phía máy người dùng:

```ts title=src/lib/tgSrp.ts
/** Phía client: có mật khẩu, nhận salt và B, trả A cùng bằng chứng. Mật khẩu không nằm trong kết quả. */
export async function answerChallenge(password: string, { salt, iterations }: Omit<Account, 'verifier'>, B: bigint) {
  if (!isSafe(B % P)) throw new Error('Server gửi B không an toàn');
  const x = await secretExponent(password, salt as Uint8Array<ArrayBuffer>, iterations);
  const k = await multiplier();
  const a = random();
  const A = modPow(G, a, P);
  const u = fromBytes(await hash(toBytes(A), toBytes(B)));
  const base = (((B - k * modPow(G, x, P)) % P) + P) % P;
  const shared = modPow(base, a + u * x, P);
  return { A, M1: await proof(A, B, await hash(toBytes(shared))) };
}
```

Phía server, chỉ có verifier:

```ts title=src/lib/tgSrp.ts
/** Phía server: gửi B, rồi kiểm bằng chứng M1. */
export async function startServer({ verifier }: Account) {
  const k = await multiplier();
  const b = random();
  const B = (k * verifier + modPow(G, b, P)) % P;
  return {
    B,
    async check(A: bigint, M1: Uint8Array) {
      if (!isSafe(A % P)) return false; // A = 0 hoặc bội của P thì khoá chung là 0, ai cũng vào được
      const u = fromBytes(await hash(toBytes(A), toBytes(B)));
      const shared = modPow(A * modPow(verifier, u, P), b, P);
      return sameBytes(M1, await proof(A, B, await hash(toBytes(shared))));
    },
  };
}
```

::: spoiler Xem toàn bộ src/lib/tgSrp.ts

```ts title=src/lib/tgSrp.ts
/**
 * Đăng nhập bằng mật khẩu mà mật khẩu không rời máy: giao thức SRP. Theo cách Telegram dùng cho mật khẩu
 * hai lớp (Web A: lib/gramjs/Password.ts). Viết lại từ đầu bằng BigInt và WebCrypto, để học, không phải để dùng thật.
 */
/** Số nguyên tố 2048 bit của nhóm 14, RFC 3526. */
export const P = BigInt(
  '0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
    'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
    'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
    '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
    'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
    '15728E5A8AACAA68FFFFFFFFFFFFFFFF',
);
export const G = 2n;
const SIZE = 256;

export function modPow(base: bigint, exponent: bigint, modulus: bigint) {
  let result = 1n;
  let factor = base % modulus;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
  }
  return result;
}

export function toBytes(value: bigint, size = SIZE) {
  const hex = value.toString(16).padStart(size * 2, '0');
  return Uint8Array.from({ length: size }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}
export const fromBytes = (bytes: Uint8Array) =>
  BigInt(`0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`);

export async function hash(...parts: Uint8Array[]) {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return new Uint8Array(await crypto.subtle.digest('SHA-256', joined));
}

const random = () => fromBytes(crypto.getRandomValues(new Uint8Array(32)));
const multiplier = async () => fromBytes(await hash(toBytes(P), toBytes(G)));

/** Mật khẩu -> số x. Cố tình chậm, để ai lấy được verifier cũng đoán rất chậm. */
async function secretExponent(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt, iterations }, key, 512);
  return fromBytes(await hash(salt, new Uint8Array(bits), salt));
}

/** Thứ duy nhất server giữ: g^x. Không suy ngược ra x, và cũng không dùng nó để đăng nhập được. */
export async function createVerifier(password: string, iterations = 100_000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt, iterations, verifier: modPow(G, await secretExponent(password, salt, iterations), P) };
}
export type Account = Awaited<ReturnType<typeof createVerifier>>;

const proof = (A: bigint, B: bigint, K: Uint8Array) => hash(toBytes(A), toBytes(B), K);
const isSafe = (value: bigint) => value > 1n && value < P - 1n;
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0;

/** Phía server: gửi B, rồi kiểm bằng chứng M1. */
export async function startServer({ verifier }: Account) {
  const k = await multiplier();
  const b = random();
  const B = (k * verifier + modPow(G, b, P)) % P;
  return {
    B,
    async check(A: bigint, M1: Uint8Array) {
      if (!isSafe(A % P)) return false; // A = 0 hoặc bội của P thì khoá chung là 0, ai cũng vào được
      const u = fromBytes(await hash(toBytes(A), toBytes(B)));
      const shared = modPow(A * modPow(verifier, u, P), b, P);
      return sameBytes(M1, await proof(A, B, await hash(toBytes(shared))));
    },
  };
}

/** Phía client: có mật khẩu, nhận salt và B, trả A cùng bằng chứng. Mật khẩu không nằm trong kết quả. */
export async function answerChallenge(password: string, { salt, iterations }: Omit<Account, 'verifier'>, B: bigint) {
  if (!isSafe(B % P)) throw new Error('Server gửi B không an toàn');
  const x = await secretExponent(password, salt as Uint8Array<ArrayBuffer>, iterations);
  const k = await multiplier();
  const a = random();
  const A = modPow(G, a, P);
  const u = fromBytes(await hash(toBytes(A), toBytes(B)));
  const base = (((B - k * modPow(G, x, P)) % P) + P) % P;
  const shared = modPow(base, a + u * x, P);
  return { A, M1: await proof(A, B, await hash(toBytes(shared))) };
}
```

:::

## Đi qua code

- **`isSafe(A % P)`** chặn đường tấn công kinh điển. Client gửi `A = 0` (hoặc `p`, `2p`) thì server tính khoá chung là 0, kẻ không biết mật khẩu cũng tính được 0. Test có đủ bốn giá trị.
- **Cộng thêm `P` trước khi lấy dư** ở `base`: `%` của JavaScript giữ dấu âm, và số mũ của một số âm ra kết quả sai.
- **`toBytes` luôn đủ 256 byte.** Một số có byte đầu bằng 0 mà cắt đi thì hai bên băm ra khác nhau. Lỗi này chỉ lộ ra một trong 256 lần đăng nhập, rất khó tìm.
- **`sameBytes` duyệt hết mảng** dù đã thấy khác, để thời gian so không tiết lộ đúng được mấy byte.

**Khác bản gốc:** dùng nhóm số nguyên tố công khai trong RFC 3526 thay cho `p` của Telegram, một muối thay vì hai, và công thức `M1` gọn hơn. Hai bên khác công thức là không nói chuyện được với nhau, nên bản này không đăng nhập được vào Telegram.

## Edge case và cạm bẫy

- **SRP không chống được mã độc trong trang.** Trang web tải code từ chính server đó mỗi lần mở. Server bị chiếm thì nó gửi code đọc mật khẩu luôn. SRP có giá trị rõ nhất ở app cài sẵn, và ở việc mật khẩu không lọt vào log.
- **BigInt không chạy trong thời gian cố định.** Ai đo được rất chính xác thời gian tính có thể suy ra vài bit. Với mật mã thật, dùng thư viện đã được kiểm tra.
- **Cơ sở dữ liệu lộ thì vẫn dò được mật khẩu yếu**, chỉ là chậm.
- **Muối cho tài khoản không tồn tại:** nếu server báo ngay "không có tài khoản" thì lộ ai đã đăng ký. Trả muối giả nhưng cố định theo tên.

## Dùng trong dự án

Với trang mới, hãy nghĩ tới **passkey** trước: cũng không gửi bí mật lên server, lại chống được trang giả mạo. SRP hợp khi bắt buộc dùng mật khẩu và không muốn server chạm vào nó, ví dụ mật khẩu đồng thời dùng để mã hoá dữ liệu của người dùng.

Còn ba thói quen kiểm số, đệm đủ byte và so không rẽ nhánh thì dùng được cho mọi chỗ làm việc với mật mã.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgSrp.test.ts
import { describe, expect, it } from 'vitest';
import { P, answerChallenge, createVerifier, startServer } from './tgSrp';

describe('srp', () => {
  it('đúng mật khẩu thì vào được, sai thì không', async () => {
    const account = await createVerifier('mưa rào tháng bảy', 1000);
    for (const [password, ok] of [
      ['mưa rào tháng bảy', true],
      ['mưa rào tháng tám', false],
    ] as const) {
      const server = await startServer(account);
      const { A, M1 } = await answerChallenge(password, account, server.B);
      expect(await server.check(A, M1)).toBe(ok);
    }
  });

  it('chép lại lần đăng nhập cũ thì vô dụng', async () => {
    const account = await createVerifier('x', 1000);
    const first = await startServer(account);
    const recorded = await answerChallenge('x', account, first.B);
    const second = await startServer(account);
    expect(await second.check(recorded.A, recorded.M1)).toBe(false);
  });

  it('A là bội của P thì bị từ chối', async () => {
    const server = await startServer(await createVerifier('x', 1000));
    expect(await server.check(0n, new Uint8Array(32))).toBe(false);
    expect(await server.check(P * 2n, new Uint8Array(32))).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **WebAuthn / passkey** là chuẩn của trình duyệt, khoá nằm trong phần cứng hoặc trình quản lý mật khẩu.
- **OPAQUE** là thế hệ sau của SRP, giấu được cả muối, đã có bản RFC 9807.
- **Thư viện:** `secure-remote-password` và `tssrp6a` trên npm cài SRP-6a đầy đủ.
- **Web K** có bản riêng ở [srp.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/crypto/srp.ts), cùng giao thức, chạy trong worker mật mã.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#45 Mật khẩu không bao giờ rời máy: SRP** (bài này)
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
