/**
 * Viết lại ý tưởng của `DraftEditorCompositionHandler` + `DOMObserver` + `DraftOffsetKey` (Draft.js, MIT):
 * gõ bằng bộ gõ (IME: Telex, Pinyin, Kana...) trong một ô soạn thảo do React vẽ.
 * - Trong lúc gõ ghép (compositionstart … compositionend), trình soạn thảo KHÔNG đụng vào DOM, để
 *   trình duyệt tự sửa nút chữ. Một MutationObserver ghi lại nút nào bị sửa;
 * - mỗi lá (span) mang `data-offset-key = "blockKey-decoratorKey-leafKey"`, nên mỗi thay đổi biết nó
 *   thuộc lá nào. Thay đổi sau cùng của cùng một lá đè lên thay đổi trước;
 * - compositionend chưa chốt ngay: chờ 20 ms, vì có trình duyệt bắn compositionend rồi lại
 *   compositionstart cho chữ kế tiếp. Một phím bấm thường trong lúc chờ thì chốt luôn;
 * - lúc chốt: mỗi lá bị sửa được thay bằng chữ mới trong DOM, giữ kiểu chữ ở đầu lá. Sau đó vẽ lại.
 * Khác bản gốc: không phụ thuộc React hay Immutable; trạng thái nằm trong một đối tượng thay vì biến
 * cấp module; có hàm chốt thuần để kiểm thử.
 */

import { generateTree, type Block, type CompositeDecorator } from './blockTree';

const SEP = '-';

export function encodeOffsetKey(blockKey: string, decoratorKey: number, leafKey: number): string {
  return blockKey + SEP + decoratorKey + SEP + leafKey;
}

/** Tách từ phải sang trái, nên khoá khối được phép chứa dấu "-". */
export function decodeOffsetKey(key: string): { blockKey: string; decoratorKey: number; leafKey: number } {
  const parts = key.split(SEP);
  const leafKey = parseInt(parts.pop() ?? '', 10);
  const decoratorKey = parseInt(parts.pop() ?? '', 10);
  return { blockKey: parts.join(SEP), decoratorKey, leafKey };
}

/** Phần cần thiết của một MutationRecord, đã đổi nút đích thành offset key của lá chứa nó. */
export interface MutationLike {
  type: 'characterData' | 'childList';
  /** textContent của nút đích sau khi sửa */
  text: string;
  /** số nút bị gỡ (chỉ với childList) */
  removedCount?: number;
  offsetKey: string | null;
}

/** Chữ mới của lá, hoặc null nếu thay đổi này không nói gì về chữ. */
export function mutationText(m: MutationLike): string | null {
  if (m.type === 'characterData') return m.text !== '' ? m.text : null;
  if (m.removedCount) return ''; // nút chữ bị gỡ hẳn: lá thành rỗng
  return m.text !== '' ? m.text : null;
}

/** Sổ thay đổi: offset key → chữ cuối cùng. Tương đương phần `registerMutation` của DOMObserver. */
export class MutationLog {
  private map = new Map<string, string>();
  add(m: MutationLike): void {
    const text = mutationText(m);
    if (text == null) return;
    if (m.offsetKey == null) throw new Error('mutation ngoài lá: không tìm được data-offset-key');
    this.map.delete(m.offsetKey); // giữ thứ tự theo lần sửa cuối
    this.map.set(m.offsetKey, text);
  }
  flush(): Map<string, string> {
    const out = this.map;
    this.map = new Map();
    return out;
  }
  get size() {
    return this.map.size;
  }
}

function replaceRange(block: Block, start: number, end: number, text: string): Block {
  const style = block.chars[start] ?? block.chars[start - 1] ?? block.chars[0];
  const fill = style ? Array.from({ length: text.length }, () => style) : [];
  return {
    ...block,
    text: block.text.slice(0, start) + text + block.text.slice(end),
    chars: [...block.chars.slice(0, start), ...fill, ...block.chars.slice(end)],
  };
}

export interface ApplyReport {
  applied: { offsetKey: string; start: number; end: number; text: string }[];
  skipped: string[];
}

/**
 * Chốt: thay chữ của từng lá bị sửa. Cây được dựng lại sau mỗi lần thay (như bản gốc), vì lá thay xong
 * giữ kiểu ở đầu lá nên số lá không đổi và leafKey cũ vẫn trỏ đúng lá.
 */
export function applyMutations(
  blocks: Record<string, Block>,
  mutations: Map<string, string>,
  decorator?: CompositeDecorator<unknown> | null,
  report: ApplyReport = { applied: [], skipped: [] },
): Record<string, Block> {
  const out = { ...blocks };
  for (const [offsetKey, text] of mutations) {
    const { blockKey, decoratorKey, leafKey } = decodeOffsetKey(offsetKey);
    const block = out[blockKey];
    const leaf = block ? generateTree(block, decorator)[decoratorKey]?.leaves[leafKey] : undefined;
    if (!block || !leaf) {
      report.skipped.push(offsetKey);
      continue;
    }
    out[blockKey] = replaceRange(block, leaf.start, leaf.end, text);
    report.applied.push({ offsetKey, start: leaf.start, end: leaf.end, text });
  }
  return out;
}

export interface CompositionOptions {
  /** Bắt đầu ghi thay đổi DOM (tạo MutationObserver). */
  startObserving: () => void;
  /** Dừng ghi và trả các thay đổi đã gom. */
  stopAndFlush: () => Map<string, string>;
  /** Nhận thay đổi đã gom; rỗng nghĩa là chỉ cần thoát chế độ gõ ghép. */
  commit: (mutations: Map<string, string>) => void;
  delay?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

export type KeyDecision = 'pass' | 'prevent';

/** Máy trạng thái của lúc gõ ghép. Một đối tượng cho mỗi ô soạn thảo. */
export class CompositionController {
  composing = false;
  /** đã chốt sau compositionend gần nhất chưa */
  resolved = true;
  private observing = false;
  private readonly opts: CompositionOptions;
  private readonly delay: number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;

  constructor(opts: CompositionOptions) {
    this.opts = opts;
    this.delay = opts.delay ?? 20;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  }

  onCompositionStart(): void {
    this.composing = true;
    if (!this.observing) {
      this.observing = true;
      this.opts.startObserving();
    }
  }

  onCompositionEnd(): void {
    this.resolved = false;
    this.composing = false;
    this.setTimer(() => {
      if (!this.resolved) this.resolve();
    }, this.delay);
  }

  /** Trả 'prevent' cho phím phải chặn. Phím thường khi không gõ ghép thì chốt trước rồi cho qua. */
  onKeyDown(key: string): KeyDecision {
    if (!this.composing) {
      if (!this.resolved) this.resolve();
      return 'pass';
    }
    return key === 'ArrowLeft' || key === 'ArrowRight' ? 'prevent' : 'pass';
  }

  onKeyPress(key: string): KeyDecision {
    return key === 'Enter' && this.composing ? 'prevent' : 'pass';
  }

  resolve(): void {
    if (this.composing) return;
    const mutations = this.observing ? this.opts.stopAndFlush() : new Map<string, string>();
    this.observing = false;
    this.resolved = true;
    this.opts.commit(mutations);
  }
}
