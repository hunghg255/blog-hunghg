/**
 * Cache LRU bằng Map + danh sách liên kết đôi có hai nút canh (head, tail), khoá tính từ đối số qua
 * `keyFn`, và `clear()` O(1) bằng cách tăng số thế hệ.
 *
 * - Mỗi nút nhớ thế hệ lúc được tạo. `clear()` chỉ tăng `generation`; nút cũ thành "hết hạn" và bị gỡ
 *   lười khi có ai chạm vào khoá đó (get hoặc set), hoặc khi nó trôi xuống cuối và bị đẩy ra.
 * - `get` và `set` đưa nút lên đầu. Vượt sức chứa thì bỏ nút ngay trước `tail`.
 * - Hai nút canh làm cho thêm và gỡ nút không cần nhánh "danh sách rỗng" hay "nút ở đầu".
 * - Cái giá: sau `clear()`, giá trị cũ vẫn nằm trong bộ nhớ tới khi bị đẩy ra. Với giá trị lớn (ảnh,
 *   cây DOM) thì gọi `clear({ hard: true })` để thả hẳn.
 *
 * Ý tưởng từ LRUKeyedCache của Facebook. Đây là bản viết lại.
 */

interface Node<K, V> {
  key: K;
  gen: number;
  value: V;
  prev: Node<K, V> | null;
  next: Node<K, V> | null;
}

export class LRUKeyedCache<A, V, K = string> {
  readonly capacity: number;
  generation = 0;
  evicted = 0;
  private keyFn: (a: A) => K;
  private map = new Map<K, Node<K, V>>();
  private head: Node<K, V>;
  private tail: Node<K, V>;

  constructor(keyFn: (a: A) => K, capacity = 1000) {
    this.keyFn = keyFn;
    this.capacity = capacity;
    this.head = { key: undefined as K, gen: 0, value: undefined as V, prev: null, next: null };
    this.tail = { key: undefined as K, gen: 0, value: undefined as V, prev: null, next: null };
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  set(arg: A, value: V) {
    const k = this.keyFn(arg);
    let n = this.live(k);
    if (!n) {
      n = { key: k, gen: this.generation, value, prev: null, next: null };
      this.map.set(k, n);
    } else n.value = value;
    this.toFront(n);
    if (this.map.size > this.capacity && this.tail.prev && this.tail.prev !== this.head) {
      this.remove(this.tail.prev.key);
      this.evicted++;
    }
  }

  get(arg: A): V | undefined {
    const n = this.live(this.keyFn(arg));
    if (!n) return undefined;
    this.toFront(n);
    return n.value;
  }

  clear(o: { hard?: boolean } = {}) {
    this.generation++;
    if (o.hard) {
      this.map.clear();
      this.head.next = this.tail;
      this.tail.prev = this.head;
    }
  }

  /** Nút còn sống của khoá; nút thuộc thế hệ cũ thì gỡ ngay và coi như không có. */
  private live(k: K): Node<K, V> | undefined {
    const n = this.map.get(k);
    if (!n) return undefined;
    if (n.gen !== this.generation) {
      this.remove(k);
      return undefined;
    }
    return n;
  }

  private unlink(n: Node<K, V>) {
    if (n.prev) n.prev.next = n.next;
    if (n.next) n.next.prev = n.prev;
  }

  private toFront(n: Node<K, V>) {
    this.unlink(n);
    n.prev = this.head;
    n.next = this.head.next;
    if (this.head.next) this.head.next.prev = n;
    this.head.next = n;
  }

  private remove(k: K) {
    const n = this.map.get(k);
    if (!n) return;
    this.unlink(n);
    this.map.delete(k);
  }

  /** Thứ tự từ mới tới cũ, kèm cờ hết hạn, để xem bên trong. */
  entries(): { key: K; value: V; stale: boolean }[] {
    const out: { key: K; value: V; stale: boolean }[] = [];
    for (let n = this.head.next; n && n !== this.tail; n = n.next) out.push({ key: n.key, value: n.value, stale: n.gen !== this.generation });
    return out;
  }

  get size() {
    return this.map.size;
  }

  get liveSize() {
    let c = 0;
    for (const n of this.map.values()) if (n.gen === this.generation) c++;
    return c;
  }
}
