/**
 * Bộ nhớ của WebAssembly chỉ lớn lên. Muốn trả lại thì phải bỏ cả instance. Theo ý tưởng trong
 * Telegram Web K (lib/lottie/tlottieWasm.ts). Viết lại từ đầu với một module WASM tối giản.
 *
 * Mỗi món gồm NGUỒN (nhẹ, giữ ở JavaScript) và BẢN ĐANG THỨC (nặng, nằm trong bộ nhớ WASM).
 * Bên ngoài chỉ cầm số hiệu (handle), không bao giờ cầm con trỏ.
 */

const PAGE = 64 * 1024;

// (module (memory (export "memory") 1)): đủ để thấy bộ nhớ lớn lên mà không co lại
const MODULE_BYTES = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x05, 0x03, 0x01, 0x00, 0x01, 0x07, 0x0a, 0x01, 0x06, 0x6d, 0x65,
  0x6d, 0x6f, 0x72, 0x79, 0x02, 0x00,
]);

interface Block {
  start: number;
  size: number;
}

/** Cấp phát kiểu "chỗ trống đầu tiên đủ rộng", đủ để sinh ra vùng nhớ rỗng mà heap không trả lại. */
class Heap {
  private memory: WebAssembly.Memory;
  private used: Block[] = [];

  constructor(module: WebAssembly.Module) {
    this.memory = new WebAssembly.Instance(module, {}).exports.memory as WebAssembly.Memory;
  }

  get bytes() {
    return this.memory.buffer.byteLength;
  }

  alloc(size: number) {
    let start = 0;
    let at = 0;
    for (; at < this.used.length; at++) {
      if (this.used[at].start - start >= size) break;
      start = this.used[at].start + this.used[at].size;
    }
    const missing = start + size - this.bytes;
    if (missing > 0) this.memory.grow(Math.ceil(missing / PAGE));
    this.used.splice(at, 0, { start, size });
    return start;
  }

  free(start: number) {
    this.used = this.used.filter((block) => block.start !== start);
  }

  /** Luôn tạo view mới: memory.grow() làm mọi view cũ mất hiệu lực. */
  view(start: number, size: number) {
    return new Uint8Array(this.memory.buffer, start, size);
  }
}

interface Item {
  /** đủ để dựng lại món này từ đầu */
  seed: number;
  size: number;
  /** undefined: đang ngủ */
  pointer: number | undefined;
  usedAt: number;
}

export interface RecyclerOptions {
  /** không dùng lâu hơn mức này thì cho ngủ */
  idleMs?: number;
  /** tổng dung lượng được phép thức */
  awakeBudget?: number;
  /** heap nhỏ hơn mức này thì thôi, không đáng thay */
  minHeap?: number;
  /** chỉ thay khi heap lớn hơn phần đang thức ít nhất chừng này lần */
  ratio?: number;
  now?: () => number;
}

export class WasmRecycler {
  private module = new WebAssembly.Module(MODULE_BYTES);
  private heap = new Heap(this.module);
  private items = new Map<number, Item>();
  private lastHandle = 0;
  private options: Required<RecyclerOptions>;
  wakes = 0;
  recycles = 0;

  constructor(options: RecyclerOptions = {}) {
    this.options = {
      idleMs: 2000,
      awakeBudget: 24 * 1024 * 1024,
      minHeap: 8 * 1024 * 1024,
      ratio: 4,
      now: () => performance.now(),
      ...options,
    };
  }

  create(size: number) {
    const handle = ++this.lastHandle;
    this.items.set(handle, { seed: handle & 0xff, size, pointer: undefined, usedAt: this.options.now() });
    return handle;
  }

  destroy(handle: number) {
    const item = this.items.get(handle);
    if (item) this.sleep(item);
    this.items.delete(handle);
  }

  /** Dùng một món. Nó đang ngủ thì tự thức dậy, người gọi không cần biết. */
  use(handle: number) {
    const item = this.items.get(handle);
    if (!item) throw new Error('Món này đã bị xoá');
    if (item.pointer === undefined) {
      item.pointer = this.heap.alloc(item.size);
      this.heap.view(item.pointer, item.size).fill(item.seed);
      this.wakes++;
    }
    item.usedAt = this.options.now();
    const view = this.heap.view(item.pointer, item.size);
    return view[0] + view[item.size - 1];
  }

  /** Gọi định kỳ: cho ngủ món để lâu, ép về ngân sách, rồi xem có đáng thay instance không. */
  maintain() {
    const now = this.options.now();
    const awake = [...this.items.values()].filter((item) => item.pointer !== undefined);
    awake.sort((a, b) => a.usedAt - b.usedAt);
    for (const item of awake) {
      if (now - item.usedAt >= this.options.idleMs || this.awakeBytes() > this.options.awakeBudget) this.sleep(item);
    }
    const heapBytes = this.heap.bytes;
    if (heapBytes >= this.options.minHeap && heapBytes >= this.options.ratio * this.awakeBytes()) this.recycle();
  }

  /** Cách duy nhất để trả bộ nhớ: bỏ instance cũ. Mọi con trỏ cũ vô nghĩa, nên đánh dấu tất cả là đang ngủ. */
  recycle() {
    this.heap = new Heap(this.module);
    for (const item of this.items.values()) item.pointer = undefined;
    this.recycles++;
  }

  stats() {
    return {
      heapBytes: this.heap.bytes,
      awakeBytes: this.awakeBytes(),
      items: this.items.size,
      wakes: this.wakes,
      recycles: this.recycles,
    };
  }

  private awakeBytes() {
    let sum = 0;
    for (const item of this.items.values()) if (item.pointer !== undefined) sum += item.size;
    return sum;
  }

  private sleep(item: Item) {
    if (item.pointer === undefined) return;
    this.heap.free(item.pointer);
    item.pointer = undefined;
  }
}
