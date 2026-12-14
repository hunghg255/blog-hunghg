---
title: 'Học từ Facebook #150: Một trình phát, nhiều chỗ hiển thị, dời video mà không phát lại từ đầu'
description: 'Bấm vào video trong bảng tin để mở chế độ xem lớn, rồi đóng lại: nếu mỗi chỗ render một thẻ video riêng thì video tải lại và tua về đầu. Facebook giữ một sổ đăng ký các chỗ đang mượn từng video, chọn chỗ hiện tại theo ưu tiên và số thứ tự, render trình phát qua portal vào một div tách rời rồi dời div đó giữa các chỗ, và giữ chỗ vừa gỡ thêm 10 giây để kịp chuyển trang. Bài này đọc GlobalVideoPortsManager và phần portal của nó, viết lại sổ đăng ký thành hàm thuần, và so cách dời bằng insertBefore với Element.moveBefore.'
date: '2026-12-14T01:40'
series: facebook
seriesOrder: 150
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-portable-video-places.png
tags: ['facebook', 'video', 'react', 'dom', 'portal']
---

Một video trong bảng tin đang phát ở giây thứ 12. Người dùng bấm vào để mở chế độ xem lớn. Nếu chế độ xem lớn render một `<video>` mới thì video phải tải lại, có lúc màn hình đen, và bắt đầu từ đầu hoặc phải tua tới giây 12. Đóng chế độ xem lớn, bảng tin lại render `<video>` của nó: thêm một lần tải và tua nữa.

Trong React, đổi chỗ một phần tử trong cây (từ nhánh bảng tin sang nhánh hộp thoại) là unmount ở chỗ cũ và mount ở chỗ mới. `key` không giúp được khi cha khác nhau. Muốn **cùng một** thẻ `<video>` đi theo người dùng thì phải đưa nó ra khỏi luồng render bình thường.

Facebook làm việc này bằng một nhóm module gọi là "global video ports": `GlobalVideoPortsManager` giữ sổ đăng ký, `GlobalVideoPortsPortaler.react` lo render và dời. Bài này đọc chúng và viết lại.

> [!TIP]
> **Tóm tắt**
> - **Chỗ (place) mượn video**: mỗi nơi muốn hiện một video đăng ký một chỗ với id video. Một video có thể có nhiều chỗ mượn cùng lúc.
> - **Chỗ hiện tại**: chỗ được ưu tiên (nếu còn), không thì chỗ có **số thứ tự** lớn nhất, tức là chỗ đăng ký sau cùng. Cập nhật một chỗ không đổi số thứ tự của nó.
> - **Render một lần, dời nhiều lần**: trình phát được render qua portal vào một `div` tạo một lần và không gắn cố định ở đâu. Chỗ hiện tại gắn `div` đó vào khung của mình; các chỗ khác hiện khung giữ chỗ cùng kích thước.
> - **Giữ chỗ cuối thêm 10 giây**: gỡ chỗ cuối cùng của một video thì không xoá ngay mà đánh dấu "đã gỡ" kèm thời điểm; quá 10 giây mới dọn. Lúc chuyển trang, chỗ cũ thường unmount trước khi chỗ mới mount.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/portable-video" title="Demo portable-video" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/portable-video" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/portableVideo.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/portableVideo.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có ba chỗ (bảng tin, cửa sổ nổi, xem lớn) và một đồng hồ dài 10 giây làm video. Bật tắt các chỗ để thấy video dời mà thời gian không về 0. Bảng bên cạnh dùng cách thường, mỗi chỗ một `<video>` có `key`, để so: mỗi lần đổi chỗ, đồng hồ bắt đầu lại.

## Facebook làm thế nào?

### Trạng thái

Trạng thái của manager gồm ba phần:

