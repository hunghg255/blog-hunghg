import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { collectContext, type CNode } from '../lib/dataContext';

export default function DataContextDemo() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [useOwner, setUseOwner] = useState(true);
  const [result, setResult] = useState<{ ft: Record<string, unknown>; plain: Record<string, string>; steps: number; label: string } | null>(null);
  const layerRoot = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const onClick = (ev: React.MouseEvent) => {
    const t = ev.target as HTMLElement;
    if (!t.closest('[data-log]')) return;
    const c = collectContext(t as unknown as CNode, {
      keys: ['ft'],
      plain: ['data-surface'],
      accumulate: { tn: '' },
      lookup: (id) => (useOwner ? (document.getElementById(id) as unknown as CNode | null) : null),
    });
    setResult({ ft: c.json.ft, plain: c.plain, steps: c.steps, label: t.closest('[data-log]')!.getAttribute('data-log')! });
  };

  return (
    <div className='page' ref={root} onClick={onClick}>
      <p className='hint'>
        Bấm vào bất kỳ nút nào: ngữ cảnh được gom từ <code>data-ft</code> của các tổ tiên, nút gần nhất thắng, riêng <code>tn</code> được nối lại theo thứ
        tự từ gần tới xa. Menu ⋯ được render ở một lớp riêng ngoài bài viết.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={useOwner} onChange={(e) => setUseOwner(e.target.checked)} />
          Theo <code>data-ownerid</code> từ menu về bài viết
        </label>
      </div>
      <div className='card' data-surface='newsfeed' data-ft='{"tn":"F","page":"home","src":"feed"}'>
        <div className='muted'>Bảng tin (data-ft: tn F, page home, src feed)</div>
        <div id='dc-story-1' className='card' data-ft='{"tn":"S","story":"9001","src":"story","author":"42"}' style={{ marginTop: 8 }}>
          <div className='muted'>Bài viết 9001 (data-ft: tn S, story, author, src story)</div>
          <div className='toolbar'>
            <button className='btn' data-log='Thích' data-ft='{"tn":"L","action":"like"}'>
              Thích
            </button>
            <button className='btn' data-log='Bình luận' data-ft='{"tn":"C","action":"comment"}'>
              Bình luận
            </button>
            <button className='btn' data-log='Tên tác giả'>
              Tên tác giả (không có data-ft riêng)
            </button>
            <button className='btn' onClick={() => setMenuOpen((o) => !o)}>
              ⋯
            </button>
          </div>
        </div>
      </div>
      <div ref={layerRoot} />
      {menuOpen &&
        layerRoot.current &&
        createPortal(
          <div className='card' data-ownerid='dc-story-1' style={{ borderStyle: 'dashed' }}>
            <div className='muted'>Lớp menu (nằm ngoài bài viết trong DOM, data-ownerid trỏ về bài viết)</div>
            <div className='toolbar'>
              <button className='btn' data-log='Ẩn bài' data-ft='{"tn":"M","action":"hide"}'>
                Ẩn bài
              </button>
              <button className='btn' data-log='Báo cáo' data-ft='{"tn":"M","action":"report"}'>
                Báo cáo
              </button>
            </div>
          </div>,
          layerRoot.current,
        )}
      <div className='card'>
        {result ? (
          <>
            <div>
              Bấm <b>{result.label}</b>, đi {result.steps} bước
            </div>
            <pre style={{ margin: '6px 0 0', fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify({ ft: result.ft, ...result.plain }, null, 2)}</pre>
          </>
        ) : (
          <span className='muted'>Chưa bấm gì</span>
        )}
      </div>
    </div>
  );
}
