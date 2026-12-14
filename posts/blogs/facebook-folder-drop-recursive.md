---
title: 'Học từ Facebook #302: Thả cả thư mục vào trang: readEntries trả từng lô 100 mục, một tệp lỗi làm Promise treo mãi, đường dẫn bị mất, và nhánh chỉ có files ném TypeError'
description: 'DataTransfer.getRecursiveFiles trong Facebook đi đệ quy vào thư mục người dùng thả vào trang bằng webkitGetAsEntry và readEntries. Bài này đọc cách nó gom tệp, rồi bốn chỗ hụt: tệp đọc lỗi không bao giờ xong, lỗi giữa chừng mất báo, đường dẫn tương đối bị bỏ, và nhánh dự phòng truyền mảng vào new Promise. Bản viết lại giữ đường dẫn, báo lỗi từng tệp, có giới hạn và bỏ tệp rác.'
date: '2026-12-24T20:00'
series: facebook
seriesOrder: 302
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-folder-drop-recursive.png
tags: ['facebook', 'drag-and-drop', 'file-api', 'promise', 'upload']
---

Người dùng kéo thư mục "Kỳ nghỉ" từ Finder thả vào ô tải ảnh. Với `dataTransfer.files`, trang chỉ nhận đúng một mục là chính thư mục đó, không có tệp nào bên trong. Muốn lấy 130 tấm ảnh trong "Ngày 1" thì phải đi đường khác: `webkitGetAsEntry()` để có một entry kiểu hệ thống tệp, rồi đọc dần từng thư mục con.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), lớp `DataTransfer` (lớp bọc sự kiện kéo thả và dán, dùng chung cho trình soạn thảo và ô tải ảnh) có hàm `getRecursiveFiles` làm việc đó trong khoảng 40 dòng. Nó đúng ở chỗ khó nhất (gọi `readEntries` lặp lại cho tới khi rỗng), nhưng hụt ở mọi chỗ còn lại: lỗi, đường dẫn và nhánh dự phòng.

> [!TIP]
> **Tóm tắt**
> - Thư mục được thả chỉ đọc được qua `item.webkitGetAsEntry()`. `DirectoryReader.readEntries` trả từng lô (Chrome là 100 mục), phải gọi tới khi nhận mảng rỗng. Bản gốc làm đúng điều này.
> - `entry.file(cb)` không có hàm lỗi, nên một tệp bị xoá giữa chừng làm cả Promise không bao giờ xong. Lỗi ở `readEntries` thì bị coi như "đọc xong", phần còn lại mất mà không ai biết.
> - Kết quả là mảng `File` phẳng, không có đường dẫn: hai tệp `IMG_001.jpg` ở hai thư mục con không phân biệt được. `.DS_Store` cũng được gom vào.
> - Nhánh không có `items` gọi `new Promise(mảng)`, ném TypeError ngay.
> - Bản viết lại: lấy entry đồng bộ trong `drop`, đọc từng thư mục bằng `async`, giữ đường dẫn, báo lỗi từng tệp kèm phần đã đọc, giới hạn số tệp và độ sâu, bỏ tệp rác.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/folder-drop-recursive" title="Demo Thả cả thư mục vào trang" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/folder-drop-recursive" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/folderDrop.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/folderDrop.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng cây thư mục giả để chạy được ở mọi trình duyệt. Với kịch bản "Thư mục 135 tệp (130 ảnh trong một thư mục con)", bấm "Thả (bản gốc)": log ghi 136 tệp, có `.DS_Store`, và `IMG_001.jpg` xuất hiện hai lần mà không biết tấm nào ở "Ngày 1", tấm nào ở "Ngày 2". "Thả (bản mới)" ghi 135 tệp, 3 thư mục, bỏ qua 1, với đường dẫn như `Kỳ nghỉ/Ngày 1/IMG_001.jpg`. Chọn "Có một tệp bị xoá giữa chừng": bản gốc sau 1,5 giây vẫn chưa xong (Promise treo), bản mới trả 4 tệp và một dòng lỗi ở `Album/IMG_005.jpg`. "Thư mục báo lỗi ở lô thứ hai" cho thấy bản gốc lặng lẽ trả 100 tệp, bản mới cũng trả 100 nhưng báo "đọc được 100 mục rồi lỗi". "Trình duyệt chỉ có files, không có items" làm bản gốc ném TypeError. Vùng nét đứt bên dưới nhận thả thật: kéo một tệp PDF vào và xem dòng "Bản gốc đoán" ghi "một ảnh".

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// DataTransfer.getRecursiveFiles (rút gọn, tên đặt lại)
function fileOf(entry) {
  return new Promise(resolve => entry.file(f => resolve([f])));   // không có hàm lỗi
}

