/**
 * Điều khiển toàn màn hình cho trình phát video: dò hỗ trợ, gọi API có tiền tố của trình duyệt cũ,
 * nghe sự kiện đổi trạng thái, và chỉ đăng ký nghe khi có người cần
 * (ý tưởng từ CometFullScreen + VideoPlayerFullscreenController của Facebook).
 *
 * Bản gốc:
 *  - `isSupported` hỏi `typeof document.fullscreenEnabled === "function"`, nhưng đó là thuộc tính
 *    boolean, nên câu hỏi luôn sai (trừ khi có polyfill lạ);
 *  - đăng ký cùng một hàm cho cả bốn tên sự kiện (webkit, moz, MS, chuẩn); trình duyệt nào phát
 *    cả tên có tiền tố lẫn tên chuẩn thì người nghe chạy hai lần;
 *  - trả thẳng giá trị của hàm request, mà bản có tiền tố cũ trả undefined chứ không phải Promise;
 *    không hỗ trợ thì `Promise.reject()` không lý do, và controller bỏ qua Promise đó;
 *  - "đang toàn màn hình" là `fullscreenElement === phần tử của player`: nếu cha của player được
 *    phóng to thì player vẫn nghĩ mình không toàn màn hình;
 *  - gọi người nghe bằng forEach trên chính mảng; một người nghe tự gỡ mình giữa chừng làm người kế
 *    bị bỏ qua.
 * Phần đáng học: đếm người nghe, đăng ký sự kiện khi có người đầu tiên và gỡ khi người cuối rời đi;
 * yêu cầu trùng trạng thái hiện tại thì không làm gì.
 */

export interface FsElement {
  requestFullscreen?: () => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
  contains?: (other: FsElement) => boolean;
}

export interface FsDocument {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: FsElement | null;
  webkitFullscreenElement?: FsElement | null;
  exitFullscreen?: () => Promise<void> | void;
  webkitExitFullscreen?: () => Promise<void> | void;
  onfullscreenchange?: unknown;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
}

export const CHANGE_EVENTS = ['webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange', 'fullscreenchange'];

/** Câu hỏi của bản gốc (rút về hai tên): luôn sai trên trình duyệt thật. */
export function legacyIsSupported(doc: FsDocument): boolean {
  return (
    (typeof doc.webkitFullscreenEnabled === 'function' || typeof doc.fullscreenEnabled === 'function') &&
    (typeof doc.webkitExitFullscreen === 'function' || typeof doc.exitFullscreen === 'function')
  );
}

export function isSupported(doc: FsDocument): boolean {
  const enabled = doc.fullscreenEnabled === true || doc.webkitFullscreenEnabled === true;
  return enabled && (typeof doc.exitFullscreen === 'function' || typeof doc.webkitExitFullscreen === 'function');
}

