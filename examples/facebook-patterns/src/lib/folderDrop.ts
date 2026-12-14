/**
 * Thả cả thư mục vào trang: đọc đệ quy qua `webkitGetAsEntry()`, giữ đường dẫn tương đối,
 * đọc `readEntries` tới khi hết lô, và không treo khi một tệp đọc lỗi.
 *
 * Viết lại từ DataTransfer.getRecursiveFiles của Facebook (dùng cho vùng thả ảnh). Bản gốc:
 * - gọi `readEntries` lặp lại tới khi trả mảng rỗng (đúng, vì mỗi lần chỉ trả một lô);
 * - lỗi khi đọc thư mục thì coi như đọc xong, trả phần đã có mà không báo;
 * - `entry.file(ok)` không truyền hàm lỗi, tệp đọc lỗi làm Promise treo mãi, cả lần thả không xong;
 * - trả mảng File phẳng, mất đường dẫn trong thư mục;
 * - nhánh không có `items` gọi `new Promise(mảng)`, ném TypeError ngay.
 * `legacyGetRecursiveFiles` giữ đúng các hành vi đó để so.
 */

/** Phần tối thiểu của File mà module cần. */
export interface FileLike {
  name: string;
  size: number;
  type: string;
}

/** Phần tối thiểu của FileSystemEntry (tệp hoặc thư mục). */
export interface EntryLike {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  file?(ok: (f: FileLike) => void, err?: (e: unknown) => void): void;
  createReader?(): ReaderLike;
}

export interface ReaderLike {
  readEntries(ok: (batch: EntryLike[]) => void, err?: (e: unknown) => void): void;
}

/** Phần tối thiểu của DataTransferItem. */
export interface ItemLike {
  kind: string;
  type: string;
  getAsFile(): FileLike | null;
  webkitGetAsEntry?(): EntryLike | null;
}

export interface DroppedFile {
  file: FileLike;
  /** Đường dẫn tương đối tính từ mục được thả, ví dụ "Kỳ nghỉ/Ngày 1/IMG_001.jpg". */
  path: string;
}

export interface DropProblem {
  path: string;
  reason: string;
}

export interface DropResult {
  files: DroppedFile[];
  problems: DropProblem[];
  skipped: string[];
  directories: number;
  /** Dừng vì chạm giới hạn số tệp hoặc độ sâu. */
  truncated: boolean;
}

export interface CollectOptions {
  maxFiles?: number;
  maxDepth?: number;
  /** Bỏ tệp ẩn và tệp rác của hệ điều hành (.DS_Store, Thumbs.db, desktop.ini). */
  skipJunk?: boolean;
  /** Đọc một tệp quá lâu thì coi là lỗi (ms). */
  fileTimeoutMs?: number;
}

const JUNK = new Set(['thumbs.db', 'desktop.ini']);

export function isJunkName(name: string): boolean {
  return name.startsWith('.') || JUNK.has(name.toLowerCase());
}

/**
 * Lấy entry của mọi mục NGAY trong lúc xử lý sự kiện drop. Danh sách `items` bị trình duyệt
 * dọn sau khi handler trả về, nên mọi việc bất đồng bộ phải chạy trên entry đã lấy ở đây.
 */
export function takeEntries(items: ArrayLike<ItemLike>): Array<{ entry: EntryLike | null; file: FileLike | null }> {
  return Array.from(items, (item) => ({
    entry: typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null,
    file: item.kind === 'file' ? item.getAsFile() : null,
  }));
}

