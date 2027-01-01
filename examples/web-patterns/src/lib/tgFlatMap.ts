/**
 * Bảng băm phẳng cho khoá là số nguyên: mọi khoá nằm liền nhau trong một mảng, đụng ngăn thì đi sang ngăn kế.
 * Theo ý tưởng FlatHashTable của TDLib (tdutils/td/utils/FlatHashTable.h). Viết lại từ đầu bằng typed array.
 *
 * Khoá: số nguyên dương tới 2^53 (0 được dành làm dấu "ngăn trống"). Giá trị: số nguyên 32 bit,
 * thường là chỉ số trỏ vào một mảng khác.
 */
const EMPTY = 0;

/** Trộn bit để các id liền nhau không nằm thành một dãy ngăn liền nhau. */
function hash(key: number) {
  let h = (key ^ (key / 0x1_0000_0000)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

const capacityFor = (count: number) => Math.max(8, 2 ** Math.ceil(Math.log2((count * 5) / 3 + 1)));

export class FlatMap {
  private keys: Float64Array;
  private values: Int32Array;
  private mask: number;
  private used = 0;

  constructor(expected = 0) {
    const capacity = capacityFor(expected);
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
    this.mask = capacity - 1;
  }

  get size() {
    return this.used;
  }
  get bytes() {
    return this.keys.byteLength + this.values.byteLength;
  }

  /** Ngăn đang giữ khoá, hoặc ngăn trống đầu tiên gặp trên đường đi. */
  private slotOf(key: number) {
    let slot = hash(key) & this.mask;
    while (this.keys[slot] !== EMPTY && this.keys[slot] !== key) slot = (slot + 1) & this.mask;
    return slot;
  }

  get(key: number): number | undefined {
    const slot = this.slotOf(key);
    return this.keys[slot] === EMPTY ? undefined : this.values[slot];
  }

  set(key: number, value: number) {
    let slot = this.slotOf(key);
    if (this.keys[slot] === EMPTY) {
      // đầy quá 3/5 thì nới: đường đi dài ra rất nhanh khi bảng gần đầy
      if (this.used * 5 >= this.mask * 3) {
        this.resize(this.keys.length * 2);
        slot = this.slotOf(key);
      }
      this.keys[slot] = key;
      this.used++;
    }
    this.values[slot] = value;
  }

  delete(key: number) {
    let hole = this.slotOf(key);
    if (this.keys[hole] === EMPTY) return false;
    this.used--;
    // Không để lại dấu "đã xoá": kéo các khoá phía sau lùi vào chỗ trống, miễn là chúng không lùi quá ngăn gốc.
    for (let slot = (hole + 1) & this.mask; this.keys[slot] !== EMPTY; slot = (slot + 1) & this.mask) {
      const home = hash(this.keys[slot]) & this.mask;
      const fromHome = (slot - home) & this.mask;
      const fromHole = (slot - hole) & this.mask;
      if (fromHome < fromHole) continue;
      this.keys[hole] = this.keys[slot];
      this.values[hole] = this.values[slot];
      hole = slot;
    }
    this.keys[hole] = EMPTY;
    return true;
  }

  private resize(capacity: number) {
    const { keys, values } = this;
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
    this.mask = capacity - 1;
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] === EMPTY) continue;
      const slot = this.slotOf(keys[i]);
      this.keys[slot] = keys[i];
      this.values[slot] = values[i];
    }
  }

  *entries(): IterableIterator<[number, number]> {
    for (let i = 0; i < this.keys.length; i++) if (this.keys[i] !== EMPTY) yield [this.keys[i], this.values[i]];
  }
}
