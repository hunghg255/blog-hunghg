/**
 * Bật tắt "behavior" (hành vi gắn thêm) cho một đối tượng chủ: bản viết lại ý tưởng của
 * BehaviorsMixin (Facebook). Viết lại từ đầu.
 * Behavior là một lớp nhận đối tượng chủ trong constructor và có `enable`/`disable`.
 */

export interface Behavior {
  enable(): void;
  disable(): void;
  /** Tuỳ chọn: dọn hẳn khi đối tượng chủ bị huỷ. */
  destroy?(): void;
}

export type BehaviorClass<H> = new (host: H) => Behavior;

/* ---------------- Mô phỏng bản gốc ---------------- */

let nextLegacyId = 1;

/** Đóng dấu id lên chính hàm khởi tạo. Thuộc tính tĩnh được lớp con thừa kế, nên lớp con có thể đọc nhầm id của lớp cha. */
export function legacyBehaviorId(ctor: { __BEHAVIOR_ID?: number }): number {
  if (!ctor.__BEHAVIOR_ID) ctor.__BEHAVIOR_ID = nextLegacyId++;
  return ctor.__BEHAVIOR_ID;
}

class LegacyGuard {
  private on = false;
  readonly inner: Behavior;
  constructor(inner: Behavior) {
    this.inner = inner;
  }
  enable() {
    if (!this.on) {
      this.on = true;
      this.inner.enable();
    }
  }
  disable() {
    if (this.on) {
      this.on = false;
      this.inner.disable();
    }
  }
}

/** Mô phỏng phần mixin: bảng behavior theo id, bọc mỗi behavior trong một lớp chặn bật hai lần. */
export class LegacyBehaviorHost {
  private behaviors: Record<number, LegacyGuard> | null = null;

  enableBehavior(ctor: BehaviorClass<this>): this {
    this.behaviors ??= {};
    const id = legacyBehaviorId(ctor as unknown as { __BEHAVIOR_ID?: number });
    this.behaviors[id] ??= new LegacyGuard(new ctor(this));
    this.behaviors[id].enable();
    return this;
  }

  disableBehavior(ctor: BehaviorClass<this>): this {
    if (this.behaviors) this.behaviors[legacyBehaviorId(ctor as unknown as { __BEHAVIOR_ID?: number })]?.disable();
    return this;
  }

  hasBehavior(ctor: BehaviorClass<this>): boolean {
    return Boolean(this.behaviors && legacyBehaviorId(ctor as unknown as { __BEHAVIOR_ID?: number }) in this.behaviors);
  }

  destroyBehaviors(): void {
    if (this.behaviors) {
      for (const k in this.behaviors) this.behaviors[k].disable();
      this.behaviors = {};
    }
  }

  /** Behavior thật đang được dùng cho một lớp (để demo thấy lớp con bị gộp vào lớp cha). */
  instanceFor(ctor: BehaviorClass<this>): Behavior | undefined {
    return this.behaviors?.[legacyBehaviorId(ctor as unknown as { __BEHAVIOR_ID?: number })]?.inner;
  }
}

/* ---------------- Bản viết lại ---------------- */

interface Slot {
  behavior: Behavior;
  on: boolean;
}

export interface BehaviorErrors {
  errors: unknown[];
}

/**
 * Bảng behavior theo đúng hàm khởi tạo (Map giữ khoá là chính lớp), không ghi gì lên lớp.
 * `enable` trả hàm tắt; `isEnabled` tách khỏi `has`; `destroyAll` gọi `destroy` nếu có và gom lỗi.
 */
export class BehaviorSet<H> {
  private readonly slots = new Map<BehaviorClass<H>, Slot>();
  private readonly host: H;
  private destroyed = false;

  constructor(host: H) {
    this.host = host;
  }

  enable(ctor: BehaviorClass<H>): () => void {
    if (this.destroyed) throw new Error('Đối tượng chủ đã bị huỷ');
    let slot = this.slots.get(ctor);
    if (!slot) {
      slot = { behavior: new ctor(this.host), on: false };
      this.slots.set(ctor, slot);
    }
    if (!slot.on) {
      slot.behavior.enable();
      slot.on = true;
    }
    return () => this.disable(ctor);
  }

  disable(ctor: BehaviorClass<H>): void {
    const slot = this.slots.get(ctor);
    if (slot?.on) {
      slot.on = false;
      slot.behavior.disable();
    }
  }

  /** Đã từng tạo behavior này chưa (kể cả đang tắt). */
  has(ctor: BehaviorClass<H>): boolean {
    return this.slots.has(ctor);
  }

  isEnabled(ctor: BehaviorClass<H>): boolean {
    return this.slots.get(ctor)?.on ?? false;
  }

  instanceFor(ctor: BehaviorClass<H>): Behavior | undefined {
    return this.slots.get(ctor)?.behavior;
  }

  /** Tắt rồi huỷ mọi behavior theo thứ tự ngược lúc tạo. Một behavior lỗi không chặn các behavior còn lại. */
  destroyAll(): BehaviorErrors {
    const errors: unknown[] = [];
    for (const slot of [...this.slots.values()].reverse()) {
      try {
        if (slot.on) {
          slot.on = false;
          slot.behavior.disable();
        }
        slot.behavior.destroy?.();
      } catch (err) {
        errors.push(err);
      }
    }
    this.slots.clear();
    this.destroyed = true;
    return { errors };
  }
}
