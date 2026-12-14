/**
 * Viết lại ý tưởng của `FacebarStructuredText` + `FacebarStructuredFragment` (ô tìm kiếm trên cùng
 * của facebook.com): câu tìm kiếm không phải một chuỗi mà là một dãy mảnh. Mỗi mảnh có chữ, và có thể
 * có kiểu phân tầng (`ent:user`, `ent:page`, `keyword`...) cùng uid của thực thể đã chọn.
 * - isType(...parts): so từng tầng kiểu, không phân biệt hoa thường; truyền ít tầng hơn là so tiền tố;
 * - matches(): hai câu giống nhau khi cùng số mảnh và từng cặp cùng uid (nếu có uid), hoặc cùng chữ và
 *   kiểu (nếu không có uid, hoặc khi bỏ qua uid), và cùng cờ "cục bộ";
 * - trim(): bỏ mảnh trắng ở hai đầu và khoảng trắng cuối của mảnh cuối; pad(): thêm một mảnh " " nếu câu
 *   chưa kết thúc bằng khoảng trắng (để người dùng gõ tiếp sau một thực thể);
 * - matchType(): câu chỉ gồm đúng một mảnh có kiểu đó (cộng khoảng trắng) thì trả về mảnh đó;
 * - hash(): khoá cho cache, mảnh có uid viết thành `[[tầng-đầu::chữ]]`, mảnh thường giữ nguyên chữ.
 * Khác bản gốc: đối tượng bất biến bằng readonly; trim còn bỏ khoảng trắng đầu của mảnh đầu khi
 * `trimStart` bật (bản gốc chỉ bỏ ở cuối); hash có tuỳ chọn ghi cả uid.
 */

export interface FragmentInit {
  text: string;
  type?: string | null;
  uid?: string | number | null;
  isLocal?: boolean;
  categoryName?: string | null;
}

/** Dải ký tự RTL mà bản gốc kiểm (Hebrew, Arabic, Syriac, Thaana, dấu điều khiển hướng). */
export const RTL_RE = /[֐-޿ࢠ-ࣿיִ-ﭏﭐ-ﻼ‎-‏‪-‮]/;
const TRAILING_WS = /\s+$/;

function sameCi(a: string | undefined, b: string | undefined): boolean {
  if (a && b) return a.toLowerCase() === b.toLowerCase();
  return !a && !b;
}

export class Fragment {
  readonly text: string;
  readonly type: string | null;
  readonly uid: string | null;
  readonly isLocal: boolean;
  readonly categoryName: string | null;
  private parts: string[] | null = null;

  constructor(init: FragmentInit) {
    this.text = String(init.text);
    this.type = init.type ? String(init.type) : null;
    this.uid = init.uid != null && init.uid !== '' ? String(init.uid) : null;
    this.isLocal = Boolean(init.isLocal);
    this.categoryName = init.categoryName ?? null;
  }

  get typeParts(): string[] {
    return (this.parts ??= this.type != null ? this.type.split(':') : []);
  }

  get length(): number {
    return this.text.length;
  }

  /** isType('ent') khớp 'ent:user'; isType('ent', 'user') chỉ khớp 'ent:user'. */
  isType(...parts: string[]): boolean {
    return parts.every((p, i) => sameCi(p, this.typeParts[i]));
  }

  isWhitespace(): boolean {
    return /^\s*$/.test(this.text);
  }

  hasRTL(): boolean {
    return RTL_RE.test(this.text);
  }

  /** `tầng::chữ`; depth là số tầng kiểu giữ lại (mặc định giữ cả kiểu). */
  hash(depth?: number): string {
    const t = depth != null ? this.typeParts.slice(0, depth).join(':') : this.type;
    return `${String(t)}::${this.text}`;
  }

  withText(text: string): Fragment {
    return new Fragment({ text, type: this.type, uid: this.uid, isLocal: this.isLocal, categoryName: this.categoryName });
  }

  toStruct(): FragmentInit {
    return { text: this.text, type: this.type, uid: this.uid, isLocal: this.isLocal, categoryName: this.categoryName };
  }
}

export const textFragment = (text: string) => new Fragment({ text, type: 'text' });

