/**
 * Áp một danh sách lệnh thao tác DOM do server gửi về cùng response.
 *
 * Mỗi lệnh là `[lệnh, selector, theoPhầnTửGốc, nộiDung]`. Phần tử đích tìm như sau: nếu cờ thứ ba bật và có
 * `relativeTo` (phần tử đã gửi request) thì bắt đầu từ đó, không thì từ gốc tài liệu; có selector thì lấy phần
 * tử đầu tiên khớp trong phạm vi đó. Lệnh: `hide`, `show`, `setContent`, `appendContent`, `prependContent`,
 * `insertAfter`, `insertBefore`, `remove`, `replace`.
 *
 * Khác bản gốc:
 * - Bản gốc có lệnh `eval` chạy chuỗi từ server bằng `new Function`. Ở đây `eval` bị từ chối, trừ khi truyền
 *   `onEval` (ví dụ tra tên hàm trong một bảng cho phép).
 * - Bản gốc chỉ cảnh báo khi không thấy phần tử rồi vẫn thao tác trên `null`; lỗi đó ném ra và cả vòng lặp
 *   dừng, các lệnh sau không chạy. Ở đây lệnh đó bị bỏ qua và các lệnh sau vẫn chạy (`legacyStopOnMissing`
 *   giữ cách gốc).
 *
 * Ý tưởng từ AsyncDOM của Facebook. Đây là bản viết lại.
 */

export type DomCommand =
  | 'eval'
  | 'hide'
  | 'show'
  | 'setContent'
  | 'appendContent'
  | 'prependContent'
  | 'insertAfter'
  | 'insertBefore'
  | 'remove'
  | 'replace';

export type DomOp<C> = [cmd: DomCommand | string, selector: string | null, relative: boolean, content?: C];

export interface DomAdapter<E, C> {
  root: E;
  query(scope: E, selector: string): E | null;
  hide(el: E): void;
  show(el: E): void;
  setContent(el: E, c: C): void;
  appendContent(el: E, c: C): void;
  prependContent(el: E, c: C): void;
  insertAfter(el: E, c: C): void;
  insertBefore(el: E, c: C): void;
  remove(el: E): void;
  replace(el: E, c: C): void;
}

export interface DomOpsResult {
  applied: number;
  warnings: string[];
}

export function invokeDomOps<E, C>(
  ops: DomOp<C>[],
  relativeTo: E | null,
  a: DomAdapter<E, C>,
  o: { onEval?: (code: C | undefined, el: E | null) => void; legacyStopOnMissing?: boolean } = {},
): DomOpsResult {
  const warnings: string[] = [];
  let applied = 0;
  for (const [cmd, selector, relative, content] of ops) {
    let el: E | null = (relative && relativeTo) || null;
    if (selector) el = a.query(el ?? a.root, selector);
    if (cmd === 'eval') {
      if (!o.onEval) {
        warnings.push('Từ chối lệnh eval');
        continue;
      }
      o.onEval(content, el);
      applied++;
      continue;
    }
    if (!el) {
      warnings.push(`Không thấy phần tử cho lệnh ${cmd} (selector: ${selector})`);
      if (o.legacyStopOnMissing) break;
      continue;
    }
    switch (cmd) {
      case 'hide':
      case 'show':
      case 'remove':
        a[cmd](el);
        break;
      case 'setContent':
      case 'appendContent':
      case 'prependContent':
      case 'insertAfter':
      case 'insertBefore':
      case 'replace':
        a[cmd](el, content as C);
        break;
      default:
        warnings.push(`Lệnh không hợp lệ: ${cmd}`);
        continue;
    }
    applied++;
  }
  return { applied, warnings };
}

/** Adapter cho DOM thật. Chuỗi được chèn như chữ thường (text node), không phải HTML. */
export function browserDomAdapter(doc: Document): DomAdapter<Element, Node | string> {
  const node = (c: Node | string) => (typeof c === 'string' ? doc.createTextNode(c) : c);
  return {
    root: doc.documentElement,
    query: (scope, sel) => scope.querySelector(sel),
    hide: (el) => el.classList.add('hidden_elem'),
    show: (el) => el.classList.remove('hidden_elem'),
    setContent: (el, c) => el.replaceChildren(node(c)),
    appendContent: (el, c) => el.append(node(c)),
    prependContent: (el, c) => el.prepend(node(c)),
    insertAfter: (el, c) => el.after(node(c)),
    insertBefore: (el, c) => el.before(node(c)),
    remove: (el) => el.remove(),
    replace: (el, c) => el.replaceWith(node(c)),
  };
}
