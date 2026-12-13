import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { liftOutOfScroller, selectorKeyAction, SelectorModel, type Lifted } from '../lib/selectorMenu';
import { Log, useLog } from './shared';

const OPTIONS = [
  { value: 'public', label: 'Công khai', tooltip: 'Mọi người trên và ngoài Facebook' },
  { value: 'friends', label: 'Bạn bè', tooltip: 'Bạn bè của bạn' },
  { value: 'close', label: 'Bạn thân' },
  { value: 'only_me', label: 'Chỉ mình tôi' },
  { value: 'custom', label: 'Tuỳ chỉnh', disabled: true },
];

export default function SelectorLayerDemo() {
  const [lift, setLift] = useState(true);
  const [multiple, setMultiple] = useState(false);
  const [autosubmit, setAutosubmit] = useState(true);
  const [submits, setSubmits] = useState(0);
  const { lines, add } = useLog(20);
  return (
    <div className='page'>
      <p className='hint'>Dropdown nằm trong một khung cao 140px có overflow: auto. Không nâng lên lớp nổi thì menu bị khung cắt. Nâng lên thì chỗ cũ có một div giữ chỗ, menu thoát ra ngoài; cuộn khung là menu đóng.</p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={lift} onChange={(e) => setLift(e.target.checked)} /> Nâng lên lớp nổi
        </label>
        <label className='switch'>
          <input type='checkbox' checked={multiple} onChange={(e) => setMultiple(e.target.checked)} /> Chọn nhiều
        </label>
        <label className='switch'>
          <input type='checkbox' checked={autosubmit} onChange={(e) => setAutosubmit(e.target.checked)} /> Tự gửi form khi đóng
        </label>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setSubmits((n) => n + 1);
          add(`form gửi audience=${JSON.stringify(fd.getAll('audience'))}`, 'ok');
        }}
      >
        <div className='card' style={{ height: 140, overflow: 'auto' }}>
          <p className='muted'>Khung cuộn của một bài viết. Cuộn xuống để thấy thêm.</p>
          <Selector key={`${multiple}-${autosubmit}-${lift}`} lift={lift} multiple={multiple} autosubmit={autosubmit} log={add} />
          <div style={{ height: 260 }} />
        </div>
        <button className='btn' type='submit'>
          Gửi form bằng tay
        </button>{' '}
        <span className='muted'>đã gửi {submits} lần</span>
      </form>
      <Log lines={lines} />
    </div>
  );
}

function Selector({ lift, multiple, autosubmit, log }: { lift: boolean; multiple: boolean; autosubmit: boolean; log: (t: string, tone?: 'ok' | 'warn' | 'err' | 'muted') => void }) {
  const model = useRef(new SelectorModel({ options: OPTIONS, multiple, autosubmit, initial: ['friends'], maxLabel: 14 })).current;
  const [, render] = useState(0);
  const [focus, setFocus] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const lifted = useRef<Lifted | null>(null);

  // phản chiếu sang <select> ẩn: option 0 là "chưa chọn"
  useEffect(() => {
    const el = select.current;
    if (!el) return;
    model.nativeSelection().forEach((on, i) => (el.options[i].selected = on));
  });

  const close = (submit: boolean) => {
    lifted.current?.restore();
    lifted.current = null;
    render((x) => x + 1);
    if (submit) {
      log('đóng menu khi đã đổi lựa chọn: gửi form', 'warn');
      button.current?.form?.requestSubmit();
    }
  };

  const open = () => {
    setFocus(model.open());
    render((x) => x + 1);
    if (lift && root.current) {
      lifted.current = liftOutOfScroller(root.current, {
        onScrollAway: () => {
          log('khung cha cuộn: đóng menu', 'muted');
          close(model.close());
        },
      });
      if (lifted.current.lifted) log('đã thay bằng div giữ chỗ và chuyển vào lớp nổi', 'muted');
    }
  };

  const toggle = () => (model.isOpen ? close(model.close()) : open());

  // trả node về chỗ cũ TRƯỚC khi React gỡ nó khỏi cây (cleanup của layout effect chạy trước)
  useLayoutEffect(() => () => lifted.current?.restore(), []);

  const label = model.label();
  return (
    <div ref={root} className='ui-selector' style={{ display: 'inline-block', position: 'relative' }}>
      <button
        ref={button}
        type='button'
        className='btn'
        aria-haspopup='listbox'
        aria-expanded={model.isOpen}
        title={label.title}
        onClick={toggle}
        onKeyDown={(e) => {
          const act = selectorKeyAction(e.key, model.isOpen);
          if (act === 'toggle') {
            e.preventDefault();
            toggle();
          } else if (act === 'close') {
            e.preventDefault();
            close(model.close());
            button.current?.focus();
          }
        }}
      >
        {label.text} ▾
      </button>
      <select ref={select} name='audience' multiple={multiple} hidden aria-hidden='true'>
        <option value=''>—</option>
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {model.isOpen && (
        <div role='listbox' aria-multiselectable={multiple} className='card' style={{ position: 'absolute', top: '100%', left: 0, minWidth: 180, zIndex: 2, padding: 4, margin: 0 }}>
          {OPTIONS.map((o, i) => (
            <div
              key={o.value}
              role='option'
              aria-selected={model.isSelected(o.value)}
              aria-disabled={o.disabled}
              title={o.tooltip}
              onClick={() => {
                const r = model.choose(o.value);
                log(`chọn ${o.label}: ${r.changed ? 'đổi' : 'không đổi'}${r.close ? ', đóng menu' : ''}`, r.changed ? 'ok' : 'muted');
                if (r.close) close(r.submit);
                else render((x) => x + 1);
              }}
              style={{
                padding: '6px 8px',
                cursor: o.disabled ? 'not-allowed' : 'pointer',
                opacity: o.disabled ? 0.5 : 1,
                outline: i === focus ? '2px solid rgba(66,133,244,.7)' : 'none',
                borderRadius: 4,
              }}
            >
              {model.isSelected(o.value) ? '✓ ' : '   '}
              {o.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