- `places`: bảng từ id chỗ tới thông tin chỗ: video đang mượn (`currentVideoID`), khung DOM của chỗ (`portablePlaceContainer`), hàm vẽ khung giữ chỗ, kích thước gốc của video, trạng thái toàn màn hình, số thứ tự (`sequenceNumber`), và `unlinkedAtTimestampMs`.
- `videos`: bảng từ id video tới chỗ được ưu tiên (`preferredPlaceID`) và vài thông tin về chỗ trước đó.
- `placesSequenceNumberNext`: số thứ tự sẽ cấp cho chỗ mới.

Mọi thay đổi đi qua một hàm cập nhật nhận trạng thái cũ và trả trạng thái mới (dạng reducer), dùng các hàm `addToMap` và `removeFromMap` trả bản sao. Không đổi gì thì trả lại đúng đối tượng cũ để React không render lại.

### addOrUpdatePlace

- Chỗ đã có và chưa bị đánh dấu "đã gỡ" giữ số thứ tự cũ. Chỗ mới, hoặc chỗ đã gỡ nay quay lại, nhận số kế tiếp.
- Nếu chỗ này mượn một video, mọi chỗ "đã gỡ" khác đang giữ video đó bị xoá: đã có chỗ thật thì không cần chỗ tạm nữa.
- Nếu chỗ chuyển sang **không** mượn video nào, và video cũ không còn chỗ nào mượn, video cũ bị xoá khỏi bảng `videos`.

Lưu ý nhánh cuối: chỉ khi chỗ chuyển sang không video. Một chỗ đổi thẳng từ video A sang video B thì ngay sau lần cập nhật đó A vẫn nằm trong bảng `videos`. Nó được dọn ở lần cập nhật kế tiếp, nhờ bước thu gom nói ở dưới (khi cờ tính năng bật). Bản viết lại dọn ngay trong cùng lần cập nhật.

### removePlace

Nếu chỗ bị gỡ là chỗ cuối cùng (không tính chỗ đã gỡ) đang mượn video, manager không xoá mà ghi `unlinkedAtTimestampMs = Date.now()`. Hành vi này nằm sau một cờ tính năng; tắt cờ thì xoá ngay. Hằng số `UNLINKED_PLACE_TIMEOUT_MS = 1e4` được xuất ra.

Việc dọn không dùng bộ hẹn giờ. Khi cờ bật, hàm cập nhật trạng thái được bọc lại: **trước mỗi lần cập nhật**, một bước thu gom chạy trên trạng thái cũ, xoá chỗ đã gỡ quá 10 giây và xoá video không còn chỗ nào mượn. Có thêm một phương thức `collectGarbage` chỉ chạy bước đó với hàm cập nhật không đổi gì. Tức là chỗ quá hạn chỉ biến mất khi có thay đổi tiếp theo hoặc khi ai đó gọi thu gom.

### Chọn chỗ hiện tại

`selectCurrentPlaceFromThesePlaces` nhận danh sách chỗ đang mượn một video: nếu chỗ được ưu tiên có trong danh sách thì chọn nó, không thì chọn chỗ có số thứ tự lớn nhất. Ý tưởng: chỗ mở sau cùng (hộp thoại xem lớn) thường là chỗ người dùng đang nhìn.

### Portal và div tách rời

Phần đẹp nhất nằm trong `GlobalVideoPortsPortaler.react`, render một lần cho mỗi video:

1. Khi mount, nó tạo **một** `div` (qua `useState` với hàm khởi tạo, nên chỉ tạo một lần). `div` này không nằm trong cây React của bất kỳ chỗ nào.
2. Trình phát được render bằng `createPortal(player, div)`. Cây React của trình phát sống dưới portaler, không dưới chỗ nào, nên chỗ đổi thì trình phát **không** unmount.
3. Với mỗi chỗ đang mượn video, portaler render một portal khác vào khung của chỗ đó: chỗ hiện tại nhận một thành phần gắn `div` vào khung (dời DOM); các chỗ khác nhận khung giữ chỗ với kích thước gốc của video.

