import { useRef, useState } from 'react';
import { BehaviorSet, LegacyBehaviorHost, type Behavior, type BehaviorClass } from '../lib/behaviors';
import { Log, Stat, useLog } from './shared';

type Note = (text: string) => void;

/** Mỗi đối tượng chủ có một hàm ghi log để behavior báo khi được bật tắt. */
interface Host {
  note: Note;
}

class CloseOnOutsideClick implements Behavior {
  static label = 'Đóng khi bấm ra ngoài';
  protected host: Host;
  constructor(host: Host) {
    this.host = host;
  }
  enable() {
    this.host.note(`bật "${CloseOnOutsideClick.label}"`);
  }
  disable() {
    this.host.note(`tắt "${CloseOnOutsideClick.label}"`);
  }
}

/** Lớp con: giống lớp cha nhưng bỏ qua cú bấm vào menu con. */
class CloseOnOutsideClickExceptSubmenu extends CloseOnOutsideClick {
  static label = 'Đóng khi bấm ra ngoài, trừ menu con';
  enable() {
    this.host.note(`bật "${CloseOnOutsideClickExceptSubmenu.label}"`);
  }
  disable() {
    this.host.note(`tắt "${CloseOnOutsideClickExceptSubmenu.label}"`);
  }
}

class CloseOnScroll implements Behavior {
  static label = 'Đóng khi cuộn';
  private host: Host;
  constructor(host: Host) {
    this.host = host;
  }
  enable() {
    this.host.note(`bật "${CloseOnScroll.label}"`);
  }
  disable() {
    this.host.note(`tắt "${CloseOnScroll.label}"`);
  }
}

const CLASSES = [CloseOnOutsideClick, CloseOnOutsideClickExceptSubmenu, CloseOnScroll] as const;
type Cls = (typeof CLASSES)[number];

class LegacyPopover extends LegacyBehaviorHost implements Host {
  note: Note;
  constructor(note: Note) {
    super();
    this.note = note;
  }
}

/** Lớp mới tạo lại mỗi lần đặt lại, để dấu id của bản gốc không còn từ lần trước. */
function freshClasses() {
  class A extends CloseOnOutsideClick {}
  class B extends A {
    static label = CloseOnOutsideClickExceptSubmenu.label;
    enable() {
      this.host.note(`bật "${B.label}"`);
    }
    disable() {
      this.host.note(`tắt "${B.label}"`);
    }
  }
  class C extends CloseOnScroll {}
  return [A, B, C] as unknown as Cls[];
}

export default function BehaviorsDemo() {
  const { lines, add, clear } = useLog();
  const [, setTick] = useState(0);
  const rerender = () => setTick((t) => t + 1);
  const make = () => {
    const classes = freshClasses();
    const legacy = new LegacyPopover((t) => add(`Bản gốc: ${t}`, 'warn'));
    const fresh = new BehaviorSet<Host>({ note: (t) => add(`Bản mới: ${t}`, 'ok') });
    return { classes, legacy, fresh };
  };
  const state = useRef(make());
  const { classes, legacy, fresh } = state.current;

  function reset() {
    state.current = make();
    clear();
    rerender();
  }

  function enable(i: number) {
    const { classes, legacy, fresh } = state.current;
    const c = classes[i];
    add(`enable(${CLASSES[i].label})`, 'muted');
    legacy.enableBehavior(c as unknown as BehaviorClass<LegacyPopover>);
    fresh.enable(c as unknown as BehaviorClass<Host>);
    rerender();
  }

  function disable(i: number) {
    const { classes, legacy, fresh } = state.current;
    const c = classes[i];
    add(`disable(${CLASSES[i].label})`, 'muted');
    legacy.disableBehavior(c as unknown as BehaviorClass<LegacyPopover>);
    fresh.disable(c as unknown as BehaviorClass<Host>);
    rerender();
  }

  function script(order: 'parentFirst' | 'childFirst') {
    reset();
    const seq = order === 'parentFirst' ? [0, 1] : [1, 0];
    setTimeout(() => {
      for (const i of seq) enable(i);
    });
  }

  const which = (b: Behavior | undefined) =>
    b === undefined ? '(chưa tạo)' : (b.constructor as unknown as { label: string }).label;

  return (
    <div className='page'>
      <p className='hint'>
        Một popover bật thêm hành vi bằng lớp. "Đóng khi bấm ra ngoài, trừ menu con" là lớp con của "Đóng khi bấm ra ngoài". Bản gốc đóng dấu
        id lên chính lớp, và lớp con thừa kế thuộc tính tĩnh đó, nên thứ tự bật quyết định lớp con có được bật hay không.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => script('parentFirst')}>
          Bật lớp cha rồi lớp con
        </button>
        <button className='btn' onClick={() => script('childFirst')}>
          Bật lớp con rồi lớp cha
        </button>
        <button className='btn' onClick={reset}>
          Đặt lại
        </button>
      </div>
      {CLASSES.map((c, i) => (
        <div className='toolbar' key={c.label}>
          <span style={{ minWidth: 240 }}>{c.label}</span>
          <button className='btn' onClick={() => enable(i)}>
            Bật
          </button>
          <button className='btn' onClick={() => disable(i)}>
            Tắt
          </button>
        </div>
      ))}
      <div className='stats'>
        <Stat label='Bản gốc: lớp con thực chất là' value={which(legacy.instanceFor(classes[1] as unknown as BehaviorClass<LegacyPopover>))} />
        <Stat label='Bản mới: lớp con thực chất là' value={which(fresh.instanceFor(classes[1] as unknown as BehaviorClass<Host>))} />
        <Stat label='Bản mới: đang bật' value={classes.filter((c) => fresh.isEnabled(c as unknown as BehaviorClass<Host>)).length} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
