/**
 * Đóng ô soạn bài rồi mở lại vẫn còn nội dung, kể cả tệp đang tải dở: bản viết lại ý tưởng của
 * useResumableComposerViewState (Facebook). Viết lại từ đầu.
 * Tệp đang tải hay đang chờ không tải tiếp được sau khi ô soạn đóng, nên nháp đưa chúng về trạng
 * thái "mới" để tải lại từ đầu khi mở.
 */

export type AttachmentState = 'NEW' | 'QUEUED' | 'UPLOADING' | 'DONE' | 'FAILED';

export interface FileInfo {
  name: string;
  size: number;
  lastModified: number;
}

export interface Attachment {
  /** Khoá ổn định cho danh sách (React key). */
  id: string;
  /** PHOTO, VIDEO, FILE, GIF, AUDIO… */
  fileType: string;
  state: AttachmentState;
  file: FileInfo;
  /** 0..1 khi đang tải. */
  progress?: number;
  /** Phiên tải trên server, chết theo ô soạn. */
  uploadSession?: string;
  /** Id tệp đã tải xong trên server. */
  serverId?: string;
}

export interface ComposerState {
  text: string;
  attachments: Attachment[];
  activeArea: 'MEDIA' | null;
}

export const emptyComposer = (): ComposerState => ({ text: '', attachments: [], activeArea: null });

/* ---------------- Mô phỏng bản gốc ---------------- */

/**
 * Tệp đang tải hoặc đang chờ được dựng lại chỉ với bốn trường; loại tệp ngoài ảnh và video đều thành
 * FILE. Các trường khác (id, tiến độ, phiên tải) mất.
 */
export function legacySave(state: ComposerState): ComposerState {
  return {
    ...state,
    attachments: state.attachments.map((a) => {
      if (a.state !== 'UPLOADING' && a.state !== 'QUEUED') return a;
      const fileType = a.fileType === 'PHOTO' ? 'PHOTO' : a.fileType === 'VIDEO' ? 'VIDEO' : 'FILE';
      return { file: a.file, fileType, state: 'NEW' } as Attachment;
    }),
  };
}

/** Mở lại: lấy nháp (hoặc ô trống), nối thêm tệp vừa kéo vào nếu có. Không lọc trùng. */
export function legacyRestore(saved: ComposerState | null, incoming?: Attachment[]): ComposerState {
  const base = saved ?? emptyComposer();
  return incoming ? { ...base, activeArea: 'MEDIA', attachments: [...base.attachments, ...incoming] } : base;
}

/* ---------------- Bản viết lại ---------------- */

export interface Draft {
  state: ComposerState;
  savedAt: number;
}

/** Lưu nháp: tệp dở dang về NEW, giữ nguyên id và loại tệp, xoá tiến độ và phiên tải. */
export function toDraft(state: ComposerState, now: number): Draft {
  return {
    savedAt: now,
    state: {
      ...state,
      attachments: state.attachments.map((a) =>
        a.state === 'UPLOADING' || a.state === 'QUEUED' ? { ...a, state: 'NEW', progress: undefined, uploadSession: undefined } : a,
      ),
    },
  };
}

export const fingerprint = (f: FileInfo) => `${f.name}\u0000${f.size}\u0000${f.lastModified}`;

export interface RestoreOptions {
  now: number;
  /** Tệp đã tải xong quá lâu thì coi như phải tải lại (id trên server có thể đã hết hạn). */
  doneTtlMs?: number;
}

export interface RestoreResult {
  state: ComposerState;
  /** Tệp kéo vào trùng với tệp đã có trong nháp, bị bỏ qua. */
  duplicates: string[];
  /** Tệp đã xong nhưng quá hạn, được đưa về NEW. */
  expired: string[];
}

/** Mở lại từ nháp, nối tệp mới mà bỏ tệp trùng, và đưa tệp đã xong quá hạn về NEW. */
export function restoreDraft(draft: Draft | null, incoming: Attachment[] = [], options: RestoreOptions): RestoreResult {
  const base = draft?.state ?? emptyComposer();
  const expired: string[] = [];
  const tooOld = draft !== null && options.doneTtlMs !== undefined && options.now - draft.savedAt > options.doneTtlMs;
  const kept = base.attachments.map((a) => {
    if (tooOld && a.state === 'DONE') {
      expired.push(a.file.name);
      return { ...a, state: 'NEW' as const, serverId: undefined };
    }
    return a;
  });
  const seen = new Set(kept.map((a) => fingerprint(a.file)));
  const duplicates: string[] = [];
  const added: Attachment[] = [];
  for (const a of incoming) {
    const key = fingerprint(a.file);
    if (seen.has(key)) duplicates.push(a.file.name);
    else {
      seen.add(key);
      added.push(a);
    }
  }
  const attachments = [...kept, ...added];
  return {
    state: { ...base, attachments, activeArea: added.length || (incoming.length && attachments.length) ? 'MEDIA' : base.activeArea },
    duplicates,
    expired,
  };
}

/** Những tệp cần tải (lại) khi mở ô soạn. */
export const needsUpload = (s: ComposerState) => s.attachments.filter((a) => a.state === 'NEW').map((a) => a.file.name);
