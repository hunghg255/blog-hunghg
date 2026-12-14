---
title: 'Học từ Facebook #163: Bài đăng hiện ngay khi bấm Đăng, chọn kiểu chờ theo nội dung và xem trước ảnh bằng object URL'
description: 'Bấm "Đăng" trên Facebook thì bài hiện ngay đầu bảng tin, trước khi máy chủ trả lời. Nhưng không phải bài nào cũng hiện giống nhau: bài chỉ có chữ hiện như bài thật, bài có ảnh hiện ảnh lấy thẳng từ file trên máy, bài có liên kết hay tệp đính kèm thì hiện thanh tiến trình, còn lại là một vòng quay. Bài này đọc generateOptimisticResponse và ComposerStoryCreateMutation: cách chọn kiểu chờ, cách lọc tệp xem trước được, payload có đủ mọi trường mà giao diện đọc, và chỗ object URL được tạo mà không ai thu hồi. Rồi viết lại.'
date: '2026-12-14T03:50'
series: facebook
seriesOrder: 163
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-optimistic-post-preview.png
tags: ['facebook', 'optimistic-ui', 'relay', 'object-url', 'composer']
---

Cập nhật lạc quan (optimistic update) thường được dạy bằng ví dụ nút thích: bấm là số tăng ngay, máy chủ lỗi thì trừ lại. Với một bài đăng mới, mọi thứ khó hơn nhiều. Bài có thể có chữ, ảnh, video, một liên kết cần máy chủ lấy tiêu đề, một sự kiện, một cuộc khảo sát. Một số phần client biết ngay (chữ, ảnh đang nằm trên máy), một số phải đợi (bản xem trước của liên kết, ảnh đã nén trên CDN, id thật của bài).

