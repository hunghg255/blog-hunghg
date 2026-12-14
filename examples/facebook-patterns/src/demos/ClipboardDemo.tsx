import { useMemo, useRef, useState } from 'react';
import { copyText, createKillRing, execCommandCopy, killRingCommand, type TextState } from '../lib/clipboard';
import { Log, useLog } from './shared';
import './ClipboardDemo.css';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export default function ClipboardDemo() {
  const { lines, add, clear } = useLog(40);
  const [value, setValue] = useState('Mã mời: FB-2026-VN');
  const [denyApi, setDenyApi] = useState(false);
  const [allOs, setAllOs] = useState(!IS_MAC);
  const ring = useMemo(() => createKillRing(), []);
  const [buffer, setBuffer] = useState<string | null>(null);
  const [doc, setDoc] = useState('Dòng một có chữ thừa ở cuối\nDòng hai\nDòng ba');
  const taRef = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    const env = {
      clipboard: denyApi ? { writeText: () => Promise.reject(new DOMException('Document is not focused', 'NotAllowedError')) } : (navigator.clipboard ?? null),
      legacyCopy: execCommandCopy,
    };
    const r = await copyText(value, env);
    add(r === 'clipboard-api' ? 'đã chép bằng navigator.clipboard.writeText' : r === 'exec-command' ? 'writeText thất bại, đã chép bằng execCommand("copy")' : 'không chép được bằng cả hai cách', r === 'failed' ? 'err' : 'ok');
  }

  function applyCommand(cmd: 'cut' | 'paste') {
    const ta = taRef.current;
    if (!ta) return;
    const s: TextState = { text: doc, start: ta.selectionStart, end: ta.selectionEnd };
    const next = cmd === 'cut' ? ring.cut(s) : ring.paste(s);
    setDoc(next.text);
    setBuffer(ring.peek());
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(next.start, next.end);
    });
    add(cmd === 'cut' ? `Ctrl+K: buffer giờ là ${JSON.stringify(ring.peek())}` : 'Ctrl+Y: dán buffer vào vị trí con trỏ', 'muted');
  }

  return (
    <div className='page cb-demo'>
      <h1>Clipboard và clipboard phụ</h1>
      <section className='card cb-box'>
        <h2>1. Chép có đường lùi</h2>
        <div className='toolbar'>
          <input className='cb-input' value={value} onChange={(e) => setValue(e.target.value)} aria-label='Nội dung cần chép' />
          <button className='btn primary' onClick={copy}>
            Chép
          </button>
          <label className='switch'>
            <input type='checkbox' checked={denyApi} onChange={(e) => setDenyApi(e.target.checked)} /> giả lập writeText bị từ chối
          </label>
        </div>
        <p className='hint'>Bản gốc gặp writeText bị từ chối là báo lỗi luôn; bản này thử tiếp execCommand.</p>
      </section>
      <section className='card cb-box'>
        <h2>2. Ctrl+K cắt tới cuối dòng, Ctrl+Y dán lại</h2>
        <p className='hint'>
          Đặt con trỏ giữa dòng một rồi bấm Ctrl+K. Bấm lần nữa ở cuối dòng: dấu xuống dòng bị cắt, dòng hai nối lên. Buffer này không phải clipboard của hệ điều hành.
        </p>
        <textarea
          ref={taRef}
          className='cb-ta'
          rows={4}
          value={doc}
          aria-label='Văn bản thử Ctrl+K'
          onChange={(e) => setDoc(e.target.value)}
          onKeyDown={(e) => {
            const cmd = killRingCommand(e, IS_MAC || allOs);
            if (cmd) {
              e.preventDefault();
              applyCommand(cmd);
            }
          }}
        />
        <div className='toolbar'>
          <button className='btn' onMouseDown={(e) => e.preventDefault()} onClick={() => applyCommand('cut')}>
            Ctrl+K
          </button>
          <button className='btn' onMouseDown={(e) => e.preventDefault()} onClick={() => applyCommand('paste')}>
            Ctrl+Y
          </button>
          {!IS_MAC && (
            <label className='switch'>
              <input type='checkbox' checked={allOs} onChange={(e) => setAllOs(e.target.checked)} /> bật cả ngoài macOS (Ctrl+Y vốn là "làm lại")
            </label>
          )}
          <span className='cb-buffer'>
            buffer: <code>{buffer == null ? 'trống' : JSON.stringify(buffer)}</code>
          </span>
        </div>
      </section>
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