Chi tiết tinh tế: trình phát được render theo chỗ hiện tại **tính cả** chỗ đã gỡ, còn `div` được gắn vào chỗ hiện tại **bỏ qua** chỗ đã gỡ. Trong 10 giây sau khi chỗ cuối bị gỡ, trình phát vẫn sống (vẫn giữ buffer, thời điểm phát) trong `div` không gắn đâu cả. Chỗ mới mount trong khoảng đó nhận lại đúng trình phát cũ.

## Bên trong: vì sao dời DOM mà video không dừng

Theo đặc tả HTML, khi một phần tử media bị gỡ khỏi document, trình duyệt **đợi tới lúc ổn định** (sau khi tác vụ hiện tại chạy xong) rồi mới kiểm tra lại: nếu phần tử đã được gắn lại vào document thì không làm gì; nếu không thì tạm dừng. Nghĩa là gỡ và gắn lại **trong cùng một tác vụ** (như `insertBefore` sang chỗ mới) thì video tiếp tục phát. Phần tử không bị huỷ nên buffer và `currentTime` vẫn còn.

Nếu `div` bị bỏ ra ngoài document lâu hơn (như trong 10 giây giữ chỗ), video sẽ tạm dừng nhưng vẫn còn nguyên dữ liệu; gắn lại thì có thể phát tiếp từ đúng chỗ.

`Element.moveBefore()`, có từ Chrome 133, dời phần tử mà **không** gỡ ra rồi gắn lại: iframe không tải lại, animation CSS không chạy lại, focus không mất. Với video, `insertBefore` đồng bộ đã đủ; `moveBefore` có ích hơn khi trình phát nằm trong iframe (video nhúng).

## Viết lại

::: spoiler `src/lib/portableVideo.ts`: sổ đăng ký chỗ dạng hàm thuần, chọn chỗ hiện tại, dời phần tử

