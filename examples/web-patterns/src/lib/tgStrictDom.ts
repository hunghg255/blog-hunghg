/**
 * Hai pha đo và sửa DOM, kèm bộ bắt lỗi chỉ bật lúc dev, theo ý tưởng fasterdom/stricterdom của Telegram Web A.
 * Viết lại từ đầu. Khác bản gốc: chỉ canh bên trong `root`, và lỗi có kèm phần tử gây ra.
 */
export type Phase = 'measure' | 'mutate';

export interface Violation {
  kind: 'measure-in-mutate' | 'mutate-in-measure';
  /** tên thuộc tính vừa đọc, hoặc kiểu thay đổi vừa bắt được */
  detail: string;
  target: Node | undefined;
}

// ---------------------------------------------------------------- 1. Bộ lập lịch hai pha

export function createPhaseScheduler(nextFrame: (run: () => void) => void = (run) => requestAnimationFrame(run)) {
  let phase: Phase = 'measure';
  let measures: (() => void)[] = [];
  let mutations: (() => void)[] = [];
  let scheduled = false;

  const runAll = (tasks: (() => void)[]) => {
    for (const task of tasks) {
      try {
        task();
      } catch (error) {
        // một việc lỗi không được kéo đổ cả frame
        console.error(error);
      }
    }
  };

  const flush = () => {
    scheduled = false;
    const currentMeasures = measures;
    measures = [];
    runAll(currentMeasures);

    // Pha ghi nằm trong microtask riêng. MutationObserver cũng báo bằng microtask, nên khi nó gọi lại
    // thì biến `phase` vẫn còn đúng là pha đã gây ra thay đổi.
    Promise.resolve()
      .then(() => {
        phase = 'mutate';
        const currentMutations = mutations;
        mutations = [];
        runAll(currentMutations);
      })
      .then(() => {
        phase = 'measure';
      });
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    nextFrame(flush);
  };

  return {
    getPhase: () => phase,
    measure(task: () => void) {
      measures.push(task);
      schedule();
    },
    mutate(task: () => void) {
      mutations.push(task);
      schedule();
    },
  };
}

// ---------------------------------------------------------------- 2. Vá những chỗ đọc layout

type AnyFn = (...args: unknown[]) => unknown;

/** Bọc getter/hàm gốc để được báo mỗi lần có ai đọc. Trả về hàm khôi phục đúng như cũ. */
export function patchReads(
  proto: object,
  names: readonly string[],
  onRead: (name: string, self: unknown) => void,
): () => void {
  const originals = new Map<string, PropertyDescriptor>();
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor?.configurable) continue;
    if (descriptor.get) {
      const { get } = descriptor;
      originals.set(name, descriptor);
      // giữ nguyên setter: thiếu nó thì `el.scrollTop = 0` hỏng luôn
      Object.defineProperty(proto, name, {
        ...descriptor,
        get(this: unknown) {
          onRead(name, this);
          return get.call(this);
        },
      });
    } else if (typeof descriptor.value === 'function') {
      const method = descriptor.value as AnyFn;
      originals.set(name, descriptor);
      Object.defineProperty(proto, name, {
        ...descriptor,
        value(this: unknown, ...args: unknown[]) {
          onRead(name, this);
          return method.apply(this, args);
        },
      });
    }
  }
  return () => {
    for (const [name, descriptor] of originals) Object.defineProperty(proto, name, descriptor);
  };
}

const ELEMENT_READS = ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight', 'scrollTop', 'getBoundingClientRect'];
const HTML_ELEMENT_READS = ['offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'innerText'];

/** Bật bộ canh cho một vùng. Gọi hàm trả về để gỡ. */
export function guardPhases(root: HTMLElement, getPhase: () => Phase, report: (violation: Violation) => void) {
  const onRead = (name: string, self: unknown) => {
    if (getPhase() === 'mutate' && self instanceof Node && root.contains(self)) {
      report({ kind: 'measure-in-mutate', detail: name, target: self });
    }
  };
  const restoreElement = patchReads(Element.prototype, ELEMENT_READS, onRead);
  const restoreHtmlElement = patchReads(HTMLElement.prototype, HTML_ELEMENT_READS, onRead);

  const observer = new MutationObserver((records) => {
    if (getPhase() === 'mutate') return;
    for (const record of records) {
      report({
        kind: 'mutate-in-measure',
        detail: record.type === 'attributes' ? `thuộc tính ${record.attributeName}` : record.type,
        target: record.target,
      });
    }
  });
  observer.observe(root, { childList: true, attributes: true, subtree: true });

  return () => {
    observer.disconnect();
    restoreHtmlElement();
    restoreElement();
  };
}