export function fullscreenElement(doc: FsDocument): FsElement | null {
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/** Chọn MỘT tên sự kiện: chuẩn nếu có (trình duyệt hỗ trợ thì `document.onfullscreenchange` là null), không thì webkit. */
export function changeEventName(doc: FsDocument): string {
  return doc.onfullscreenchange !== undefined ? 'fullscreenchange' : 'webkitfullscreenchange';
}

export interface Controller {
  isFullscreen(): boolean;
  /** Bản mới trả Promise<boolean>; bản gốc không trả gì. */
  set(on: boolean): Promise<boolean> | void;
  subscribe(fn: () => void): { remove(): void };
  /** Số lần đã gắn listener vào document (để demo đếm). */
  attachCount(): number;
}

/** Phỏng theo bản gốc. */
export function createLegacyController(doc: FsDocument, ref: { current: FsElement | null }): Controller {
  const listeners: Array<() => void> = [];
  let unsubscribe: (() => void) | null = null;
  let attached = 0;
  const notify = () => listeners.forEach((l) => l());
  const isFs = () => ref.current != null && fullscreenElement(doc) === ref.current;
  return {
    isFullscreen: isFs,
    set(on) {
      const el = ref.current;
      if (el == null) throw new Error('Requested full screen while the element is not present');
      if (on === isFs()) return;
      if (on) {
        const fn = el.requestFullscreen ?? el.webkitRequestFullscreen;
        void (typeof fn === 'function' ? fn.call(el) : Promise.reject());
      } else {
        const fn = doc.exitFullscreen ?? doc.webkitExitFullscreen;
        void (typeof fn === 'function' ? fn.call(doc) : Promise.reject());
      }
    },
    subscribe(fn) {
      if (listeners.length === 0 && unsubscribe == null) {
        CHANGE_EVENTS.forEach((name) => doc.addEventListener(name, notify));
        attached += CHANGE_EVENTS.length;
        unsubscribe = () => CHANGE_EVENTS.forEach((name) => doc.removeEventListener(name, notify));
      }
      listeners.push(fn);
      return {
        remove() {
          const i = listeners.indexOf(fn);
          if (i !== -1) listeners.splice(i, 1);
          if (listeners.length === 0 && unsubscribe != null) {
            unsubscribe();
            unsubscribe = null;
          }
        },
      };
    },
    attachCount: () => attached,
  };
}

export interface ControllerOptions {
  /** true: player nằm trong phần tử đang phóng to cũng tính là toàn màn hình. */
  countAncestor?: boolean;
  onError?: (reason: unknown) => void;
}

export function createController(doc: FsDocument, ref: { current: FsElement | null }, opts: ControllerOptions = {}): Controller {
  let listeners: Array<() => void> = [];
  let detach: (() => void) | null = null;
  let attached = 0;
  let last: FsElement | null = fullscreenElement(doc);

  const isFs = () => {
    const el = ref.current;
    const fs = fullscreenElement(doc);
    if (el == null || fs == null) return false;
    if (fs === el) return true;
    return opts.countAncestor === true && typeof fs.contains === 'function' && fs.contains(el);
  };

  const onChange = () => {
    const now = fullscreenElement(doc);
    if (now === last) return; // cùng một lần đổi đến qua hai tên sự kiện
    last = now;
    for (const l of listeners.slice()) l(); // chép mảng: ai tự gỡ giữa chừng cũng không làm lỡ người kế
  };

  const call = (fn: (() => Promise<void> | void) | undefined, self: unknown): Promise<boolean> => {
    if (typeof fn !== 'function') {
      opts.onError?.(new Error('Trình duyệt không hỗ trợ toàn màn hình'));
      return Promise.resolve(false);
    }
    try {
      return Promise.resolve(fn.call(self)).then(
        () => true,
        (reason: unknown) => {
          opts.onError?.(reason);
          return false;
        },
      );
    } catch (reason) {
      opts.onError?.(reason);
      return Promise.resolve(false);
    }
  };

  return {
    isFullscreen: isFs,
    set(on) {
      const el = ref.current;
      if (el == null) return Promise.reject(new Error('Chưa có phần tử player'));
      if (on === isFs()) return Promise.resolve(true);
      return on ? call(el.requestFullscreen ?? el.webkitRequestFullscreen, el) : call(doc.exitFullscreen ?? doc.webkitExitFullscreen, doc);
    },
    subscribe(fn) {
      if (listeners.length === 0 && detach == null) {
        const name = changeEventName(doc);
        last = fullscreenElement(doc);
        doc.addEventListener(name, onChange);
        attached += 1;
        detach = () => doc.removeEventListener(name, onChange);
      }
      listeners = [...listeners, fn];
      let removed = false;
      return {
        remove() {
          if (removed) return;
          removed = true;
          listeners = listeners.filter((l) => l !== fn);
          if (listeners.length === 0 && detach != null) {
            detach();
            detach = null;
          }
        },
      };
    },
    attachCount: () => attached,
  };
}

/**
 * Document giả để demo và test: phát sự kiện theo kiểu trình duyệt được chọn.
 *  - 'both': phát cả tên webkit lẫn tên chuẩn cho mỗi lần đổi;
 *  - 'webkit-old': chỉ có API webkit, hàm request trả undefined;
 *  - 'none': không có API nào.
 */
export type FakeKind = 'both' | 'webkit-old' | 'none';

export class FakeDocument implements FsDocument {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: FsElement | null;
  webkitFullscreenElement?: FsElement | null;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
  onfullscreenchange?: unknown;
  private handlers = new Map<string, Array<() => void>>();
  readonly kind: FakeKind;

  constructor(kind: FakeKind) {
    this.kind = kind;
    if (kind === 'both') {
      this.fullscreenEnabled = true;
      this.webkitFullscreenEnabled = true;
      this.fullscreenElement = null;
      this.webkitFullscreenElement = null;
      this.onfullscreenchange = null;
      this.exitFullscreen = () => {
        this.enter(null);
        return Promise.resolve();
      };
      this.webkitExitFullscreen = () => this.enter(null);
    } else if (kind === 'webkit-old') {
      this.webkitFullscreenEnabled = true;
      this.webkitFullscreenElement = null;
      this.webkitExitFullscreen = () => this.enter(null);
    }
  }

  /** Tạo một phần tử; `parent` để thử trường hợp cha được phóng to. */
  element(parent?: FsElement): FsElement {
    const el: FsElement = {
      contains: (other) => other === el || (other as { parent?: FsElement }).parent === el,
    };
    (el as { parent?: FsElement }).parent = parent;
    if (this.kind === 'both') el.requestFullscreen = () => Promise.resolve(this.enter(el));
    if (this.kind !== 'none') el.webkitRequestFullscreen = () => this.enter(el); // trả undefined
    return el;
  }

  enter(el: FsElement | null) {
    if (this.kind === 'both') this.fullscreenElement = el;
    if (this.kind !== 'none') this.webkitFullscreenElement = el;
    if (this.kind !== 'none') this.emit('webkitfullscreenchange');
    if (this.kind === 'both') this.emit('fullscreenchange');
  }

  addEventListener(type: string, fn: () => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }

  removeEventListener(type: string, fn: () => void) {
    this.handlers.set(
      type,
      (this.handlers.get(type) ?? []).filter((f) => f !== fn),
    );
  }

  listenerCount(): number {
    let n = 0;
    this.handlers.forEach((list) => (n += list.length));
    return n;
  }

  private emit(type: string) {
    (this.handlers.get(type) ?? []).slice().forEach((f) => f());
  }
}