function readBatch(reader: ReaderLike): Promise<EntryLike[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

/**
 * Đọc hết một thư mục: `readEntries` chỉ trả từng lô (Chrome là 100 mục), gọi tới khi rỗng.
 * Lỗi giữa chừng thì trả phần đã đọc kèm lỗi, để người gọi vừa dùng được vừa báo được.
 */
export async function readAllEntries(reader: ReaderLike): Promise<{ entries: EntryLike[]; error?: Error }> {
  const entries: EntryLike[] = [];
  for (;;) {
    let batch: EntryLike[];
    try {
      batch = await readBatch(reader);
    } catch (e) {
      return { entries, error: e instanceof Error ? e : new Error(String(e)) };
    }
    if (batch.length === 0) return { entries };
    entries.push(...batch);
  }
}

function fileOf(entry: EntryLike, timeoutMs: number): Promise<FileLike> {
  return new Promise((resolve, reject) => {
    if (!entry.file) return reject(new Error('mục không đọc được thành tệp'));
    const timer = setTimeout(() => reject(new Error(`quá ${timeoutMs} ms`)), timeoutMs);
    entry.file(
      (f) => {
        clearTimeout(timer);
        resolve(f);
      },
      (e) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

const byName = (a: EntryLike, b: EntryLike) => a.name.localeCompare(b.name, undefined, { numeric: true });

export async function collectDroppedFiles(
  roots: Array<{ entry: EntryLike | null; file: FileLike | null }>,
  options: CollectOptions = {},
): Promise<DropResult> {
  const { maxFiles = 10_000, maxDepth = 32, skipJunk = true, fileTimeoutMs = 10_000 } = options;
  const result: DropResult = { files: [], problems: [], skipped: [], directories: 0, truncated: false };

  async function walk(entry: EntryLike, parent: string, depth: number): Promise<void> {
    if (result.files.length >= maxFiles) {
      result.truncated = true;
      return;
    }
    const path = parent ? `${parent}/${entry.name}` : entry.name;
    if (skipJunk && isJunkName(entry.name)) {
      result.skipped.push(path);
      return;
    }
    if (entry.isDirectory) {
      if (depth >= maxDepth) {
        result.truncated = true;
        return;
      }
      result.directories++;
      const { entries, error } = await readAllEntries(entry.createReader!());
      if (error) result.problems.push({ path, reason: `đọc được ${entries.length} mục rồi lỗi: ${error.message}` });
      for (const child of entries.sort(byName)) await walk(child, path, depth + 1);
      return;
    }
    try {
      result.files.push({ file: await fileOf(entry, fileTimeoutMs), path });
    } catch (e) {
      result.problems.push({ path, reason: (e as Error).message });
    }
  }

  for (const root of roots) {
    if (root.entry) await walk(root.entry, '', 0);
    else if (root.file) {
      if (result.files.length >= maxFiles) result.truncated = true;
      else result.files.push({ file: root.file, path: root.file.name });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Đoán loại khi kéo vào (dragenter), trước khi thả.

export type DragKind = 'link' | 'photo' | 'photos' | 'files' | 'text' | 'unknown';

/**
 * Bản gốc: "không phải link và mọi tệp đều là ảnh" thì là ảnh. Trong dragenter trình duyệt chưa
 * cho đọc tệp (getAsFile trả null), danh sách tệp rỗng, "mọi tệp" đúng một cách vô nghĩa,
 * nên kéo một tệp PDF hay một đoạn chữ cũng báo là ảnh.
 */
export function legacyDragKind(types: string[], visibleFiles: FileLike[], count: number): DragKind {
  const isLink = types.some((t) => t.includes('Url') || t.includes('text/uri-list') || t.includes('text/x-moz-url'));
  const isImage = types.some((t) => t.includes('application/x-moz-file')) || visibleFiles.every((f) => f.type.startsWith('image/'));
  if (isLink || !isImage) return 'link';
  return count > 1 ? 'photos' : 'photo';
}

/** Bản mới: đọc `kind` và `type` của từng item, hai trường này có ngay trong dragenter. */
export function dragKind(items: Array<{ kind: string; type: string }>, types: string[]): DragKind {
  const files = items.filter((i) => i.kind === 'file');
  if (files.length > 0) {
    // Thư mục và một số tệp có type rỗng; không đoán là ảnh khi chưa biết.
    const allImages = files.every((f) => f.type.startsWith('image/'));
    if (!allImages) return 'files';
    return files.length > 1 ? 'photos' : 'photo';
  }
  if (types.includes('text/uri-list')) return 'link';
  if (types.includes('text/plain') || types.includes('text/html')) return 'text';
  return 'unknown';
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

function legacyFile(entry: EntryLike): Promise<FileLike[]> {
  // Không có hàm lỗi: tệp đọc lỗi thì Promise không bao giờ xong.
  return new Promise((resolve) => entry.file!((f) => resolve([f])));
}

function legacyDir(entry: EntryLike): Promise<FileLike[]> {
  return new Promise((resolve) => {
    const reader = entry.createReader!();
    let entries: EntryLike[] = [];
    const done = () => {
      Promise.all(entries.map((e) => (e.isDirectory ? legacyDir(e) : legacyFile(e)))).then((lists) => resolve(lists.flat()));
    };
    const next = () => reader.readEntries((batch) => (batch.length ? ((entries = entries.concat(batch)), next()) : done()), done);
    next();
  });
}

export function legacyGetRecursiveFiles(data: { items?: ItemLike[]; files?: FileLike[] }, onFolder: () => void = () => {}): Promise<FileLike[]> | undefined {
  if (data.items) {
    return Promise.all(
      data.items.map((item) => {
        const entry = item.webkitGetAsEntry?.() ?? null;
        if (entry && entry.createReader) {
          onFolder();
          return legacyDir(entry);
        }
        return item.getAsFile() ?? [];
      }),
    ).then((lists) => lists.flat());
  }
  if (data.files) {
    // Bản gốc truyền mảng vào hàm khởi tạo Promise: TypeError "Promise resolver … is not a function".
    return new Promise(data.files as unknown as (resolve: (v: FileLike[]) => void) => void);
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Cây thư mục giả để demo và test chạy không cần trình duyệt.

export interface FakeNode {
  name: string;
  children?: FakeNode[];
  size?: number;
  type?: string;
  /** Đọc tệp này thì báo lỗi (tệp bị xoá giữa chừng, không có quyền). */
  broken?: boolean;
  /** Đọc thư mục này thì báo lỗi ở lô thứ hai. */
  failAfterFirstBatch?: boolean;
}

export function fakeEntry(node: FakeNode, batchSize = 100): EntryLike {
  if (node.children) {
    const kids = node.children;
    return {
      name: node.name,
      isFile: false,
      isDirectory: true,
      createReader() {
        let pos = 0;
        let calls = 0;
        return {
          readEntries(ok, err) {
            calls++;
            setTimeout(() => {
              if (node.failAfterFirstBatch && calls > 1) return err?.(new Error('NotReadableError'));
              const batch = kids.slice(pos, pos + batchSize).map((k) => fakeEntry(k, batchSize));
              pos += batch.length;
              ok(batch);
            }, 0);
          },
        };
      },
    };
  }
  return {
    name: node.name,
    isFile: true,
    isDirectory: false,
    file(ok, err) {
      setTimeout(() => {
        if (node.broken) err?.(new Error('NotFoundError'));
        else ok({ name: node.name, size: node.size ?? 1000, type: node.type ?? '' });
      }, 0);
    },
  };
}

export function fakeItem(node: FakeNode, batchSize = 100): ItemLike {
  const isDir = !!node.children;
  return {
    kind: 'file',
    type: isDir ? '' : node.type ?? '',
    getAsFile: () => (isDir ? null : { name: node.name, size: node.size ?? 1000, type: node.type ?? '' }),
    webkitGetAsEntry: () => fakeEntry(node, batchSize),
  };
}
