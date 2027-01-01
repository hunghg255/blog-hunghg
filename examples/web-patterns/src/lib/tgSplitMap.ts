/**
 * Map lớn bao nhiêu thì một lần ghi cũng chỉ dọn lại vài nghìn phần tử. Theo ý tưởng WaitFreeHashMap của TDLib
 * (tdutils/td/utils/WaitFreeHashMap.h). Viết lại từ đầu cho khoá là số nguyên.
 */
const CHILDREN = 256;
const BASE_LIMIT = 4096;

export class SplitMap<V> {
  private own: Map<number, V> | undefined = new Map();
  private children: SplitMap<V>[] | undefined;
  private salt: number;
  private limit: number;

  constructor(salt = 1, limit = BASE_LIMIT) {
    this.salt = salt;
    this.limit = limit;
  }

  /** Mỗi tầng trộn bằng một số nhân khác: dùng lại cùng hàm băm thì cả nghìn khoá lại rơi chung một ngăn. */
  private childFor(key: number) {
    let h = Math.imul(key ^ (key / 2 ** 32), this.salt | 1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return this.children![(h ^ (h >>> 13)) & (CHILDREN - 1)];
  }

  private home(key: number) {
    let node: SplitMap<V> = this;
    while (node.children) node = node.childFor(key);
    return node;
  }

  get(key: number) {
    return this.home(key).own!.get(key);
  }
  delete(key: number) {
    return this.home(key).own!.delete(key);
  }

  set(key: number, value: V) {
    const node = this.home(key);
    node.own!.set(key, value);
    if (node.own!.size >= node.limit) node.split();
  }

  private split() {
    const salt = Math.imul(this.salt, 1_000_000_007);
    // ngưỡng mỗi ngăn lệch nhau một chút: bằng nhau hết thì các ngăn sẽ đầy, và tách, gần như cùng lúc
    this.children = Array.from({ length: CHILDREN }, (_, i) => new SplitMap<V>(salt, BASE_LIMIT + ((i * (salt >>> 0)) % BASE_LIMIT)));
    for (const [key, value] of this.own!) this.childFor(key).own!.set(key, value);
    this.own = undefined;
  }

  get size(): number {
    return this.own ? this.own.size : this.children!.reduce((sum, child) => sum + child.size, 0);
  }

  *[Symbol.iterator](): IterableIterator<[number, V]> {
    if (this.own) yield* this.own;
    else for (const child of this.children!) yield* child;
  }
}
