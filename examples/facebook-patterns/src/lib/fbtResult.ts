/**
 * Kết quả dịch "giả làm chuỗi": một object in ra được như chuỗi, dùng được các hàm của String,
 * nhưng mỗi lần code đụng vào chữ đã dịch (viết hoa, cắt, nối) thì báo cho người viết biết.
 *
 * Port từ FbtResultBase của fbt (thư viện dịch mã nguồn mở của Facebook, giấy phép MIT).
 * Bản gốc gán sẵn danh sách ~40 tên hàm của String lên prototype, mỗi hàm báo
 * `onStringMethodUsed(tên)` rồi gọi hàm thật; `toString` nối các phần, phần không phải chuỗi thì
 * báo `onStringSerializationError`, và nhớ kết quả nếu object chưa bị đóng băng.
 * Ba chỗ hụt mà bản này sửa:
 * - danh sách có `contains`, hàm không còn trên String.prototype, gọi là ném TypeError;
 * - không có `length`, `label.length > 20` âm thầm thành `undefined > 20`;
 * - nối bằng `+` đi qua `valueOf` mặc định nên không bị báo, trong khi nối chữ đã dịch chính là
 *   lỗi dịch hay gặp nhất (trật tự từ mỗi thứ tiếng mỗi khác).
 * `legacy: true` giữ đúng ba chỗ đó để so.
 */

export interface FbtListener {
  onStringMethodUsed?(method: string): void;
  onStringSerializationError?(part: unknown): void;
}

export type FbtContent = string | FbtResult | unknown | FbtContent[];

const STRING_METHODS = [
  'anchor', 'big', 'blink', 'bold', 'charAt', 'charCodeAt', 'codePointAt', 'contains', 'endsWith', 'fixed',
  'fontcolor', 'fontsize', 'includes', 'indexOf', 'italics', 'lastIndexOf', 'link', 'localeCompare', 'match',
  'normalize', 'repeat', 'replace', 'search', 'slice', 'small', 'split', 'startsWith', 'strike', 'sub', 'substr',
  'substring', 'sup', 'toLocaleLowerCase', 'toLocaleUpperCase', 'toLowerCase', 'toUpperCase', 'trim', 'trimLeft', 'trimRight',
] as const;

type StringMethod = (typeof STRING_METHODS)[number];

export class FbtResult {
  private readonly contents: FbtContent[];
  private readonly listener?: FbtListener;
  private readonly legacy: boolean;
  private cached: string | null = null;

  constructor(contents: FbtContent[], listener?: FbtListener, options: { legacy?: boolean } = {}) {
    this.contents = contents;
    this.listener = listener;
    this.legacy = !!options.legacy;
  }

  static flattenToArray(contents: FbtContent[]): unknown[] {
    const out: unknown[] = [];
    for (const part of contents) {
      if (Array.isArray(part)) out.push(...FbtResult.flattenToArray(part));
      else if (part instanceof FbtResult) out.push(...part.flattenToArray());
      else out.push(part);
    }
    return out;
  }

  flattenToArray(): unknown[] {
    return FbtResult.flattenToArray(this.contents);
  }

  getContents(): FbtContent[] {
    return this.contents;
  }

  toString(): string {
    if (this.cached != null) return this.cached;
    let s = '';
    for (const part of this.flattenToArray()) {
      if (typeof part === 'string' || part instanceof FbtResult) s += part.toString();
      else this.listener?.onStringSerializationError?.(part);
    }
    if (!Object.isFrozen(this)) this.cached = s;
    return s;
  }

  toJSON(): string {
    return this.toString();
  }

  /** Bản mới: `label.length` vẫn chạy nhưng được báo. Bản gốc không có thuộc tính này. */
  get length(): number | undefined {
    if (this.legacy) return undefined;
    this.listener?.onStringMethodUsed?.('length');
    return this.toString().length;
  }

  /**
   * Bản mới: `${label}` (gợi ý "string") là cách đúng để chèn vào chỗ cần chuỗi, không báo;
   * `label + '…'` (gợi ý "default") là nối chữ, có báo. Bản gốc không định nghĩa hàm này.
   */
  [Symbol.toPrimitive](hint: string): string {
    if (!this.legacy && hint === 'default') this.listener?.onStringMethodUsed?.('concat (+)');
    return this.toString();
  }
}

// Hàm gán lên prototype dùng một cờ legacy trên chính object, nên gán một lần cho mọi instance.
for (const name of STRING_METHODS) {
  Object.defineProperty(FbtResult.prototype, name, {
    configurable: true,
    writable: true,
    value: function (this: FbtResult, ...args: unknown[]) {
      const self = this as unknown as { listener?: FbtListener; legacy: boolean };
      self.listener?.onStringMethodUsed?.(name);
      const fn = (String.prototype as unknown as Record<string, ((...a: unknown[]) => unknown) | undefined>)[name];
      if (!fn && !self.legacy) {
        // Hàm đã bị bỏ khỏi chuẩn (ví dụ `contains`, nay là `includes`): báo rõ thay vì ném lỗi khó hiểu.
        throw new TypeError(`String.prototype.${name} không tồn tại, dùng hàm khác (contains → includes)`);
      }
      return fn!.apply(this, args);
    },
  });
}

// Cho TypeScript biết các hàm đã gán.
export interface FbtResult extends Pick<String, Exclude<StringMethod, 'contains'>> {
  contains(search: string): boolean;
}

/** Các hàm có trong danh sách nhưng không còn trên String.prototype ở môi trường hiện tại. */
export function missingStringMethods(): string[] {
  return STRING_METHODS.filter((m) => typeof (String.prototype as unknown as Record<string, unknown>)[m] !== 'function');
}
