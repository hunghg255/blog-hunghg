/**
 * Viết lại ý tưởng của `randomizeBlockMapKeys` + `generateRandomKey` (Draft.js, MIT): khi copy một
 * đoạn văn bản trong editor rồi dán lại, các block được dán phải có khoá mới, nếu không sẽ trùng với
 * block gốc vẫn còn trong tài liệu. Với danh sách phẳng thì chỉ cần đổi khoá từng block. Với cây block
 * (mỗi block nhớ cha, các con, anh trước, em sau bằng khoá) thì đổi khoá một block phải sửa luôn mọi
 * chỗ đang trỏ tới nó, và đoạn được copy thường bị cắt giữa cây nên có liên kết trỏ ra ngoài:
 * - liên kết anh/em trỏ ra ngoài đoạn → đặt null;
 * - cha nằm ngoài đoạn → block thành gốc, và các gốc như vậy được nối thành một chuỗi anh em theo thứ tự;
 * - con nằm ngoài đoạn → bỏ khỏi danh sách con.
 * Khoá mới: số ngẫu nhiên 24 bit viết ở cơ số 32, bỏ khoá đã cấp và khoá trông giống số (khoá kiểu
 * "123" bị object JavaScript tự xếp lên đầu, làm sai thứ tự block).
 * Khác bản gốc: dùng Map và object thường thay cho Immutable.js; liên kết được đọc từ bản chưa sửa
 * (bản gốc gọi forEach ngay trên map đang sửa); tập khoá đã cấp nằm trong một bộ sinh khoá (bản gốc
 * dùng một tập toàn cục không bao giờ xoá).
 */

export interface TreeBlock {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prevSibling: string | null;
  nextSibling: string | null;
}

export interface FlatBlock {
  key: string;
  text: string;
}

export type KeyGen = () => string;

export function createKeyGen(random: () => number = Math.random): KeyGen {
  const seen = new Set<string>();
  const SPACE = 2 ** 24;
  return () => {
    let k: string | undefined;
    while (k === undefined || seen.has(k) || !Number.isNaN(Number(k))) {
      k = Math.floor(random() * SPACE).toString(32);
    }
    seen.add(k);
    return k;
  };
}

/** danh sách phẳng: chỉ đổi khoá, giữ thứ tự */
export function rekeyFlat<B extends FlatBlock>(blocks: Map<string, B>, gen: KeyGen): Map<string, B> {
  const out = new Map<string, B>();
  for (const b of blocks.values()) {
    const k = gen();
    out.set(k, { ...b, key: k });
  }
  return out;
}

/** cây block: đổi khoá và sửa mọi liên kết, cắt liên kết trỏ ra ngoài đoạn */
export function rekeyTree(blocks: Map<string, TreeBlock>, gen: KeyGen, opts: { readWorking?: boolean } = {}): Map<string, TreeBlock> {
  // Ghi vào bản sao, nhưng ĐỌC liên kết từ bản gốc chưa sửa: khi tới block B, bản sao của B có thể
  // đã bị block A trước đó đổi liên kết sang khoá mới của A, tra khoá mới đó sẽ không thấy và cắt nhầm.
  const work = new Map<string, TreeBlock>();
  for (const [k, b] of blocks) work.set(k, { ...b, children: [...b.children] });
  const newKey = new Map<string, string>();
  let lastRoot: string | null = null;

  for (const [oldKey, snapshot] of blocks) {
    const block = work.get(oldKey)!;
    // readWorking chỉ để minh hoạ cách sai trong demo: đọc liên kết từ bản đang sửa
    const orig = opts.readWorking ? block : snapshot;
    const k = gen();
    newKey.set(oldKey, k);

    if (orig.nextSibling) {
      const next = work.get(orig.nextSibling);
      if (next) next.prevSibling = k;
      else block.nextSibling = null;
    }
    if (orig.prevSibling) {
      const prev = work.get(orig.prevSibling);
      if (prev) prev.nextSibling = k;
      else block.prevSibling = null;
    }

    const parent = orig.parent ? work.get(orig.parent) : undefined;
    if (parent) {
      const i = parent.children.indexOf(oldKey);
      if (i >= 0) parent.children[i] = k;
    } else {
      block.parent = null;
      if (lastRoot !== null) {
        work.get(lastRoot)!.nextSibling = k;
        block.prevSibling = newKey.get(lastRoot)!;
      }
      lastRoot = oldKey;
    }

    for (const childKey of orig.children) {
      const child = work.get(childKey);
      if (child) child.parent = k;
      else block.children = block.children.filter((c) => c !== childKey);
    }
  }

  const out = new Map<string, TreeBlock>();
  for (const [oldKey, b] of work) {
    const k = newKey.get(oldKey)!;
    out.set(k, { ...b, key: k });
  }
  return out;
}

/** kiểm tra mọi liên kết trong cây trỏ tới block có thật và hai chiều khớp nhau */
export function checkLinks(blocks: Map<string, TreeBlock>): string[] {
  const errs: string[] = [];
  for (const b of blocks.values()) {
    if (b.parent !== null) {
      const p = blocks.get(b.parent);
      if (!p) errs.push(`${b.key}: cha ${b.parent} không có`);
      else if (!p.children.includes(b.key)) errs.push(`${b.key}: cha ${b.parent} không nhận con`);
    }
    for (const c of b.children) {
      const ch = blocks.get(c);
      if (!ch) errs.push(`${b.key}: con ${c} không có`);
      else if (ch.parent !== b.key) errs.push(`${b.key}: con ${c} trỏ cha khác`);
    }
    if (b.nextSibling !== null) {
      const n = blocks.get(b.nextSibling);
      if (!n) errs.push(`${b.key}: em ${b.nextSibling} không có`);
      else if (n.prevSibling !== b.key) errs.push(`${b.key}: em ${b.nextSibling} không trỏ ngược`);
    }
    if (b.prevSibling !== null && !blocks.get(b.prevSibling)) errs.push(`${b.key}: anh ${b.prevSibling} không có`);
  }
  return errs;
}

/** cắt một đoạn liên tiếp theo thứ tự từ khoá đầu tới khoá cuối (giống lúc copy) */
export function sliceBlocks<B extends { key: string }>(blocks: Map<string, B>, fromKey: string, toKey: string): Map<string, B> {
  const keys = [...blocks.keys()];
  const a = keys.indexOf(fromKey);
  const b = keys.indexOf(toKey);
  const out = new Map<string, B>();
  if (a < 0 || b < a) return out;
  for (const k of keys.slice(a, b + 1)) out.set(k, blocks.get(k)!);
  return out;
}
