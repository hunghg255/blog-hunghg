/**
 * Tính lại theo tham chiếu: state bất biến thì `===` đủ để biết món nào đổi. Theo ý tưởng folderManager của
 * Telegram Web A (util/folderManager.ts). Viết lại từ đầu cho bài toán "chat thuộc thư mục nào".
 */
export interface Chat {
  id: string;
  isMuted: boolean;
  isGroup: boolean;
  unread: number;
  lastAt: number;
}

export interface Folder {
  id: string;
  matches: (chat: Chat) => boolean;
}

export type ChatsById = Readonly<Record<string, Chat>>;

export interface FolderResult {
  orderedIds: string[];
  unreadChats: number;
}

export interface Work {
  /** số chat phải so sánh tham chiếu (rẻ) */
  compared: number;
  /** số chat phải xét lại từng thư mục (đắt) */
  recomputed: number;
  /** số thư mục phải sắp xếp lại */
  rebuilt: number;
}

export class FolderIndex {
  private prevChats: ChatsById = {};
  private members = new Map<string, Set<string>>();
  private foldersByChat = new Map<string, string[]>();
  private results = new Map<string, FolderResult>();

  constructor(private folders: readonly Folder[]) {
    for (const folder of folders) {
      this.members.set(folder.id, new Set());
      this.results.set(folder.id, { orderedIds: [], unreadChats: 0 });
    }
  }

  /** Kết quả giữ nguyên tham chiếu nếu thư mục không đổi, nên component nhận nó cũng so `===` được. */
  get(folderId: string) {
    return this.results.get(folderId);
  }

  update(chats: ChatsById): Work {
    const work: Work = { compared: 0, recomputed: 0, rebuilt: 0 };
    const prev = this.prevChats;
    if (chats === prev) return work;

    const affected = new Set<string>();
    for (const id in chats) {
      work.compared++;
      if (chats[id] === prev[id]) continue;
      work.recomputed++;
      this.placeChat(chats[id], affected);
    }
    for (const id in prev) {
      if (id in chats) continue;
      work.recomputed++;
      this.removeChat(id, affected);
    }

    for (const folderId of affected) {
      work.rebuilt++;
      this.rebuild(folderId, chats);
    }
    this.prevChats = chats;
    return work;
  }

  private placeChat(chat: Chat, affected: Set<string>) {
    const before = this.foldersByChat.get(chat.id) ?? [];
    const after = this.folders.filter((folder) => folder.matches(chat)).map((folder) => folder.id);
    // thư mục cũ cũng bị ảnh hưởng: chat vừa rời khỏi nó
    for (const id of before) {
      this.members.get(id)?.delete(chat.id);
      affected.add(id);
    }
    for (const id of after) {
      this.members.get(id)?.add(chat.id);
      affected.add(id);
    }
    this.foldersByChat.set(chat.id, after);
  }

  private removeChat(chatId: string, affected: Set<string>) {
    for (const id of this.foldersByChat.get(chatId) ?? []) {
      this.members.get(id)?.delete(chatId);
      affected.add(id);
    }
    this.foldersByChat.delete(chatId);
  }

  private rebuild(folderId: string, chats: ChatsById) {
    const orderedIds = [...(this.members.get(folderId) ?? [])].sort((a, b) => chats[b].lastAt - chats[a].lastAt);
    const unreadChats = orderedIds.reduce((count, id) => count + (chats[id].unread > 0 ? 1 : 0), 0);
    this.results.set(folderId, { orderedIds, unreadChats });
  }
}
