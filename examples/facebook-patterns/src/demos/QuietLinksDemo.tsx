import { useEffect, useRef, useState } from 'react';
import { domRoot, removeEmptyHrefs, silenceLinks } from '../lib/quietLinks';
import { Log, useLog } from './shared';

const LINKS = [
  { label: 'Lan', href: '/messages/t/lan', note: 'link thật' },
  { label: 'Minh', href: '/messages/t/minh', note: 'link thật' },
  { label: 'Thu nhỏ', href: '#', note: 'href="#" chỉ để bắt click' },
  { label: 'Đóng', href: '', note: 'href rỗng' },
];

export default function QuietLinksDemo() {
  const [empty, setEmpty] = useState(true);
  const [silence, setSilence] = useState(true);
  const [version, setVersion] = useState(0);
  const [attrs, setAttrs] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const { lines, add } = useLog(30);

  const refresh = () => setAttrs(Array.from(ref.current?.querySelectorAll('a') ?? []).map((a) => (a.hasAttribute('href') ? `href="${a.getAttribute('href')}"` : 'không có href') + (a.hasAttribute('tabindex') ? `, tabindex=${a.getAttribute('tabindex')}` : '') + (a.hasAttribute('role') ? `, role=${a.getAttribute('role')}` : '')));

  useEffect(() => {
    const el = ref.current!;
    const root = domRoot(el);
    // React 19 bỏ thuộc tính href rỗng, nên đặt tay để mô phỏng HTML cũ
    el.querySelectorAll('a[data-empty-href]').forEach((a) => a.setAttribute('href', ''));
    if (empty) removeEmptyHrefs(root);
    const off = silence ? silenceLinks(root) : () => {};
    refresh();
    const watch = () => setTimeout(refresh, 0);
    el.addEventListener('mouseover', watch);
    el.addEventListener('mouseout', watch);
    el.addEventListener('mousedown', watch);
    return () => {
      off();
      el.removeEventListener('mouseover', watch);
      el.removeEventListener('mouseout', watch);
      el.removeEventListener('mousedown', watch);
    };
  }, [empty, silence, version]);

  return (
    <div className='page'>
      <p className='hint'>
        Rê chuột lên các tên trong thanh chat giả dưới đây và nhìn góc dưới cửa sổ trình duyệt. Khi bật "Giấu địa chỉ", link thật bị cất <code>href</code> lúc chuột ở trên nên trình duyệt không hiện
        địa chỉ. Ctrl/Cmd + click, chuột giữa hay chuột phải trả <code>href</code> lại ngay để mở tab mới hay chép link vẫn được.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input
            type='checkbox'
            checked={empty}
            onChange={(e) => {
              setEmpty(e.target.checked);
              setVersion((v) => v + 1);
            }}
          />{' '}
          Gỡ href rỗng và "#"
        </label>
        <label className='switch'>
          <input
            type='checkbox'
            checked={silence}
            onChange={(e) => {
              setSilence(e.target.checked);
              setVersion((v) => v + 1);
            }}
          />{' '}
          Giấu địa chỉ khi rê chuột
        </label>
      </div>
      <div key={version} ref={ref} className='card' style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {LINKS.map((l) => (
          <a
            key={l.label}
            href={l.href || undefined}
            data-empty-href={l.href === '' ? '' : undefined}
            className='badge'
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              add(`JS mở "${l.label}" trong thanh chat (không rời trang)`, 'ok');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.currentTarget.hasAttribute('href')) add(`Bàn phím: Enter trên "${l.label}"`, 'ok');
            }}
          >
            {l.label}
          </a>
        ))}
      </div>
      <div className='log'>
        {LINKS.map((l, i) => (
          <div key={l.label}>
            {l.label} ({l.note}): {attrs[i] ?? '-'}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
