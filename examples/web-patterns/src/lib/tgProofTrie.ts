/**
 * Cây băm có thể cắt tỉa: client chỉ giữ một mã băm 32 byte mà vẫn kiểm được, và sửa được, từng ô dữ liệu server đưa.
 * Theo ý tưởng Trie trong tde2e của TDLib (trạng thái cuộc gọi nhóm mã hoá đầu cuối). Viết lại từ đầu.
 */
export type Node =
  | { kind: 'empty'; hash: string }
  | { kind: 'leaf'; hash: string; suffix: string; value: string }
  | { kind: 'inner'; hash: string; prefix: string; left: Node; right: Node }
  /** nhánh đã cắt: chỉ còn mã băm, đủ để tính lại gốc nhưng không đọc được gì bên trong */
  | { kind: 'pruned'; hash: string };

const digest = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');

// độ dài đi trước nội dung, để "ab" + "c" và "a" + "bc" không thành cùng một chuỗi
const field = (text: string) => `${text.length}:${text}`;

const EMPTY: Node = { kind: 'empty', hash: '0'.repeat(64) };
const leaf = async (suffix: string, value: string): Promise<Node> => ({
  kind: 'leaf',
  suffix,
  value,
  hash: await digest(`leaf${field(suffix)}${field(value)}`),
});
const inner = async (prefix: string, left: Node, right: Node): Promise<Node> => ({
  kind: 'inner',
  prefix,
  left,
  right,
  hash: await digest(`inner${field(prefix)}${left.hash}${right.hash}`),
});

/** Khoá -> dãy bit. Băm trước để cây cân dù khoá có giống nhau tới đâu. */
export const keyBits = async (key: string) =>
  Array.from(await digest(key), (digit) => Number.parseInt(digit, 16).toString(2).padStart(4, '0')).join('');

const commonLength = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
};

export const emptyTrie = (): Node => EMPTY;

/** Trả về cây mới, cây cũ còn nguyên. Chạm vào nhánh đã cắt thì báo lỗi thay vì đoán. */
export async function setBits(node: Node, bits: string, value: string): Promise<Node> {
  if (node.kind === 'pruned') throw new Error('Bằng chứng không chứa nhánh này');
  if (node.kind === 'empty') return leaf(bits, value);
  const own = node.kind === 'leaf' ? node.suffix : node.prefix;
  const shared = commonLength(own, bits);
  if (node.kind === 'leaf' && shared === own.length) return leaf(bits, value);
  if (node.kind === 'inner' && shared === own.length) {
    const rest = bits.slice(shared + 1);
    return bits[shared] === '0'
      ? inner(own, await setBits(node.left, rest, value), node.right)
      : inner(own, node.left, await setBits(node.right, rest, value));
  }
  // hai đường tách nhau ở giữa đoạn chung: chèn một nút vào đúng chỗ tách
  const remainder = own.slice(shared + 1);
  const moved = node.kind === 'leaf' ? await leaf(remainder, node.value) : await inner(remainder, node.left, node.right);
  const added = await leaf(bits.slice(shared + 1), value);
  return bits[shared] === '0' ? inner(own.slice(0, shared), added, moved) : inner(own.slice(0, shared), moved, added);
}

export function getBits(node: Node, bits: string): string | undefined {
  if (node.kind === 'pruned') throw new Error('Bằng chứng không chứa nhánh này');
  if (node.kind === 'empty') return undefined;
  if (node.kind === 'leaf') return node.suffix === bits ? node.value : undefined;
  if (!bits.startsWith(node.prefix)) return undefined;
  const at = node.prefix.length;
  return getBits(bits[at] === '0' ? node.left : node.right, bits.slice(at + 1));
}

/** Giữ đúng đường tới các khoá cần, mọi nhánh khác thay bằng mã băm. */
export function prune(node: Node, keys: string[]): Node {
  if (node.kind === 'empty' || node.kind === 'pruned') return node;
  if (!keys.length) return { kind: 'pruned', hash: node.hash };
  if (node.kind === 'leaf') return node;
  const at = node.prefix.length;
  const inside = keys.filter((bits) => bits.startsWith(node.prefix));
  const side = (bit: string) => inside.filter((bits) => bits[at] === bit).map((bits) => bits.slice(at + 1));
  return { ...node, left: prune(node.left, side('0')), right: prune(node.right, side('1')) };
}

/** Client nhận bằng chứng: tính lại mọi mã băm từ dưới lên, không tin trường `hash` server gửi. */
export async function verify(node: Node, root: string): Promise<Node> {
  const rebuild = async (n: Node): Promise<Node> => {
    if (n.kind === 'leaf') return leaf(n.suffix, n.value);
    if (n.kind === 'inner') return inner(n.prefix, await rebuild(n.left), await rebuild(n.right));
    return n.kind === 'empty' ? EMPTY : { kind: 'pruned', hash: n.hash };
  };
  const rebuilt = await rebuild(node);
  if (rebuilt.hash !== root) throw new Error('Mã băm gốc không khớp');
  return rebuilt;
}

export function countNodes(node: Node): { full: number; pruned: number } {
  if (node.kind === 'pruned') return { full: 0, pruned: 1 };
  if (node.kind !== 'inner') return { full: 1, pruned: 0 };
  const a = countNodes(node.left);
  const b = countNodes(node.right);
  return { full: a.full + b.full + 1, pruned: a.pruned + b.pruned };
}
