import { useEffect, useRef, useState } from 'react';
import { popupFeatures, resizeDelta, startAutoSize } from '../lib/popupAutoSize';
import { Log, Stat, useLog } from './shared';

const TITLE_BAR = 18;

/** Cửa sổ giả: viewport là khung, nội dung là các khối bên trong. */
export default function PopupAutoSizeDemo() {
  const [win, setWin] = useState({ width: 320, height: 220, left: 140 });
  const [blocks, setBlocks] = useState(2);
  const [wide, setWide] = useState(280);
  const [allowShrink, setAllowShrink] = useState(true);
  const [widthShrink, setWidthShrink] = useState<'facebook' | 'allow'>('facebook');
  const [strategy, setStrategy] = useState<'scroll' | 'offsetHeight'>('offsetHeight');
  const content = useRef<HTMLDivElement>(null);
  const { lines, add } = useLog(20);

  const winRef = useRef(win);
  winRef.current = win;

  // Mỗi 100ms đo lại, giống interval của bản gốc.
  useEffect(() => {
    const id = setInterval(() => {
      const el = content.current;
      if (!el) return;
      const w = winRef.current;
      const contentH = el.offsetHeight + TITLE_BAR;
      const contentW = el.offsetWidth + 4;
      // kiểu "scroll": tài liệu không bao giờ thấp (hay hẹp) hơn viewport
      const d = resizeDelta({
        viewport: { width: w.width, height: w.height },
        document: {
          width: widthShrink === 'allow' ? contentW : Math.max(contentW, w.width),
          height: strategy === 'scroll' ? Math.max(contentH, w.height) : contentH,
        },
        allowShrink,
        widthShrink,
      });
      if (!d.dw && !d.dh) return;
      add(`resizeBy(${d.dw}, ${d.dh})${d.moveX ? `, moveBy(${d.moveX}, 0)` : ''}`, d.dh < 0 || d.dw < 0 ? 'warn' : 'ok');
      setWin({ width: w.width + d.dw, height: w.height + d.dh, left: w.left + d.moveX });
    }, 100);
    return () => clearInterval(id);
  }, [allowShrink, widthShrink, strategy, add]);

  function openReal() {
    const features = popupFeatures({ width: 360, height: 200 }, { screenX: window.screenX, screenY: window.screenY, outerWidth: window.outerWidth, outerHeight: window.outerHeight });
    const pop = window.open('', 'fb_popup_demo', features);
    if (!pop) {
      add('trình duyệt chặn popup', 'err');
      return;
    }
    pop.document.title = 'Popup tự co giãn';
    pop.document.body.innerHTML =
      '<div id="c" style="font:14px system-ui;padding:12px"><p>Bấm nút để thêm dòng. Popup tự cao lên.</p><button id="b">Thêm dòng</button></div>';
    pop.document.getElementById('b')!.onclick = () => {
      const p = pop.document.createElement('p');
      p.textContent = 'Một dòng mới lúc ' + new Date().toLocaleTimeString();
      pop.document.getElementById('c')!.appendChild(p);
    };
    const stop = startAutoSize(pop, { strategy: 'offsetHeight', onResize: (d) => add(`popup thật: resizeBy(${d.dw}, ${d.dh})`, 'ok') });
    pop.addEventListener('pagehide', stop);
    add(`window.open với "${features}"`, 'muted');
  }

  return (
    <div className='page'>
      <p className='hint'>Khung xám là một cửa sổ popup giả. Thêm hoặc bớt nội dung, cứ 100ms nó đo lại và gọi resizeBy. Thử làm nội dung hẹp lại: với hành vi gốc, chiều rộng không bao giờ co.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => setBlocks((b) => b + 1)}>
          Thêm khối
        </button>
        <button className='btn' onClick={() => setBlocks((b) => Math.max(0, b - 1))}>
          Bớt khối
        </button>
        <label>
          Nội dung rộng {wide}px <input type='range' min={160} max={520} value={wide} onChange={(e) => setWide(+e.target.value)} />
        </label>
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={allowShrink} onChange={(e) => setAllowShrink(e.target.checked)} /> allowShrink
        </label>
        <label className='switch'>
          <input type='checkbox' checked={widthShrink === 'facebook'} onChange={(e) => setWidthShrink(e.target.checked ? 'facebook' : 'allow')} /> Chiều rộng như bản gốc
        </label>
        <label className='switch'>
          <input type='checkbox' checked={strategy === 'scroll'} onChange={(e) => setStrategy(e.target.checked ? 'scroll' : 'offsetHeight')} /> Đo bằng scrollHeight
        </label>
        <button className='btn' onClick={openReal}>
          Mở popup thật
        </button>
      </div>
      <div className='stats'>
        <Stat label='Cửa sổ' value={`${Math.round(win.width)} × ${Math.round(win.height)}`} />
        <Stat label='Lệch trái' value={Math.round(win.left)} />
      </div>
      <div style={{ position: 'relative', height: 420, overflow: 'hidden', background: 'rgba(127,127,127,.08)', borderRadius: 8 }}>
        <div style={{ position: 'absolute', left: win.left, top: 20, width: win.width, height: win.height, border: '2px solid rgba(127,127,127,.7)', borderRadius: 6, overflow: 'hidden', background: 'var(--card-bg, rgba(255,255,255,.05))', transition: 'all .15s' }}>
          <div style={{ fontSize: 11, height: TITLE_BAR, lineHeight: `${TITLE_BAR}px`, padding: '0 6px', boxSizing: 'border-box', background: 'rgba(127,127,127,.3)' }}>popup</div>
          <div ref={content} style={{ width: wide, padding: 8, display: 'flow-root' }}>
            {Array.from({ length: blocks }, (_, i) => (
              <div key={i} style={{ height: 40, margin: '6px 0', background: 'rgba(66,133,244,.35)', borderRadius: 4 }} />
            ))}
          </div>
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