export interface HashOptions {
  /** Ghi cả uid vào khoá (bản gốc không ghi, nên hai thực thể cùng chữ và cùng tầng đầu trùng khoá). */
  withUid?: boolean;
}

export class StructuredQuery {
  readonly fragments: readonly Fragment[];
  private hashCache = new Map<string, string>();

  constructor(fragments: readonly Fragment[] = []) {
    this.fragments = fragments;
  }

  static fromString(s: string): StructuredQuery {
    return new StructuredQuery([textFragment(s)]);
  }

  static fromStruct(list: FragmentInit[] | FragmentInit | null | undefined): StructuredQuery {
    if (!list) return new StructuredQuery([]);
    const arr = Array.isArray(list) ? list : [list];
    return new StructuredQuery(arr.map((f) => new Fragment(f)));
  }

  get count(): number {
    return this.fragments.length;
  }

  get length(): number {
    return this.fragments.reduce((n, f) => n + f.length, 0);
  }

  /** Chỉ số âm đếm từ cuối. */
  at(i: number): Fragment | undefined {
    return this.fragments[i >= 0 ? i : this.fragments.length + i];
  }

  matches(other: StructuredQuery | null | undefined, ignoreUid = false): boolean {
    if (!other) return false;
    const a = this.fragments;
    const b = other.fragments;
    if (a.length !== b.length) return false;
    return a.every((f, i) => {
      const g = b[i];
      const differs = !ignoreUid && f.uid ? f.uid !== g.uid : f.text !== g.text || f.type !== g.type;
      return !differs && f.isLocal === g.isLocal;
    });
  }

  trim(opts: { trimStart?: boolean } = {}): StructuredQuery {
    let first = -1;
    let last = -1;
    this.fragments.forEach((f, i) => {
      if (f.isWhitespace()) return;
      if (first === -1) first = i;
      last = i;
    });
    if (last === -1) return new StructuredQuery([]);
    const out = this.fragments.slice(first, last + 1);
    const tail = out[out.length - 1];
    const newTail = tail.text.replace(TRAILING_WS, '');
    if (newTail !== tail.text) out[out.length - 1] = tail.withText(newTail);
    if (opts.trimStart) {
      const head = out[0];
      const newHead = head.text.replace(/^\s+/, '');
      if (newHead !== head.text) out[0] = head.withText(newHead);
    }
    return new StructuredQuery(out);
  }

  pad(): StructuredQuery {
    const last = this.at(-1);
    if (last && last.text !== '' && !TRAILING_WS.test(last.text)) {
      return new StructuredQuery([...this.fragments, textFragment(' ')]);
    }
    return this;
  }

  /** Đúng một mảnh có kiểu đó, các mảnh còn lại toàn khoảng trắng. */
  matchType(...parts: string[]): Fragment | null {
    let found: Fragment | null = null;
    for (const f of this.fragments) {
      const hit = f.isType(...parts);
      if (hit && !found) found = f;
      else if (hit || !f.isWhitespace()) return null;
    }
    return found;
  }

  hasType(...parts: string[]): boolean {
    return this.fragments.some((f) => !f.isWhitespace() && f.isType(...parts));
  }

  endsOnType(...parts: string[]): boolean {
    const last = this.at(-1);
    return !!last && !last.isWhitespace() && last.isType(...parts);
  }

  isEmptyOrWhitespace(): boolean {
    return this.fragments.every((f) => f.isWhitespace());
  }

  isLocal(): boolean {
    return this.fragments.some((f) => f.isLocal);
  }

  hasRTL(): boolean {
    return this.fragments.some((f) => f.hasRTL());
  }

  hash(opts: HashOptions = {}): string {
    const key = opts.withUid ? 'uid' : 'plain';
    let h = this.hashCache.get(key);
    if (h === undefined) {
      h = this.fragments
        .map((f) => (f.uid ? `[[${f.hash(1)}${opts.withUid ? `#${f.uid}` : ''}]]` : f.text))
        .join('');
      this.hashCache.set(key, h);
    }
    return h;
  }

  toString(): string {
    return this.fragments.map((f) => f.text).join('');
  }

  toStruct(): FragmentInit[] {
    return this.fragments.map((f) => f.toStruct());
  }

  append(...fs: Fragment[]): StructuredQuery {
    return new StructuredQuery([...this.fragments, ...fs]);
  }
}
