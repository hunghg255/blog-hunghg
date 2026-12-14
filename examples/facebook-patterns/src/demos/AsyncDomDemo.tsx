import { useEffect, useRef, useState } from 'react';
import { browserDomAdapter, invokeDomOps, type DomOp } from '../lib/asyncDom';
import { Log, Stat, useLog } from './shared';

function build(box: HTMLElement) {
  box.innerHTML = '';
  const doc = box.ownerDocument;
  const mk = (tag: string, cls: string, text = '') => {
    const el = doc.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const list = mk('ul', 'comments');
  list.style.margin = '6px 0';
  box.append(mk('div', 'count', '0 bình luận'), mk('div', 'empty muted', 'Chưa có bình luận nào'), list, mk('div', 'banner', 'Mẹo: viết bình luận đầu tiên!'));
}

export default function AsyncDomDemo() {
  const { lines, add, clear } = useLog(30);
  const box = useRef<HTMLDivElement>(null);
  const n = useRef(0);
  const [broken, setBroken] = useState(false);
  const [withEval, setWithEval] = useState(false);
  const [legacy, setLegacy] = useState(false);
  const [stats, setStats] = useState({ applied: 0, warnings: 0 });

  useEffect(() => {
    if (box.current) build(box.current);
  }, []);

  const send = () => {
    if (!box.current) return;
    n.current++;
    const li = document.createElement('li');
    li.textContent = `Bình luận số ${n.current}`;
    const ops: DomOp<Node | string>[] = [];
    if (broken) ops.push(['setContent', '.badge', true, 'mới']);
    if (withEval) ops.push(['eval', null, true, 'this.style.outline = "2px solid red"']);
    ops.push(['appendContent', '.comments', true, li], ['setContent', '.count', true, `${n.current} bình luận`], ['hide', '.empty', true]);
    if (n.current === 1) ops.push(['remove', '.banner', true]);
    const r = invokeDomOps(ops, box.current, browserDomAdapter(document), { legacyStopOnMissing: legacy });
    add(`server gửi ${ops.length} lệnh: ${ops.map((o) => o[0]).join(', ')}`, 'muted');
    r.warnings.forEach((w) => add(w, 'err'));
    add(`áp ${r.applied} lệnh`, r.warnings.length ? 'warn' : 'ok');
    setStats((s) => ({ applied: s.applied + r.applied, warnings: s.warnings + r.warnings.length }));
  };

  const reset = () => {
    n.current = 0;
    if (box.current) build(box.current);
    setStats({ applied: 0, warnings: 0 });
    clear();
  };

  return (
    <div className='page'>
      <p className='hint'>Bấm gửi: "server" trả về danh sách lệnh DOM (thêm bình luận, đổi số đếm, ẩn dòng trống, gỡ mẹo) và client áp từng lệnh, tìm phần tử bắt đầu từ khung đã gửi request.</p>
      <div className='toolbar'>
        <button className='btn' onClick={send}>
          Gửi bình luận
        </button>
        <button className={'btn' + (broken ? ' active' : '')} onClick={() => setBroken(!broken)}>
          Thêm lệnh sai selector
        </button>
        <button className={'btn' + (withEval ? ' active' : '')} onClick={() => setWithEval(!withEval)}>
          Thêm lệnh eval
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
        <button className='btn' onClick={reset}>
          Làm lại
        </button>
      </div>
      <div ref={box} className='card' style={{ minHeight: 120 }} />
      <div className='stats'>
        <Stat label='Lệnh đã áp' value={stats.applied} />
        <Stat label='Cảnh báo' value={stats.warnings} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
