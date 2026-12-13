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
