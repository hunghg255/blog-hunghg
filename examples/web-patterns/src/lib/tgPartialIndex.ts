/**
 * Tìm "50 ảnh gần nhất của chat này" trong kho hàng chục nghìn tin mà chỉ đọc đúng 50 tin. TDLib làm bằng 30 chỉ mục
 * một phần của SQLite; ở IndexedDB, một chỉ mục multiEntry là đủ. Viết lại từ đầu.
 */
export type Kind = 'photo' | 'video' | 'link' | 'file';

export interface StoredMessage {
  chat: number;
  id: number;
  text: string;
  /**
   * Vắng mặt ở tin chỉ có chữ. IndexedDB không đưa bản ghi thiếu khoá vào chỉ mục, nên tin thường
   * không tốn gì, cả lúc ghi lẫn trên đĩa.
   */
  kinds?: string[];
}

const kindKey = (chat: number, kind: Kind) => `${chat}:${kind}`;

export function message(chat: number, id: number, text: string, kinds: Kind[] = []): StoredMessage {
  return kinds.length ? { chat, id, text, kinds: kinds.map((kind) => kindKey(chat, kind)) } : { chat, id, text };
}

export const openMessages = (name: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('messages', { keyPath: ['chat', 'id'] });
      // multiEntry: mỗi phần tử của mảng thành một dòng chỉ mục. Trong cùng một khoá, các dòng xếp theo
      // khoá chính [chat, id], tức là đã đúng thứ tự thời gian.
      store.createIndex('kinds', 'kinds', { multiEntry: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export function saveAll(db: IDBDatabase, messages: Iterable<StoredMessage>) {
  const tx = db.transaction('messages', 'readwrite');
  const store = tx.objectStore('messages');
  for (const item of messages) store.put(item);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

/** Đi lùi theo con trỏ, mới nhất trước, tới khi đủ. */
function collect(source: IDBObjectStore | IDBIndex, range: IDBKeyRange, limit: number, keep: (m: StoredMessage) => boolean) {
  return new Promise<{ found: StoredMessage[]; visited: number }>((resolve, reject) => {
    const found: StoredMessage[] = [];
    let visited = 0;
    const request = source.openCursor(range, 'prev');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || found.length === limit) return resolve({ found, visited });
      visited++;
      if (keep(cursor.value as StoredMessage)) found.push(cursor.value as StoredMessage);
      cursor.continue();
    };
  });
}

const store = (db: IDBDatabase) => db.transaction('messages').objectStore('messages');

export const latestByIndex = (db: IDBDatabase, chat: number, kind: Kind, limit: number) =>
  collect(store(db).index('kinds'), IDBKeyRange.only(kindKey(chat, kind)), limit, () => true);

/** Không có chỉ mục: đọc từng tin của chat rồi tự lọc. Để so sánh. */
export const latestByScan = (db: IDBDatabase, chat: number, kind: Kind, limit: number) =>
  collect(store(db), IDBKeyRange.bound([chat, 0], [chat, Infinity]), limit, (m) => !!m.kinds?.includes(kindKey(chat, kind)));

/** Đếm mà không đọc bản ghi nào. */
export const countKind = (db: IDBDatabase, chat: number, kind: Kind) =>
  new Promise<number>((resolve, reject) => {
    const request = store(db).index('kinds').count(IDBKeyRange.only(kindKey(chat, kind)));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