```ts
/**
 * Một video, nhiều "chỗ" (place): bảng tin, cửa sổ nổi, chế độ xem lớn.
 * Chỉ có một thẻ <video>; nó được dời sang chỗ đang "giữ" video mà không
 * tải lại, không tua về đầu. Ý tưởng từ GlobalVideoPortsManager của Facebook;
 * đây là bản viết lại, không phải mã của Meta.
 */

export interface Place {
  id: string;
  videoId: string | null;
  /** Số thứ tự lúc chỗ này được thêm; cập nhật lại không đổi số. */
  seq: number;
  /** Khác null: chỗ đã gỡ nhưng còn giữ tạm để video chưa bị huỷ. */
  unlinkedAt: number | null;
}

export interface VideoState {
  id: string;
  preferredPlaceId: string | null;
}

export interface PortsState {
  places: ReadonlyMap<string, Place>;
  videos: ReadonlyMap<string, VideoState>;
  nextSeq: number;
}

/** Bản gốc xuất hằng số này: chỗ đã gỡ được giữ tạm 10 giây. */
export const UNLINKED_PLACE_TIMEOUT_MS = 10_000;

export function createPorts(): PortsState {
  return { places: new Map(), videos: new Map(), nextSeq: 0 };
}

const isUnlinked = (p: Place) => p.unlinkedAt !== null;

export function borrowers(s: PortsState, videoId: string, includeUnlinked = false): Place[] {
  return [...s.places.values()].filter((p) => p.videoId === videoId && (includeUnlinked || !isUnlinked(p)));
}

/** Thêm hoặc cập nhật một chỗ. Chỗ mới nhận số thứ tự kế tiếp; chỗ cũ giữ số. */
export function addOrUpdatePlace(s: PortsState, placeId: string, videoId: string | null): PortsState {
  const places = new Map(s.places);
  const videos = new Map(s.videos);
  const existing = places.get(placeId) ?? null;
  const keepSeq = existing !== null && !isUnlinked(existing);
  const seq = keepSeq ? existing.seq : s.nextSeq;
  const nextSeq = keepSeq ? s.nextSeq : s.nextSeq + 1;

  if (videoId !== null) {
    // Có chỗ thật mượn video rồi thì bỏ các chỗ tạm giữ.
    for (const p of borrowers(s, videoId, true)) if (isUnlinked(p) && p.id !== placeId) places.delete(p.id);
  }
  places.set(placeId, { id: placeId, videoId, seq, unlinkedAt: null });

  const previous = existing?.videoId ?? null;
  if (previous !== null && previous !== videoId) {
    const left = [...places.values()].some((p) => p.videoId === previous);
    if (!left) videos.delete(previous);
  }
  if (videoId !== null && !videos.has(videoId)) videos.set(videoId, { id: videoId, preferredPlaceId: null });
  return { places, videos, nextSeq };
}

/**
 * Gỡ một chỗ. Nếu đó là chỗ cuối còn giữ video thì không xoá hẳn mà đánh dấu
 * "đã gỡ": lúc chuyển trang, chỗ cũ thường unmount trước khi chỗ mới mount.
 */
export function removePlace(s: PortsState, placeId: string, now: number, keepLast = true): PortsState {
  const p = s.places.get(placeId);
  if (!p) return s;
  const places = new Map(s.places);
  const videos = new Map(s.videos);
  const others = p.videoId === null ? [] : borrowers(s, p.videoId).filter((x) => x.id !== placeId);
  if (p.videoId !== null && others.length === 0 && keepLast && !isUnlinked(p)) {
    places.set(placeId, { ...p, unlinkedAt: now });
  } else {
    places.delete(placeId);
    if (p.videoId !== null && ![...places.values()].some((x) => x.videoId === p.videoId)) videos.delete(p.videoId);
  }
  return { places, videos, nextSeq: s.nextSeq };
}

export function setPreferredPlace(s: PortsState, videoId: string, placeId: string | null): PortsState {
  const v = s.videos.get(videoId);
  if (!v) return s;
  const valid = placeId !== null && s.places.get(placeId)?.videoId === videoId ? placeId : null;
  const videos = new Map(s.videos);
  videos.set(videoId, { ...v, preferredPlaceId: valid });
  return { ...s, videos };
}

/** Chỗ đang hiển thị video: chỗ được ưu tiên nếu còn, không thì chỗ thêm sau cùng. */
export function currentPlace(s: PortsState, videoId: string): Place | null {
  const v = s.videos.get(videoId);
  if (!v) return null;
  const list = borrowers(s, videoId).sort((a, b) => a.seq - b.seq);
  return list.find((p) => p.id === v.preferredPlaceId) ?? list[list.length - 1] ?? null;
}

/** Xoá chỗ tạm giữ quá hạn, cùng video không còn ai giữ. */
export function pruneUnlinked(s: PortsState, now: number, timeoutMs = UNLINKED_PLACE_TIMEOUT_MS): PortsState {
  const expired = [...s.places.values()].filter((p) => isUnlinked(p) && now - (p.unlinkedAt as number) >= timeoutMs);
  if (expired.length === 0) return s;
  const places = new Map(s.places);
  const videos = new Map(s.videos);
  for (const p of expired) places.delete(p.id);
  for (const id of [...videos.keys()]) if (![...places.values()].some((p) => p.videoId === id)) videos.delete(id);
  return { places, videos, nextSeq: s.nextSeq };
}

/* ---------- Dời phần tử DOM mà không mất trạng thái ---------- */

export type MoveMethod = 'moveBefore' | 'insertBefore';

type MoveCapable = Node & { moveBefore?: (node: Node, child: Node | null) => void };

/**
 * Dời `el` vào `parent`. Có Element.moveBefore (Chrome 133+) thì dùng: phần tử
 * giữ nguyên trạng thái kể cả iframe. Không có thì insertBefore đồng bộ: thẻ
 * <video> bị gỡ rồi gắn lại trong cùng một tác vụ nên vẫn tiếp tục phát.
 */
export function moveElement(el: Element, parent: Element, before: Node | null = null, allowMoveBefore = true): MoveMethod {
  const p = parent as MoveCapable;
  if (allowMoveBefore && typeof p.moveBefore === 'function' && el.isConnected && parent.isConnected) {
    try {
      p.moveBefore(el, before);
      return 'moveBefore';
    } catch {
      // khác document hoặc không hợp lệ: rơi xuống cách cũ
    }
  }
  parent.insertBefore(el, before);
  return 'insertBefore';
}
```

