import { useEffect, useRef, useState } from 'react';
import { domAttachWatcher } from '../lib/onAttached';
import { Log, Stat, useLog } from './shared';

type Watcher = NonNullable<ReturnType<typeof domAttachWatcher>>;

export default function OnAttachedDemo() {
  const { lines, add } = useLog(30);
  const [legacy, setLegacy] = useState(false);
  const watcher = useRef<Watcher | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const detached = useRef<HTMLDivElement | null>(null);
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);

  useEffect(() => {
    watcher.current = domAttachWatcher({ legacySpliceBug: legacy });
    detached.current = null;
    refresh();
  }, [legacy]);

  const make = () => {
    const w = watcher.current;
    if (!w) return add('trình duyệt không có MutationObserver', 'err');
    const wrap = document.createElement('div');
    const chip = document.createElement('span');
    chip.className = 'btn';
    chip.textContent = 'thẻ #' + (Math.random() * 1000).toFixed(0);
    wrap.appendChild(chip);
    detached.current = wrap;
    w.onAttached(chip, () => (add(`${chip.textContent}: lời chờ 1 chạy, đo rộng ${chip.offsetWidth}px`, 'ok'), refresh()));
    w.onAttached(chip, () => (add(`${chip.textContent}: lời chờ 2 chạy`, 'ok'), refresh()));
    add(`tạo ${chip.textContent} ngoài document, đăng ký 2 lời chờ`, 'muted');
    refresh();
  };
  const attach = () => {
    if (!detached.current || !host.current) return;
    host.current.appendChild(detached.current);
    add('gắn khối chứa thẻ vào trang', 'warn');
    detached.current = null;
    setTimeout(refresh, 0);
  };
  const remount = () => {
    const el = host.current?.lastElementChild;
    if (!el || !host.current) return;
    host.current.removeChild(el);
    host.current.appendChild(el);
    add('gỡ ra rồi gắn lại thẻ cuối', 'warn');
    setTimeout(refresh, 0);
  };

  const w = watcher.current;
  return (
    <div className='page'>
      <p className='hint'>
        Thẻ được tạo ngoài document (chưa đo được kích thước). Hai lời chờ chạy khi khối chứa nó được gắn vào trang, qua một MutationObserver chung.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={make}>
          Tạo thẻ
        </button>
        <button className='btn' onClick={attach}>
          Gắn vào trang
        </button>
        <button className='btn' onClick={remount}>
          Gỡ rồi gắn lại
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lời chờ còn treo' value={w ? w.pending : 0} />
        <Stat label='Observer' value={w?.observing ? 'đang bật' : 'tắt'} />
      </div>
      <div ref={host} className='card' style={{ minHeight: 48, display: 'flex', gap: 8, flexWrap: 'wrap' }} />
      <Log lines={lines} />
    </div>
  );
}