function readDir(dirEntry) {
  return new Promise(resolve => {
    const reader = dirEntry.createReader();
    let entries = [];
    const finish = () =>
      Promise.all(entries.map(e => (e.isDirectory ? readDir(e) : fileOf(e))))
        .then(lists => resolve(lists.flat()));
    const next = () =>
      reader.readEntries(batch => (batch.length ? ((entries = entries.concat(batch)), next()) : finish()),
                         finish);                                 // lỗi cũng gọi finish
    next();
  });
}

getRecursiveFiles(onFolder) {
  if (this.data.items)
    return Promise.all([...this.data.items].map(item => {
      const entry = item.webkitGetAsEntry?.();
      if (entry && entry.createReader) { onFolder(); return readDir(entry); }
      return item.getAsFile() ?? [];
    })).then(lists => lists.flat());
  if (this.data.files) return new Promise([...this.data.files]);  // mảng, không phải hàm
}
```

`onFolder` là hàm gọi lại khi gặp thư mục, tôi đoán để ô tải ảnh hiện trạng thái "đang đọc thư mục" (phần gọi nó không có trong bundle tôi đọc).

## Bên trong: lô 100 mục và bốn chỗ hụt

**Phần đúng: đọc tới khi rỗng.** `readEntries` không trả hết nội dung thư mục một lần. Chrome trả tối đa 100 mục mỗi lần gọi; thư mục 130 ảnh cần hai lần gọi có dữ liệu và một lần trả mảng rỗng. Rất nhiều đoạn code mẫu trên mạng gọi `readEntries` đúng một lần và chỉ lấy được 100 tệp đầu. Bản gốc lặp cho tới mảng rỗng, đúng.

**1. Tệp lỗi làm Promise treo.** `FileSystemFileEntry.file(success, error)` nhận hai hàm. Bản gốc chỉ truyền hàm thành công. Tệp bị xoá hoặc đổi tên sau lúc thả (người dùng dọn thư mục trong lúc trang đang đọc), tệp trên ổ mạng mất kết nối, tệp bị khoá quyền: `error` được gọi, nhưng không có ai nghe. Promise của tệp đó không bao giờ xong, kéo theo `Promise.all` của thư mục chứa nó, kéo theo cả lần thả. Giao diện đứng ở "đang đọc" mãi.

**2. Lỗi `readEntries` bị coi là xong.** Hàm lỗi của `readEntries` là `finish`, nên lỗi ở lô thứ hai cho ra 100 tệp như thể thư mục chỉ có 100 tệp. Không có cách nào cho giao diện biết "còn 50 tệp không đọc được". Dùng `finish` làm hàm lỗi tốt hơn treo, nhưng mất thông tin.

**3. Đường dẫn bị bỏ.** Mỗi entry có `fullPath` và `name`; `File` lấy ra từ `entry.file()` chỉ có `name`. Gom tất cả thành một mảng `File` phẳng nghĩa là "Ngày 1/IMG_001.jpg" và "Ngày 2/IMG_001.jpg" thành hai tệp cùng tên. Muốn tạo album theo thư mục, giữ cấu trúc khi tải lên, hay chỉ đơn giản là hiện "tệp nào lỗi", đều cần đường dẫn. Tệp ẩn của hệ điều hành (`.DS_Store` của macOS, `Thumbs.db` của Windows) cũng bị gom vào và đi tới bước kiểm tra định dạng.

**4. Nhánh chỉ có `files`.** `new Promise(x)` cần `x` là hàm executor. Truyền mảng vào thì ném `TypeError: Promise resolver [object Array] is not a function` ngay lập tức. Nhánh này chạy khi đối tượng dữ liệu có `files` mà không có `items`; theo tôi biết các trình duyệt hiện nay đều có `items` trong sự kiện kéo thả, nên nhánh này có lẽ hiếm khi chạy, và vì thế cũng không ai thấy nó hỏng. Ý định chắc là `Promise.resolve(mảng)`.

**Một chỗ lệch nữa lúc kéo vào.** Trong `dragenter` và `dragover`, trình duyệt ở chế độ bảo vệ: `getAsFile()` trả `null`, chỉ đọc được `kind` và `type` của từng mục. Hàm `isImage()` cùng lớp hỏi "mọi tệp đều là ảnh?" trên danh sách tệp đọc được, mà danh sách đó rỗng, nên câu trả lời luôn là "đúng". Kéo một PDF vào trang, phần đoán loại trả "một ảnh". Đây là cùng chỗ lệch "danh sách rỗng thì đúng" đã gặp ở bài về dán, chỉ khác ngữ cảnh.

## Viết lại

::: spoiler `src/lib/folderDrop.ts`: gom tệp từ thư mục được thả, có đường dẫn và báo lỗi
```ts /**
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
```
:::

## Đi qua code

**`takeEntries(items)` phải chạy đồng bộ trong `drop`.** `DataTransferItemList` chỉ dùng được trong lúc handler đang chạy. Sau `await` đầu tiên, `items` có thể đã bị dọn (độ dài 0). Entry thì không: lấy ra rồi giữ được. Vì thế hàm này tách riêng, không `async`, và gọi ngay đầu handler; mọi việc chậm chạy trên kết quả của nó.

**`readAllEntries(reader)`** bọc `readEntries` thành Promise và lặp bằng `for (;;)` tới lô rỗng. Lỗi giữa chừng trả `{ entries, error }`: phần đã đọc vẫn dùng được, và người gọi biết có lỗi. Đây là lựa chọn ở giữa "treo" và "lặng lẽ cắt".

**`collectDroppedFiles(roots, options)`** đi theo chiều sâu, tuần tự. Mỗi tệp nhận một `path` tương đối từ mục được thả. Con trong một thư mục được sắp bằng `localeCompare` với `numeric: true`, nên `IMG_2` đứng trước `IMG_10`; thứ tự `readEntries` trả về không được đặc tả và khác nhau giữa trình duyệt.

**`fileOf` có cả hàm lỗi lẫn thời hạn.** Hàm lỗi ghi lý do (`NotFoundError` với tệp đã bị xoá). Thời hạn mặc định 10 giây cho trường hợp không ai gọi gì cả (ổ mạng treo), để không lặp lại chỗ hụt 1 dưới một dạng khác.

**Giới hạn.** `maxFiles` (mặc định 10.000) và `maxDepth` (32) chặn người dùng lỡ thả cả thư mục gốc, hoặc một liên kết tượng trưng vòng (theo tôi biết, trình duyệt thường không đi theo symlink, nhưng không có gì bảo đảm). Vượt giới hạn thì `truncated: true`, không ném lỗi.

**`skipJunk`** bỏ tên bắt đầu bằng dấu chấm, `Thumbs.db` và `desktop.ini`, ghi vào `skipped` để giao diện có thể nói "bỏ qua 1 tệp ẩn".

**`dragKind(items, types)`** đoán loại từ `kind` và `type` của item, những thứ đọc được trong `dragenter`. Thư mục và một số tệp có `type` rỗng; hàm không coi đó là ảnh. Không có tệp nào mới xét đến liên kết và chữ.

**`legacyGetRecursiveFiles`, `legacyDragKind`** giữ hành vi bản gốc; `fakeEntry`/`fakeItem` dựng cây giả có thể cấu hình lỗi để demo và test chạy không cần hệ thống tệp thật.

## Tại sao không làm cách khác?

**`<input type="file" webkitdirectory>`.** Đây là cách chọn thư mục bằng hộp thoại, và mỗi `File` có `webkitRelativePath` sẵn. Đơn giản hơn nhiều, nhưng chỉ áp dụng cho hộp thoại; kéo thả vẫn phải đi qua entry. Một ô tải ảnh tử tế thường có cả hai, và bản viết lại trả `path` cùng dạng với `webkitRelativePath` để phía sau xử lý chung.

**`getAsFileSystemHandle()`.** File System Access API cho handle có thể đọc lại và có `values()` dạng async iterator, đẹp hơn `readEntries`. Theo tôi biết chỉ Chromium hỗ trợ, và handle đi kèm hỏi quyền; với một lần tải lên thì entry đủ dùng.

**Đọc song song.** Bản gốc dùng `Promise.all`, mở đồng thời mọi tệp. Với vài chục tệp thì nhanh hơn, với hàng nghìn tệp trên ổ mạng thì có thể làm trình duyệt mở quá nhiều thao tác cùng lúc. Bản viết lại đọc tuần tự vì `entry.file()` chỉ lấy metadata và một tham chiếu, không đọc nội dung, nên thường rất nhanh; nếu cần, thêm một hàng đợi giới hạn đồng thời ở bước tải lên chứ không ở bước liệt kê.

**Ném lỗi ngay khi một tệp lỗi.** Người dùng thả 500 ảnh, một tấm hỏng, mất cả 499 tấm còn lại là trải nghiệm tệ. Gom lỗi thành danh sách và để giao diện hỏi "bỏ qua 1 tệp lỗi?" tốt hơn.

## Edge case và cạm bẫy

- **`await` trước `takeEntries`.** Một `await` nhỏ ở đầu handler (ví dụ kiểm tra quyền) là đủ để `items.length` thành 0 ở một số trình duyệt. Lấy entry trước, làm gì thì làm sau.
- **Nhớ `preventDefault` ở `dragover`.** Không có nó, `drop` không bao giờ bắn và trình duyệt mở tệp như điều hướng. Đây là lỗi phổ biến nhất khi làm vùng thả.
- **Thả nhiều mục cùng lúc.** Người dùng có thể thả cả thư mục lẫn tệp lẻ; mỗi mục là một gốc riêng, đường dẫn bắt đầu từ tên mục.
- **Tên Unicode.** macOS lưu tên tệp ở dạng NFD ("Kỳ" thành chữ cái cộng dấu rời). So tên hay gửi lên máy chủ thì `normalize('NFC')` trước.
- **Gói ứng dụng macOS.** Thả `Photos Library.photoslibrary` là thả một thư mục chứa hàng chục nghìn tệp nội bộ. Giới hạn `maxFiles` và một câu báo "thư mục quá lớn" là đủ.
- **Firefox và Safari.** `webkitGetAsEntry` có ở cả ba trình duyệt lớn (tên có tiền tố nhưng đã được chuẩn hoá trong File and Directory Entries API), nhưng kích thước lô của `readEntries` khác nhau. Đừng giả định 100.

## Dùng trong dự án

```ts
import { collectDroppedFiles, dragKind, takeEntries, type ItemLike } from './lib/folderDrop';

export function bindFolderDrop(zone: HTMLElement, upload: (files: { file: File; path: string }[]) => void, report: (msg: string) => void) {
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    const kind = dragKind([...e.dataTransfer!.items], [...e.dataTransfer!.types]);
    zone.dataset.kind = kind;
  });
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    const roots = takeEntries(e.dataTransfer!.items as unknown as ArrayLike<ItemLike>); // trước mọi await
    const r = await collectDroppedFiles(roots, { maxFiles: 2000 });
    if (r.problems.length) report(`${r.problems.length} mục không đọc được, ví dụ ${r.problems[0].path}`);
    if (r.truncated) report('Thư mục quá lớn, chỉ lấy 2000 tệp đầu');
    upload(r.files as { file: File; path: string }[]);
  });
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { collectDroppedFiles, dragKind, fakeItem, legacyDragKind, legacyGetRecursiveFiles, takeEntries, type FakeNode } from './folderDrop';

const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `IMG_${String(i + 1).padStart(3, '0')}.jpg`, type: 'image/jpeg' }));
const tree: FakeNode = {
  name: 'Kỳ nghỉ',
  children: [{ name: '.DS_Store' }, { name: 'Ngày 1', children: photos(130) }, { name: 'Ngày 2', children: photos(3) }],
};

describe('folderDrop', () => {
  it('đọc hết thư mục 130 tệp qua nhiều lô và giữ đường dẫn', async () => {
    const r = await collectDroppedFiles(takeEntries([fakeItem(tree)]));
    expect(r.files).toHaveLength(133);
    expect(r.directories).toBe(3);
    expect(r.skipped).toEqual(['Kỳ nghỉ/.DS_Store']);
    expect(r.files[0].path).toBe('Kỳ nghỉ/Ngày 1/IMG_001.jpg');
    expect(r.files[130].path).toBe('Kỳ nghỉ/Ngày 2/IMG_001.jpg');
  });

  it('tệp lỗi được báo, không treo', async () => {
    const r = await collectDroppedFiles(takeEntries([fakeItem({ name: 'A', children: [{ name: 'a.jpg' }, { name: 'b.jpg', broken: true }] })]));
    expect(r.files).toHaveLength(1);
    expect(r.problems[0]).toMatchObject({ path: 'A/b.jpg' });
  });

  it('lỗi ở lô thứ hai giữ phần đã đọc và báo lỗi', async () => {
    const r = await collectDroppedFiles(takeEntries([fakeItem({ name: 'Ổ', failAfterFirstBatch: true, children: photos(150) })]));
    expect(r.files).toHaveLength(100);
    expect(r.problems[0].reason).toContain('đọc được 100 mục rồi lỗi');
  });

  it('giới hạn số tệp', async () => {
    const r = await collectDroppedFiles(takeEntries([fakeItem(tree)]), { maxFiles: 50 });
    expect(r.files).toHaveLength(50);
    expect(r.truncated).toBe(true);
  });

  it('bản gốc: tệp trùng tên không phân biệt được, nhánh files ném lỗi', async () => {
    const files = await legacyGetRecursiveFiles({ items: [fakeItem(tree)] })!;
    expect(files).toHaveLength(134);
    expect(files.filter((f) => f.name === 'IMG_001.jpg')).toHaveLength(2);
    expect(() => legacyGetRecursiveFiles({ files: [] })).toThrow(TypeError);
  });

  it('đoán loại lúc kéo vào: danh sách rỗng không phải ảnh', () => {
    expect(legacyDragKind(['Files'], [], 1)).toBe('photo');
    expect(dragKind([{ kind: 'file', type: 'application/pdf' }], ['Files'])).toBe('files');
    expect(dragKind([{ kind: 'string', type: 'text/plain' }], ['text/plain'])).toBe('text');
  });
});
```
:::

## So với thư viện và chuẩn web

- **File and Directory Entries API** là đặc tả của `webkitGetAsEntry`, `FileSystemDirectoryReader` và `readEntries`; đặc tả nói rõ phải gọi lặp tới khi nhận danh sách rỗng.
- **`react-dropzone`** dùng thư viện `file-selector` để đi đệ quy vào thư mục và gắn `path` cho từng tệp, cùng ý tưởng với bản viết lại (theo tôi biết, cần kiểm tra theo phiên bản).
- **Uppy** và **FilePond** có xử lý thả thư mục sẵn, kèm giữ đường dẫn tương đối để tải lên theo cấu trúc.
- **`<input webkitdirectory>`** và `File.webkitRelativePath` là đường hộp thoại tương ứng, đã có ở mọi trình duyệt lớn.
- Trong series: [vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop), [một lần dán đi đường nào](/blogs/facebook-draft-paste-decision), [chọn lại cùng tệp vẫn có change](/blogs/facebook-file-picker-reselect).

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

- **#302 Thả cả thư mục vào trang** (bài này)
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