:::

## Đi qua code

- **`PortsState`** chỉ giữ phần cần cho logic: chỗ (id, video, số thứ tự, thời điểm gỡ), video (chỗ ưu tiên) và số thứ tự kế tiếp. Kích thước, hàm vẽ giữ chỗ, khung DOM là việc của lớp render.
- **`addOrUpdatePlace`** giữ số thứ tự cho chỗ đang sống, cấp số mới cho chỗ mới hoặc quay lại, xoá các chỗ tạm của cùng video, và dọn video cũ khi chỗ đổi sang video khác hoặc không video.
- **`removePlace`** đánh dấu "đã gỡ" khi đó là chỗ sống cuối cùng của video; còn chỗ khác thì xoá hẳn. Gỡ một chỗ đã gỡ thì xoá hẳn.
- **`currentPlace`** sắp các chỗ sống theo số thứ tự, trả chỗ ưu tiên nếu còn, không thì chỗ cuối.
- **`pruneUnlinked(state, now, timeout)`** xoá chỗ tạm quá hạn và video không còn ai giữ, giống bước thu gom của bản gốc. Bên gọi tự chọn lúc chạy: trước mỗi cập nhật như bản gốc, hoặc bằng bộ hẹn giờ như demo, rồi huỷ phần tử video khi video biến mất khỏi trạng thái. Dùng bộ hẹn giờ thì video bị huỷ đúng hạn thay vì đợi thay đổi kế tiếp.
- **`moveElement`** dùng `moveBefore` nếu trình duyệt có và cả hai phần tử đang trong document, không thì `insertBefore`. Trả về cách đã dùng để demo hiển thị.

Demo áp cách của portaler theo kiểu không cần React portal: thẻ `<video>` được tạo một lần trong `useEffect`, ngoài cây React. Một layout effect dời nó vào khung của chỗ hiện tại, hoặc vào một `div` ẩn khi chỉ còn chỗ tạm. Trước khi unmount khung đang chứa video, demo dời video ra `div` ẩn trước, để React không gỡ nó cùng khung.

## Tại sao không làm cách khác?

