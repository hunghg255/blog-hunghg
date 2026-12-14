import { useEffect, useRef, useState } from 'react';
import { SelectionGuard, type NodeLike } from '../lib/noSelectZones';
import { Log, Stat, useLog } from './shared';

export default function NoSelectDemo() {
  const { lines, add, clear } = useLog();
  const board = useRef<HTMLDivElement>(null);
  const [legacy, setLegacy] = useState(false);
  const [guard, setGuard] = useState(() => new SelectionGuard());
  const [count, setCount] = useState(1);

  useEffect(() => {
    const g = new SelectionGuard({ legacy });
    g.addBlockClass('drag-zone');
    g.addUnblockClass('selectable');
    setGuard(g);
    setCount(g.blockCount('drag-zone'));
    const el = board.current;
    if (!el) return;
    const off = g.install(el);
    const onDown = (e: PointerEvent) => {
      const d = g.explain(e.target as unknown as NodeLike);
      add(`${d.blocked ? 'Chặn' : 'Cho bôi đen'}: ${d.reason} (cách ${d.depth} tầng)`, d.blocked ? 'warn' : 'ok');
    };
    el.addEventListener('pointerdown', onDown);
    return () => {
      off();
      el.removeEventListener('pointerdown', onDown);
    };
  }, [legacy, add]);

  const doubleRelease = () => {
    // Bảng kéo đã giữ "drag-zone" từ lúc mở demo; thêm thành phần A cũng cần nó.
    const releaseA = guard.addBlockClass('drag-zone');
    add(`Bảng kéo và thành phần A cùng giữ "drag-zone": đếm ${guard.blockCount('drag-zone')}`, 'muted');
    releaseA();
    releaseA();
    const n = guard.blockCount('drag-zone');
    setCount(n);
    add(
      `Thành phần A gỡ hai lần (unmount chạy hai lần): đếm còn ${n}${n === 0 ? ', vùng chặn biến mất dù bảng kéo vẫn cần' : ''}`,
      n === 0 ? 'err' : 'ok',
    );
  };

  return (
    <div className='page'>
      <p className='hint'>
        Thử kéo chuột bôi đen chữ ở từng ô. Vùng viền cam chặn bôi đen; mã đơn, ô nhập và ô ghi chú bên trong được mở lại. Log
        cho biết tầng nào quyết định.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng bản gốc' : 'Bật lỗi gốc'}
        </button>
        <button className='btn' onClick={doubleRelease}>
          Gỡ hai lần
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div ref={board} className='log' style={{ display: 'grid', gap: 8 }}>
        <div className='drag-zone' style={{ border: '2px solid #f59e0b', padding: 8, borderRadius: 6 }}>
          <div>Thanh kéo sắp xếp: nhấn giữ và kéo không bôi xanh chữ này.</div>
          <div>
            <span className='selectable' style={{ textDecoration: 'underline dotted' }}>
              Mã đơn FB-2026-0042 (chép được)
            </span>
          </div>
          <input defaultValue='Ô nhập luôn chọn được' style={{ width: '100%' }} />
          <div contentEditable suppressContentEditableWarning style={{ border: '1px dashed #888', padding: 4, marginTop: 6 }}>
            Ô ghi chú contenteditable: bản gốc chặn cả ở đây.
          </div>
        </div>
        <div>Đoạn văn ngoài vùng chặn: bôi đen bình thường.</div>
      </div>
      <div className='stats'>
        <Stat label='Chế độ' value={legacy ? 'bản gốc' : 'bản mới'} />
        <Stat label='Chủ giữ "drag-zone"' value={count} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
