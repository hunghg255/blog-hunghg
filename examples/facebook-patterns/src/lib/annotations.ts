/**
 * Viết lại ý tưởng của `TimingAnnotations` (facebook.com, gắn thông tin phụ vào một phép đo):
 * - ba loại annotation có kiểu riêng: chuỗi (ghi đè), tập (không trùng), vector (giữ thứ tự, cho trùng);
 * - Map chỉ được tạo khi có annotation đầu tiên;
 * - hook "trước khi gửi" chạy đúng một lần, ngay lúc đóng gói;
 * - có bản rỗng cùng giao diện: mọi phương thức trả về chính nó và không làm gì,
 *   nên chỗ gọi không cần `if (sampled)` khi phép đo không được lấy mẫu;
 * - `combine(a, b)`: gộp hai gói, giá trị của a thắng.
 * Khác bản gốc: `combine` gộp cả vector (bản gốc chỉ gộp chuỗi và tập, vector của b bị mất)
 * và có thêm số (đếm cộng dồn).
 */

export interface AnnotationPayload {
  string: Record<string, string>;
  set: Record<string, string[]>;
  vector: Record<string, string[]>;
  int: Record<string, number>;
}

export interface Annotations {
  readonly enabled: boolean;
  addString(key: string, value: string): this;
  addToSet(key: string, ...values: string[]): this;
  addToVector(key: string, ...values: string[]): this;
  increment(key: string, by?: number): this;
  onBeforeSend(fn: (a: Annotations) => void): this;
  /** Chạy các hook rồi đóng gói. Bản rỗng trả về null. */
  prepareToSend(): AnnotationPayload | null;
}

export class NoopAnnotations implements Annotations {
  readonly enabled = false;
  addString(): this {
    return this;
  }
  addToSet(): this {
    return this;
  }
  addToVector(): this {
    return this;
  }
  increment(): this {
    return this;
  }
  onBeforeSend(): this {
    return this;
  }
  prepareToSend(): null {
    return null;
  }
}

export class TraceAnnotations implements Annotations {
  readonly enabled = true;
  private strings: Map<string, string> | null = null;
  private sets: Map<string, Set<string>> | null = null;
  private vectors: Map<string, string[]> | null = null;
  private ints: Map<string, number> | null = null;
  private hooks: ((a: Annotations) => void)[] = [];

  addString(key: string, value: string): this {
    (this.strings ??= new Map()).set(key, value);
    return this;
  }
  addToSet(key: string, ...values: string[]): this {
    const m = (this.sets ??= new Map());
    let s = m.get(key);
    if (!s) m.set(key, (s = new Set()));
    for (const v of values) s.add(v);
    return this;
  }
  addToVector(key: string, ...values: string[]): this {
    const m = (this.vectors ??= new Map());
    let arr = m.get(key);
    if (!arr) m.set(key, (arr = []));
    arr.push(...values);
    return this;
  }
  increment(key: string, by = 1): this {
    const m = (this.ints ??= new Map());
    m.set(key, (m.get(key) ?? 0) + by);
    return this;
  }
  onBeforeSend(fn: (a: Annotations) => void): this {
    this.hooks.push(fn);
    return this;
  }
  /** Map nào đã được tạo (để demo thấy cấp phát lười). */
  allocated(): string[] {
    const r: string[] = [];
    if (this.strings) r.push('string');
    if (this.sets) r.push('set');
    if (this.vectors) r.push('vector');
    if (this.ints) r.push('int');
    return r;
  }
  prepareToSend(): AnnotationPayload {
    // lấy danh sách hook ra trước: hook thêm hook mới thì hook mới không chạy lần này
    const hooks = this.hooks;
    this.hooks = [];
    for (const h of hooks) h(this);
    return {
      string: Object.fromEntries(this.strings ?? []),
      set: Object.fromEntries([...(this.sets ?? [])].map(([k, s]) => [k, [...s]])),
      vector: Object.fromEntries([...(this.vectors ?? [])].map(([k, v]) => [k, [...v]])),
      int: Object.fromEntries(this.ints ?? []),
    };
  }
}

/** Phép đo có được lấy mẫu thì dùng bản thật, không thì bản rỗng. */
export function createAnnotations(sampled: boolean): Annotations {
  return sampled ? new TraceAnnotations() : new NoopAnnotations();
}

/** Gộp hai gói đã đóng: a thắng khi trùng khoá chuỗi, tập hợp nhất, vector nối a sau b, số cộng. */
export function combine(a: AnnotationPayload | null, b: AnnotationPayload | null): AnnotationPayload | null {
  if (!a) return b;
  if (!b) return a;
  const set: Record<string, string[]> = { ...b.set };
  for (const [k, v] of Object.entries(a.set)) set[k] = [...new Set([...(set[k] ?? []), ...v])];
  const vector: Record<string, string[]> = { ...b.vector };
  for (const [k, v] of Object.entries(a.vector)) vector[k] = [...(vector[k] ?? []), ...v];
  const int: Record<string, number> = { ...b.int };
  for (const [k, v] of Object.entries(a.int)) int[k] = (int[k] ?? 0) + v;
  return { string: { ...b.string, ...a.string }, set, vector, int };
}
