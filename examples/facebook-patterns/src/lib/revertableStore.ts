/**
 * Viết lại ý tưởng của `DataAtomBase` (Ads Manager, bộ điều phối "Laminar"):
 * - mỗi store đăng ký kèm danh sách action nó nghe, dispatch chỉ gọi đúng các store đó;
 * - store phụ thuộc store khác (deps) được kéo vào theo bao đóng: A đổi thì B (phụ thuộc A) chạy lại;
 * - store chạy theo thứ tự phụ thuộc, lỗi trong một store bị bắt và ghi kèm tên store + action;
 * - mỗi lần dispatch chụp một bản ghi (số thứ tự, action, state sau) cho công cụ gỡ lỗi;
 * - "du hành thời gian": revert về một bản ghi cũ thì TẠM DỪNG dispatch, action mới xếp hàng;
 *   commitRevert giữ trạng thái cũ và bỏ hàng đợi, undoRevert quay về hiện tại và phát lại hàng đợi.
 * Khác bản gốc: thứ tự chạy tính bằng sắp xếp topo (bản gốc dùng waitFor trong từng callback),
 * không có reducer kiểu Flux cũ, không gom cập nhật React.
 */

export interface Action {
  type: string;
  [k: string]: unknown;
}

export type State = Record<string, unknown>;

export interface StoreSpec<S = unknown> {
  name: string;
  initial: S;
  /** Action store này nghe. Bỏ trống: nghe mọi action. */
  actions?: string[];
  /** Store đọc state của các store khác: chạy sau chúng, và chạy lại khi chúng đổi. */
  deps?: string[];
  reduce(state: S, action: Action, all: State): S;
}

export interface Snapshot {
  seq: number;
  action: Action;
  ran: string[];
  changed: string[];
  state: State;
}

export interface RevertableStore {
  register<S>(spec: StoreSpec<S>): void;
  unregister(name: string): void;
  dispatch(action: Action): void;
  getState(): State;
  history(): readonly Snapshot[];
  isPaused(): boolean;
  queued(): readonly Action[];
  revert(to: State): void;
  commitRevert(): void;
  undoRevert(): void;
  subscribe(fn: (state: State, reason: 'dispatch' | 'revert' | 'undo') => void): () => void;
}

export interface RevertableOptions {
  historyLimit?: number;
  onError?(err: unknown, store: string, action: string): void;
}

export function createRevertableStore(opts: RevertableOptions = {}): RevertableStore {
  const specs = new Map<string, StoreSpec<any>>();
  const byAction = new Map<string, Set<string>>();
  const listenAll = new Set<string>();
  const dependents = new Map<string, Set<string>>();
  let state: State = {};
  let seq = 0;
  let paused = false;
  let liveState: State | null = null;
  const queue: Action[] = [];
  const log: Snapshot[] = [];
  const subs = new Set<(s: State, r: 'dispatch' | 'revert' | 'undo') => void>();
  const limit = opts.historyLimit ?? 50;

  const emit = (r: 'dispatch' | 'revert' | 'undo') => subs.forEach((f) => f(state, r));

  /** Store phụ thuộc trực tiếp hoặc gián tiếp vào các store trong `seed`. */
  function closure(seed: Iterable<string>): Set<string> {
    const out = new Set(seed);
    const stack = [...out];
    while (stack.length) {
      const s = stack.pop()!;
      for (const d of dependents.get(s) ?? []) {
        if (!out.has(d)) {
          out.add(d);
          stack.push(d);
        }
      }
    }
    return out;
  }

  /** Sắp topo: deps chạy trước. Vòng phụ thuộc → ném lỗi ngay khi dispatch. */
  function order(names: Set<string>): string[] {
    const done = new Set<string>();
    const visiting = new Set<string>();
    const res: string[] = [];
    const visit = (n: string) => {
      if (done.has(n)) return;
      if (visiting.has(n)) throw new Error(`vòng phụ thuộc tại store "${n}"`);
      visiting.add(n);
      for (const d of specs.get(n)?.deps ?? []) if (names.has(d)) visit(d);
      visiting.delete(n);
      done.add(n);
      res.push(n);
    };
    [...names].sort().forEach(visit);
    return res;
  }

  function run(action: Action): void {
    const direct = new Set<string>(listenAll);
    for (const n of byAction.get(action.type) ?? []) direct.add(n);
    const targets = closure(direct);
    const next: State = { ...state };
    const changed = new Set<string>();
    const ran: string[] = [];
    for (const name of order(targets)) {
      const spec = specs.get(name);
      if (!spec) continue;
      const isDirect = direct.has(name);
      const depChanged = (spec.deps ?? []).some((d) => changed.has(d));
      // store chỉ được kéo vào vì phụ thuộc: bỏ qua nếu không dep nào thực sự đổi
      if (!isDirect && !depChanged) continue;
      ran.push(name);
      try {
        const v = spec.reduce(next[name], action, next);
        if (!Object.is(v, next[name])) {
          next[name] = v;
          changed.add(name);
        }
      } catch (err) {
        opts.onError?.(err, name, action.type);
      }
    }
    state = next;
    log.push({ seq: ++seq, action, ran, changed: [...changed], state });
    if (log.length > limit) log.shift();
  }

  return {
    register(spec) {
      if (specs.has(spec.name)) throw new Error(`store "${spec.name}" đã đăng ký`);
      specs.set(spec.name, spec);
      if (spec.actions) {
        for (const a of spec.actions) {
          let s = byAction.get(a);
          if (!s) byAction.set(a, (s = new Set()));
          s.add(spec.name);
        }
      } else listenAll.add(spec.name);
      for (const d of spec.deps ?? []) {
        let s = dependents.get(d);
        if (!s) dependents.set(d, (s = new Set()));
        s.add(spec.name);
      }
      state = { ...state, [spec.name]: spec.initial };
    },
    unregister(name) {
      const spec = specs.get(name);
      if (!spec) return;
      specs.delete(name);
      listenAll.delete(name);
      for (const a of spec.actions ?? []) byAction.get(a)?.delete(name);
      for (const d of spec.deps ?? []) dependents.get(d)?.delete(name);
      const { [name]: _gone, ...rest } = state;
      state = rest;
    },
    dispatch(action) {
      if (paused) {
        queue.push(action);
        return;
      }
      run(action);
      emit('dispatch');
    },
    getState: () => state,
    history: () => log,
    isPaused: () => paused,
    queued: () => queue,
    revert(to) {
      if (!paused) liveState = state;
      paused = true;
      // khoá không có trong bản ghi cũ thì xoá đi (store đăng ký sau thời điểm đó)
      const next: State = {};
      for (const k of Object.keys(state)) if (Object.prototype.hasOwnProperty.call(to, k)) next[k] = to[k];
      state = next;
      emit('revert');
    },
    commitRevert() {
      if (!paused) return;
      paused = false;
      liveState = null;
      queue.length = 0;
    },
    undoRevert() {
      if (!paused || !liveState) return;
      state = liveState;
      liveState = null;
      paused = false;
      emit('undo');
      // phát lại theo đúng thứ tự đã xếp; dispatch trong lúc phát lại cũng xếp sau
      while (queue.length && !paused) {
        run(queue.shift()!);
        emit('dispatch');
      }
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
