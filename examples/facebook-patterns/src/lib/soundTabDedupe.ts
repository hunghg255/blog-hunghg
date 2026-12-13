/**
 * Âm báo chỉ kêu một lần dù người dùng mở nhiều tab:
 * - mỗi tab trước khi phát âm thanh đọc danh sách "khoá vừa phát" chung trong localStorage;
 * - khoá đã có thì im lặng, chưa có thì phát rồi ghi khoá vào, danh sách chỉ giữ vài khoá gần nhất;
 * - khoá mặc định là đường dẫn file âm thanh cộng với giây hiện tại, nên các tab nhận cùng
 *   một sự kiện trong cùng một giây chỉ kêu một lần;
 * - chọn file đầu tiên trình duyệt phát được (canPlayType) và giữ lại thẻ audio đã tạo.
 * Ý tưởng từ SoundSynchronizer, SoundPlayer của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type PlayResult = 'played' | 'skipped' | 'played-unsynced';

export interface SoundSyncOptions {
  /** null khi localStorage không dùng được (chế độ riêng tư, bị chặn): vẫn phát, nhưng không chống trùng. */
  storage: KeyValueStore | null;
  /** Phát thật. Nhận danh sách đường dẫn để tự chọn định dạng. */
  play(paths: string[], opts: { loop: boolean }): void;
  storageKey?: string;
  /** Số khoá gần nhất được giữ lại. Facebook giữ 5. */
  maxKeys?: number;
  now?: () => number;
}

export interface SoundSync {
  /**
   * Phát nếu chưa tab nào phát cùng khoá. Không truyền khoá thì khoá là
   * đường dẫn đầu tiên cộng số giây hiện tại.
   */
  play(paths: string | string[], key?: string, loop?: boolean): PlayResult;
  /** Danh sách khoá đang lưu (đọc lại từ storage mỗi lần gọi). */
  keys(): string[];
  isSynced(): boolean;
}

export function defaultSoundKey(path: string, nowMs: number): string {
  return path + Math.floor(nowMs / 1000);
}

export function createSoundSync(opts: SoundSyncOptions): SoundSync {
  const storageKey = opts.storageKey ?? 'app_sounds_playing';
  const maxKeys = opts.maxKeys ?? 5;
  const now = opts.now ?? Date.now;

  function read(): string[] {
    if (!opts.storage) return [];
    try {
      const raw = opts.storage.getItem(storageKey);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      // dữ liệu hỏng (tab cũ ghi định dạng khác, người dùng sửa tay) thì coi như rỗng
      return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
    } catch {
      return [];
    }
  }

  function remember(key: string): void {
    if (!opts.storage) return;
    const list = read();
    list.push(key);
    while (list.length > maxKeys) list.shift();
    try {
      opts.storage.setItem(storageKey, JSON.stringify(list));
    } catch {
      // hết quota hay bị chặn: âm thanh đã phát, chỉ mất khả năng chống trùng
    }
  }

  return {
    play(paths, key, loop = false) {
      const list = Array.isArray(paths) ? paths : [paths];
      if (list.length === 0) throw new Error('Cần ít nhất một đường dẫn âm thanh');
      const k = key ?? defaultSoundKey(list[0], now());
      if (read().includes(k)) return 'skipped';
      opts.play(list, { loop });
      remember(k);
      return opts.storage ? 'played' : 'played-unsynced';
    },
    keys: read,
    isSynced: () => opts.storage != null,
  };
}

/** Đoán MIME theo đuôi file. Bản gốc chỉ biết mp3 và ogg; wav, m4a là phần thêm. */
export function audioMimeOf(path: string): string {
  const clean = path.split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.mp3')) return 'audio/mpeg';
  if (/\.og[ga]$/.test(clean)) return 'audio/ogg';
  if (clean.endsWith('.wav')) return 'audio/wav';
  if (clean.endsWith('.m4a')) return 'audio/mp4';
  return '';
}

/** Đường dẫn đầu tiên trình duyệt có thể phát, hoặc null. */
export function pickPlayable(paths: string[], canPlayType: (mime: string) => string): string | null {
  for (const p of paths) {
    const mime = audioMimeOf(p);
    // canPlayType trả '' (không), 'maybe' hoặc 'probably'
    if (mime && canPlayType(mime) !== '') return p;
  }
  return null;
}

export interface AudioLike {
  play(): Promise<void> | void;
  loop: boolean;
  preload: string;
  src: string;
}

/**
 * Bộ đệm thẻ audio: mỗi đường dẫn tạo một lần, lần sau dùng lại
 * để không tải file và không giải mã lại.
 */
export function createAudioCache(create: () => AudioLike, canPlayType: (mime: string) => string) {
  const cache = new Map<string, AudioLike>();
  return {
    get(paths: string[]): AudioLike | null {
      for (const p of paths) {
        const hit = cache.get(p);
        if (hit) return hit;
      }
      const src = pickPlayable(paths, canPlayType);
      if (!src) return null;
      const el = create();
      el.preload = 'auto';
      el.src = src;
      cache.set(src, el);
      return el;
    },
    size: () => cache.size,
  };
}