Facebook bản Comet giải bằng một hàm tên `generateOptimisticResponse`, chạy khi người dùng bấm "Đăng". Nó dựng một phản hồi giả cho mutation tạo bài, đủ để bảng tin vẽ ngay một bài tạm, và quan trọng hơn, chọn một trong bốn kiểu chờ tuỳ theo nội dung bài. Ở [#88](/blogs/facebook-relay-optimistic-store) mình đã viết về lớp lạc quan trong kho Relay; bài này là phần phía trên: phản hồi giả được dựng thế nào.

> [!TIP]
> **Tóm tắt**
> - **Bốn kiểu chờ**: `SHOW_POST_PREVIEW` (hiện bài gần như thật), `SHOW_PROGRESS_BAR` (có đính kèm phải chờ máy chủ), `SHOW_LOADER` (chỉ vòng quay), và `SHOW_ANIMATION` (đặt khi máy chủ trả lời, để bài thật hiện ra bằng hiệu ứng).
> - **Thứ tự chọn**: có danh sách ảnh xem trước (và thử nghiệm bật) thì xem trước; có đính kèm thì thanh tiến trình; có chữ thì xem trước; còn lại vòng quay.
> - **Ảnh xem trước từ máy**: `URL.createObjectURL(file)` cho mỗi ảnh hoặc video, bỏ tệp loại `FILE`/`UNKNOWN` và tệp còn đang xử lý ở máy (nén, đổi định dạng). Tệp đã tải lên xong thì kèm id máy chủ.
> - **Đủ mọi trường**: payload giả có mọi trường mà các thành phần của bài đọc, trường chưa biết là `null` hoặc mảng rỗng, id tạm sinh ở client.
> - **Thay bằng bài thật**: updater của mutation đặt kiểu chờ thành `SHOW_ANIMATION` trên bài máy chủ trả về.
> - **Chỗ lệch**: mảng ảnh rỗng vẫn được tính là "có ảnh xem trước"; object URL được tạo trước khi kiểm tra cờ tính năng, và module không thu hồi chúng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/optimistic-post" title="Demo optimistic-post" loading="lazy" style="height: 1000px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/optimistic-post" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/optimisticPost.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/optimisticPost.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một khung soạn bài. Gõ chữ, thêm ảnh (mỗi ảnh là một `Blob` SVG nhỏ dựng trong trình duyệt, nên là object URL thật), thêm "ảnh chưa xử lý xong", thêm tệp PDF, hoặc bật "Kèm liên kết". Dòng "Kiểu chờ sẽ là" cho biết kiểu chờ trước khi bấm Đăng. Thử chỉ thêm một ảnh chưa xử lý xong mà không gõ gì: bản viết lại chọn vòng quay, bật "Kiểu Facebook" thì chọn xem trước dù không có gì để xem. Bật "Lần đăng tới bị lỗi" để thấy bài tạm bị gỡ và ô "object URL còn sống" trở về như cũ.

## Facebook làm thế nào?

### Chọn kiểu chờ

Hàm nhận dữ liệu của khung soạn (chữ, đính kèm) và danh sách tệp phương tiện. Đầu tiên nó dựng danh sách ảnh xem trước:

```js
const previews = media != null
  ? media.map((m) => {
      if (m.file == null) return null;
      if (m.fileType !== 'FILE' && m.fileType !== 'UNKNOWN'
          && m.state !== 'CLIENT_PROCESSING' && m.state !== 'CLIENT_PROCESSING_COMPLETE') {
        return { objectURL: URL.createObjectURL(m.file), type: m.fileType,
                 entID: m.state === 'UPLOADED' ? m.entID : undefined, useCDNPreview: m.useCDNPreview };
      }
      return null;
    }).filter(Boolean)
  : null;
```

(rút gọn, đổi tên biến cho dễ đọc). Tệp không xem trước được là tệp không phải ảnh hay video, và tệp còn đang được xử lý ở máy (ví dụ ảnh HEIC đang đổi sang JPEG, video đang được cắt). Với tệp đã tải lên xong, id máy chủ đi kèm để bài thật dùng lại được.

Rồi chọn kiểu chờ theo thứ tự:

1. Có danh sách ảnh xem trước và thử nghiệm xem trước phương tiện đang bật → `SHOW_POST_PREVIEW`.
2. Có đính kèm (liên kết, sự kiện…) → `SHOW_PROGRESS_BAR`. Những thứ này phải đợi máy chủ, nên vẽ bài tạm với chỗ trống sẽ trông sai hơn là một thanh tiến trình.
3. Có chữ → `SHOW_POST_PREVIEW`. Bài chỉ có chữ thì client biết hết, vẽ như bài thật.
4. Còn lại → `SHOW_LOADER`.

### Payload có đủ mọi trường

Nếu cờ tính năng cho bài tạm đang bật, hàm ghi một dòng log (bước `CREATE_OPTIMISTIC_RESPONSE` cùng kiểu chờ đã chọn) và trả về phản hồi giả cho trường `story_create`. Phần lớn mã của module là dựng phản hồi này: một cây lồng nhau mô tả bài với tiêu đề, người đăng, ngữ cảnh, nội dung, phần phản hồi (bình luận, cảm xúc), mỗi nhánh bọc qua `CometRelay.createPayloadFor3DField` (cách Comet chọn thành phần hiển thị theo dữ liệu).

Hai điểm đáng chú ý:

- **Id tạm**: id của bài và id của phần phản hồi sinh bằng `cometUniqueID()`. Danh sách có key ngay, và các thành phần đọc theo id (bình luận, cảm xúc) có chỗ để bám.
- **Trường chưa biết vẫn có mặt**: `category: null`, `cursor: null`, `attachments: []`, `default_actor: null`… Kho Relay coi trường vắng mặt là "chưa tải", có thể làm thành phần treo hoặc kích hoạt tải thêm. Trường có giá trị `null` là "đã biết, rỗng", và thành phần vẽ được.

Nếu cờ tính năng tắt, hàm trả `null`: không có bài tạm, người dùng thấy khung soạn chờ như cũ.

### Thay bằng bài thật

`ComposerStoryCreateMutation` dùng phản hồi giả này làm `optimisticResponse`. Khi máy chủ trả lời thành công, updater của mutation ghi log bước `TRIGGER_REPLACE_OPTIMISTIC_POST`, tìm nút bài trong `story_create.feed_story_edge.node`, và đặt `optimistic_loading_type` thành `SHOW_ANIMATION` cùng id phiên soạn bài. Relay gỡ lớp lạc quan, bài thật (có id thật) thế chỗ, và thành phần bài thấy kiểu `SHOW_ANIMATION` thì hiện ra bằng hiệu ứng thay vì nháy một cái.

Khi lỗi, Relay tự gỡ lớp lạc quan, bài tạm biến mất.

## Bên trong: mảng rỗng và object URL

**Mảng rỗng vẫn là "có ảnh".** Điều kiện đầu là `previews != null`. `previews` chỉ là `null` khi không có danh sách tệp nào; nếu có danh sách mà mọi tệp đều bị lọc bỏ (một tệp PDF, một ảnh đang xử lý), kết quả là mảng rỗng, và mảng rỗng khác `null`. Kiểu chờ thành `SHOW_POST_PREVIEW` cho một bài không có chữ, không có ảnh xem được. Có thể giao diện xem trước tự xử lý trường hợp này, mình không đọc tới đó, nhưng theo đúng ý của thứ tự chọn thì bài chỉ có tệp PDF nên là thanh tiến trình. Bản viết lại xét `previews.length > 0`.

**Object URL được tạo trước khi biết có dùng không.** Danh sách ảnh xem trước (và các `URL.createObjectURL`) được dựng trước khi kiểm tra cờ tính năng. Nếu cờ tắt, hàm trả `null` và các URL vừa tạo không được lưu ở đâu cả. Mỗi object URL giữ `Blob` của nó trong bộ nhớ cho tới khi bị thu hồi hoặc trang đóng; với ảnh vài MB, đăng vài bài là vài chục MB không ai giải phóng.

Ngay cả khi cờ bật, trong module này không có lời gọi `URL.revokeObjectURL` nào. Reducer của khung soạn bài thu hồi object URL của riêng nó (bản xem trước trong khung soạn), nhưng các URL tạo ở đây là bản khác. Mình không lần theo được bài tạm đi đâu sau khi bị thay, nên không khẳng định chắc là rò rỉ, chỉ là không thấy chỗ thu hồi.

Bản viết lại tạo URL khi dựng bài tạm (sau mọi kiểm tra), thu hồi ngay khi đăng lỗi, và có `releasePost` để gọi khi bài rời khỏi bảng tin.

## Viết lại

::: spoiler `src/lib/optimisticPost.ts`: dựng bài tạm, chọn kiểu chờ, thay bằng bài thật hoặc gỡ và thu hồi object URL

```ts
/**
 * Bài đăng hiện ngay khi bấm "Đăng", trước khi máy chủ trả lời:
 * - chọn kiểu chờ theo nội dung: xem trước bài (có chữ hoặc ảnh xem được), thanh tiến trình
 *   (có tệp đính kèm cần tải lên), hay chỉ một vòng quay;
 * - ảnh xem trước dùng object URL tạo từ File trong trình duyệt, bỏ qua tệp chưa xử lý xong;
 * - id phía client cho bài và phần phản hồi, để danh sách có key ngay;
 * - payload có đủ mọi trường mà giao diện đọc, trường chưa biết để null hoặc mảng rỗng;
 * - máy chủ trả lời thì chuyển sang "hiện bằng hiệu ứng" và thay bài tạm bằng bài thật, giữ ảnh
 *   xem trước (ai gỡ bài khỏi danh sách thì thu hồi object URL); lỗi thì gỡ bài tạm và thu hồi ngay.
 * Ý tưởng từ generateOptimisticResponse và ComposerStoryCreateMutation của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export type LoadingKind = 'preview' | 'progress' | 'loader' | 'animate';

export type FileType = 'PHOTO' | 'VIDEO' | 'FILE' | 'UNKNOWN';
export type UploadState = 'CLIENT_PROCESSING' | 'CLIENT_PROCESSING_COMPLETE' | 'UPLOADING' | 'UPLOADED';

export interface MediaDraft {
  file: Blob | null;
  fileType: FileType;
  state: UploadState;
  /** Id máy chủ, chỉ có khi đã tải lên xong. */
  serverId?: string;
}

export interface PostDraft {
  text: string;
  /** Tệp đính kèm khác (link, sự kiện, khảo sát...) phải chờ máy chủ xử lý. */
  attachmentCount: number;
  media: MediaDraft[];
}

export interface PreviewMedia {
  url: string;
  type: FileType;
  serverId?: string;
}

/** Chỉ ảnh/video đã xử lý xong ở máy mới xem trước được. */
export function isPreviewable(m: MediaDraft): boolean {
  if (!m.file) return false;
  if (m.fileType === 'FILE' || m.fileType === 'UNKNOWN') return false;
  return m.state !== 'CLIENT_PROCESSING' && m.state !== 'CLIENT_PROCESSING_COMPLETE';
}

export interface UrlFactory {
  create(b: Blob): string;
  revoke(url: string): void;
}

export const browserUrls: UrlFactory = {
  create: (b) => URL.createObjectURL(b),
  revoke: (u) => URL.revokeObjectURL(u),
};

export function makePreviews(media: MediaDraft[], urls: UrlFactory): PreviewMedia[] {
  return media.filter(isPreviewable).map((m) => ({
    url: urls.create(m.file as Blob),
    type: m.fileType,
    serverId: m.state === 'UPLOADED' ? m.serverId : undefined,
  }));
}

/**
 * Chọn kiểu chờ. Facebook xét "có danh sách ảnh xem trước" bằng `!= null`, nên một mảng rỗng
 * (mọi tệp đều bị lọc bỏ) vẫn chọn xem trước. Ở đây xét độ dài.
 */
export function chooseLoadingKind(draft: PostDraft, previews: PreviewMedia[], previewMediaEnabled = true): LoadingKind {
  if (previewMediaEnabled && previews.length > 0) return 'preview';
  if (draft.attachmentCount > 0) return 'progress';
  if (draft.text !== '') return 'preview';
  return 'loader';
}

export interface OptimisticPost {
  id: string;
  feedbackId: string;
  optimistic: true;
  loadingKind: LoadingKind;
  text: string;
  isTextOnly: boolean;
  media: PreviewMedia[];
  author: { id: string; name: string } | null;
  createdAt: number;
  /** Các trường giao diện đọc nhưng client chưa biết: để rỗng chứ không bỏ đi. */
  reactions: { count: number };
  comments: unknown[];
  privacy: string | null;
  permalink: string | null;
}

export function buildOptimisticPost(
  draft: PostDraft,
  deps: { newId(): string; now(): number; urls: UrlFactory; author?: OptimisticPost['author']; previewMediaEnabled?: boolean },
): OptimisticPost {
  const media = makePreviews(draft.media, deps.urls);
  return {
    id: deps.newId(),
    feedbackId: deps.newId(),
    optimistic: true,
    loadingKind: chooseLoadingKind(draft, media, deps.previewMediaEnabled ?? true),
    text: draft.text,
    isTextOnly: draft.attachmentCount === 0 && draft.media.length === 0,
    media,
    author: deps.author ?? null,
    createdAt: deps.now(),
    reactions: { count: 0 },
    comments: [],
    privacy: null,
    permalink: null,
  };
}

/** Thu hồi object URL của bài tạm. Gọi đúng một lần, khi bài tạm rời khỏi danh sách. */
export function releasePost(post: Pick<OptimisticPost, 'media'>, urls: UrlFactory) {
  for (const m of post.media) urls.revoke(m.url);
}

export interface FeedEntry {
  id: string;
  optimistic: boolean;
  loadingKind?: LoadingKind;
  text: string;
  media: PreviewMedia[];
}

/**
 * Gửi bài: chèn bài tạm lên đầu, chờ máy chủ, rồi thay hoặc gỡ.
 * `setFeed` nhận hàm cập nhật để không ghi đè thay đổi xảy ra trong lúc chờ.
 */
export async function publish(
  draft: PostDraft,
  deps: {
    send(d: PostDraft): Promise<{ id: string; text: string }>;
    setFeed(update: (feed: FeedEntry[]) => FeedEntry[]): void;
    newId(): string;
    now(): number;
    urls: UrlFactory;
    previewMediaEnabled?: boolean;
  },
): Promise<'ok' | 'failed'> {
  const temp = buildOptimisticPost(draft, deps);
  deps.setFeed((feed) => [{ id: temp.id, optimistic: true, loadingKind: temp.loadingKind, text: temp.text, media: temp.media }, ...feed]);
  try {
    const real = await deps.send(draft);
    // Giữ ảnh xem trước để bài thật không nháy trống trong lúc ảnh từ CDN chưa về.
    deps.setFeed((feed) =>
      feed.map((e) => (e.id === temp.id ? { id: real.id, optimistic: false, loadingKind: 'animate', text: real.text, media: temp.media } : e)),
    );
    return 'ok';
  } catch {
    deps.setFeed((feed) => feed.filter((e) => e.id !== temp.id));
    releasePost(temp, deps.urls);
    return 'failed';
  }
}
```

:::

## Đi qua code

- **`MediaDraft`**, **`PostDraft`** là dữ liệu của khung soạn: tệp, loại, trạng thái xử lý; chữ và số đính kèm khác.
- **`isPreviewable`** là bộ lọc như bản gốc.
- **`UrlFactory`** bọc `createObjectURL`/`revokeObjectURL` để test đếm được URL tạo và thu hồi. **`browserUrls`** là bản thật.
- **`makePreviews`** tạo URL cho tệp xem được, kèm id máy chủ khi đã tải lên.
- **`chooseLoadingKind`** theo đúng thứ tự của Facebook, chỉ khác ở `previews.length > 0`.
- **`buildOptimisticPost`** dựng bài tạm với id tạm, kiểu chờ, và đủ các trường giao diện đọc (để rỗng thay vì bỏ đi).
- **`releasePost`** thu hồi mọi object URL của một bài tạm.
- **`publish`** chèn bài tạm lên đầu bằng hàm cập nhật (để không ghi đè thay đổi khác của bảng tin trong lúc chờ), chờ máy chủ, rồi thay bằng bài thật với kiểu `animate` và giữ ảnh xem trước (để bài thật không nháy trống trong lúc ảnh từ CDN chưa về), hoặc gỡ bài tạm và thu hồi URL.

## Tại sao không làm cách khác?

- **Một kiểu chờ cho mọi bài.** Vòng quay cho bài chỉ có chữ là lãng phí: client đã biết hết. Bản xem trước cho bài có liên kết là sai: chỗ của thẻ liên kết sẽ trống hoặc nhảy khi máy chủ trả về. Chọn theo nội dung cho mỗi loại bài trải nghiệm tốt nhất có thể.
- **Chờ máy chủ rồi mới hiện bài.** Đơn giản và luôn đúng, nhưng bài có ảnh có thể mất vài giây. Người dùng không biết bài đã đăng chưa và bấm lại.
- **Đọc ảnh bằng `FileReader.readAsDataURL`.** Chuỗi base64 lớn hơn tệp khoảng một phần ba, nằm trong bộ nhớ JavaScript, và phải giải mã lại khi vẽ. Object URL chỉ là một tham chiếu tới `Blob` đã có.
- **Bỏ các trường chưa biết khỏi payload.** Với kho chuẩn hoá như Relay, trường vắng mặt là "chưa tải". Thành phần có thể treo đợi dữ liệu không bao giờ tới, hoặc kích hoạt một lần tải mà bài tạm không có id thật để tải.

## Edge case và cạm bẫy

- **Thu hồi quá sớm.** Thu hồi object URL ngay khi bài thật về thì ảnh xem trước biến mất trước khi ảnh CDN tải xong, bài nháy trống. Giữ URL cho tới khi bài rời khỏi danh sách hoặc ảnh thật đã tải (`onload`).
- **Thu hồi hai lần, hoặc thu hồi URL đang dùng ở chỗ khác.** Mỗi bài tạm tạo URL riêng, đừng dùng chung URL của khung soạn; khung soạn có thể bị đóng và thu hồi URL của nó trong lúc bài tạm còn hiện.
- **Ảnh HEIC.** Trình duyệt không vẽ được HEIC (trừ Safari). Đó là lý do có trạng thái "đang xử lý ở máy": đợi đổi xong mới xem trước.
- **Đăng hai lần nhanh.** Mỗi lần có id tạm riêng, nên hai bài tạm không đè nhau. Nhưng nếu máy chủ không chống trùng, sẽ có hai bài thật. Tắt nút Đăng trong lúc gửi.
- **Thứ tự trả lời.** Bài sau có thể trả lời trước bài trước. Thay theo id tạm (như `publish`) thay vì theo vị trí.

## Dùng trong dự án

```ts
import { browserUrls, publish, releasePost, type FeedEntry } from './optimisticPost';

let seq = 0;
async function onSubmit(draft: PostDraft) {
  submitButton.disabled = true;
  const result = await publish(draft, {
    send: (d) => api.createPost(d),
    setFeed: (update) => setFeed((feed: FeedEntry[]) => update(feed)),
    newId: () => `tmp:${++seq}`,
    now: Date.now,
    urls: browserUrls,
  });
  submitButton.disabled = false;
  if (result === 'failed') toast('Chưa đăng được, thử lại nhé');
}

// Khi một bài rời khỏi bảng tin (cuộn khỏi danh sách ảo, xoá, đổi bộ lọc):
function onEntryRemoved(entry: FeedEntry) {
  if (entry.media.length) releasePost(entry, browserUrls);
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { chooseLoadingKind, publish, type PostDraft } from './optimisticPost';

const png = new Blob(['x'], { type: 'image/png' });
const draft = (p: Partial<PostDraft>): PostDraft => ({ text: '', attachmentCount: 0, media: [], ...p });

test('thứ tự chọn kiểu chờ', () => {
  const photo = { file: png, fileType: 'PHOTO' as const, state: 'UPLOADED' as const };
  expect(chooseLoadingKind(draft({ media: [photo] }), [{ url: 'u', type: 'PHOTO' }])).toBe('preview');
  expect(chooseLoadingKind(draft({ attachmentCount: 1 }), [])).toBe('progress');
  expect(chooseLoadingKind(draft({ text: 'hi' }), [])).toBe('preview');
  expect(chooseLoadingKind(draft({ media: [{ ...photo, state: 'CLIENT_PROCESSING' }] }), [])).toBe('loader');
});

test('đăng lỗi: gỡ bài tạm và thu hồi mọi URL', async () => {
  const live = new Set<string>();
  let n = 0;
  const urls = { create: () => { const u = `blob:${++n}`; live.add(u); return u; }, revoke: (u: string) => live.delete(u) };
  let feed: { id: string }[] = [];
  const res = await publish(draft({ media: [{ file: png, fileType: 'PHOTO', state: 'UPLOADING' }] }), {
    send: async () => { throw new Error('500'); },
    setFeed: (u) => (feed = u(feed as never) as never),
    newId: () => `tmp${n}`,
    now: () => 0,
    urls,
  });
  expect(res).toBe('failed');
  expect(feed).toEqual([]);
  expect(live.size).toBe(0);
});
```

:::

## So với thư viện và chuẩn web

- **Relay** (`commitMutation` với `optimisticResponse` và `optimisticUpdater`) và **Apollo Client** (`optimisticResponse`) là nơi phản hồi giả được dùng; cả hai yêu cầu payload có đủ trường mà truy vấn chọn.
- **TanStack Query** (`onMutate` cùng `setQueryData`, hoặc dùng `variables` của `useMutation` để vẽ bài tạm) và **React 19** (`useOptimistic`) cho cùng mô hình mà không cần kho chuẩn hoá.
- **File API**: `URL.createObjectURL` và `URL.revokeObjectURL`; tài liệu chuẩn nhấn mạnh mỗi URL giữ `Blob` sống cho tới khi thu hồi hoặc tài liệu bị huỷ.
- **`createImageBitmap`** đọc ảnh từ `Blob` mà không cần URL, hữu ích khi vẽ xem trước bằng canvas.
- Trong series: [#88](/blogs/facebook-relay-optimistic-store) (lớp lạc quan trong kho Relay), [#144](/blogs/facebook-fake-progress-file-size) (thanh tiến trình giả theo kích thước tệp).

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
- **#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung** (bài này)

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