- **Mỗi chỗ một `<video>`, đồng bộ `currentTime` khi đổi chỗ.** Vẫn phải tải lại (trừ khi trình duyệt cache được), vẫn có khung hình đen, và mất buffer. Với stream DASH dùng MediaSource, phải dựng lại cả `SourceBuffer` (xem [#95](/blogs/facebook-sourcebuffer-video-sync)).
- **Picture-in-Picture của trình duyệt.** Giải quyết riêng trường hợp cửa sổ nổi, không giúp chế độ xem lớn trong trang. Document Picture-in-Picture cho đưa cả DOM vào cửa sổ nổi, nhưng chỉ có trên Chromium.
- **Một `<video>` cố định, định vị tuyệt đối đè lên chỗ hiện tại.** Không phải dời DOM, nhưng phải đồng bộ vị trí theo cuộn và resize mỗi khung hình, và video không bị cắt bởi `overflow` của chỗ. Dời DOM để trình duyệt tự lo bố cục.
- **Giữ trình phát trong một cây React cha chung, truyền xuống bằng context.** Trình phát vẫn phải nằm ở một chỗ trong DOM; context không dời DOM.

## Edge case và cạm bẫy

- **Thứ tự unmount và mount.** Đóng hộp thoại: hộp thoại unmount (gỡ chỗ), bảng tin có thể mount lại sau đó một chút (khi danh sách được render lại). Không có thời gian giữ chỗ thì video bị huỷ giữa hai bước. 10 giây là con số của bản gốc; demo cho đổi giữa 4 và 10 giây.
- **React gỡ phần tử lạ.** Khung của chỗ do React quản lý; phần tử video được gắn thêm bằng tay. Khi khung unmount, React gỡ cả khung khỏi DOM, kéo theo video. Phải dời video ra trước, hoặc như bản gốc, để khung chỉ là nơi gắn và giữ trình phát trong portal riêng.
- **Hai chỗ cùng hiện.** Cả bảng tin và hộp thoại cùng mượn một video: chỉ một chỗ có video, chỗ kia phải vẽ khung giữ chỗ cùng tỉ lệ để bố cục không nhảy. Bản gốc lưu kích thước gốc của video cho việc đó.
- **Âm thanh và tự phát.** Video dời sang chỗ mới mang theo trạng thái tắt tiếng. Luật tự phát ([#113](/blogs/facebook-video-autoplay-rules)) và quản lý âm thanh ([#108](/blogs/facebook-audio-manager-one-sound)) nên đọc theo chỗ hiện tại.
- **Toàn màn hình.** Phần tử đang ở chế độ toàn màn hình mà bị dời thì trình duyệt thoát toàn màn hình. Bản gốc lưu bộ điều khiển toàn màn hình theo từng chỗ.

## Dùng trong dự án

```ts
let ports = createPorts();
const video = document.createElement('video');

function render() {
  const p = currentPlace(ports, 'clip-1');
  const slot = p ? document.querySelector(`[data-slot="${p.id}"]`) : parking;
  if (slot && video.parentElement !== slot) moveElement(video, slot);
}

ports = addOrUpdatePlace(ports, 'feed', 'clip-1');
render();
// mở xem lớn
ports = addOrUpdatePlace(ports, 'viewer', 'clip-1');
render(); // video dời sang viewer
// đóng xem lớn
ports = removePlace(ports, 'viewer', Date.now());
render(); // về lại feed, vẫn đang phát
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { addOrUpdatePlace, createPorts, currentPlace, pruneUnlinked, removePlace } from './portableVideo';

test('chỗ mở sau cùng là chỗ hiện tại, đóng thì về chỗ cũ', () => {
  let s = addOrUpdatePlace(createPorts(), 'feed', 'v');
  s = addOrUpdatePlace(s, 'viewer', 'v');
  expect(currentPlace(s, 'v')?.id).toBe('viewer');
  s = removePlace(s, 'viewer', 0);
  expect(currentPlace(s, 'v')?.id).toBe('feed');
});

test('chỗ cuối được giữ tạm 10 giây', () => {
  let s = addOrUpdatePlace(createPorts(), 'feed', 'v');
  s = removePlace(s, 'feed', 1000);
  expect(s.videos.has('v')).toBe(true);
  expect(pruneUnlinked(s, 10_999).videos.has('v')).toBe(true);
  expect(pruneUnlinked(s, 11_000).videos.has('v')).toBe(false);
});

test('đổi video thì dọn video cũ', () => {
  let s = addOrUpdatePlace(createPorts(), 'feed', 'a');
  s = addOrUpdatePlace(s, 'feed', 'b');
  expect([...s.videos.keys()]).toEqual(['b']);
});
```

:::

## So với thư viện và chuẩn web

- **`Element.moveBefore()`** là API DOM mới để dời phần tử giữ nguyên trạng thái; kiểm tra hỗ trợ trước khi dùng.
- **React portal** (`createPortal`) là công cụ bản gốc dùng: render cây con vào một nút DOM bất kỳ mà vẫn giữ context và sự kiện của cây React.
- **Thư viện "reverse portal"** (như `react-reverse-portal`) đóng gói đúng ý tưởng này: render một lần vào nút tách rời, rồi gắn nút đó vào chỗ cần.
- Trong series: [#57](/blogs/facebook-video-command-queue) (hàng đợi lệnh video), [#108](/blogs/facebook-audio-manager-one-sound) (một tiếng cho cả trang), [#113](/blogs/facebook-video-autoplay-rules) (luật tự phát).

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
- **#150 Một trình phát, nhiều chỗ hiển thị** (bài này)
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




