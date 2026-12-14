import { useRef, useState } from 'react';
import { backspaceGrapheme, backspaceLegacy, commandForKey, deleteWordBackward, deleteWordForward, transposeGrapheme, transposeLegacy, type Command, type Edit } from '../lib/editorWordCommands';
import { Log, useLog } from './shared';
import './WordCommandsDemo.css';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const START = 'Chào 👋🏽 nhà mình 👨‍👩‍👧 cờ 🇻🇳 và e\u0301 tổ hợp, user_name, it’s ok.';

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;

/** Các đơn vị UTF-16 của chuỗi, đánh dấu nửa cặp surrogate bị bỏ rơi. */
function units(text: string) {
  return Array.from({ length: text.length }, (_, i) => {
    const c = text.charCodeAt(i);
    const lone = (isHigh(c) && !isLow(text.charCodeAt(i + 1))) || (isLow(c) && !isHigh(text.charCodeAt(i - 1)));
    return { hex: c.toString(16).toUpperCase().padStart(4, '0'), lone };
  });
}

export default function WordCommandsDemo() {
  const { lines, add, clear } = useLog(30);
  const [text, setText] = useState(START);
  const [legacy, setLegacy] = useState(false);
  const [allOs, setAllOs] = useState(!IS_MAC);
  const ref = useRef<HTMLTextAreaElement>(null);

  function run(cmd: Command) {
    const ta = ref.current;
    if (!ta) return;
    const caret = ta.selectionStart;
    if (ta.selectionEnd !== caret) {
      add('đang chọn một đoạn: để trình duyệt tự xoá', 'muted');
      return;
    }
    let r: Edit;
    if (cmd === 'backspace') r = legacy ? backspaceLegacy(text, caret) : backspaceGrapheme(text, caret);
    else if (cmd === 'transpose') r = legacy ? transposeLegacy(text, caret) : transposeGrapheme(text, caret);
    else if (cmd === 'delete-word-backward') r = deleteWordBackward(text, caret);
    else r = deleteWordForward(text, caret);
    const removed = text.length - r.text.length;
    setText(r.text);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(r.caret, r.caret);
    });
    add(`${cmd}: ${cmd === 'transpose' ? 'đảo chỗ' : `xoá ${removed} đơn vị UTF-16`}${legacy && (cmd === 'backspace' || cmd === 'transpose') ? ' (kiểu Draft.js)' : ''}`, units(r.text).some((u) => u.lone) ? 'err' : 'ok');
  }

  const us = units(text);
  return (
    <div className='page wc-demo'>
      <h1>Xoá ký tự, xoá từ, đảo ký tự</h1>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={legacy} onChange={(e) => setLegacy(e.target.checked)} /> Backspace và Ctrl+T đếm theo UTF-16 như Draft.js
        </label>
        {!IS_MAC && (
          <label className='switch'>
            <input type='checkbox' checked={allOs} onChange={(e) => setAllOs(e.target.checked)} /> nhận Ctrl+T ngoài macOS
          </label>
        )}
      </div>
      <textarea
        ref={ref}
        className='wc-ta'
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          const isT = e.ctrlKey && e.key.toLowerCase() === 't';
          const cmd = commandForKey(e, IS_MAC || (allOs && isT));
          if (cmd) {
            e.preventDefault();
            run(cmd);
          }
        }}
        aria-label='Văn bản thử lệnh xoá'
      />
      <div className='toolbar'>
        {(
          [
            ['backspace', 'Backspace'],
            ['delete-word-backward', IS_MAC ? 'Option+Backspace' : 'Ctrl+Backspace'],
            ['delete-word-forward', IS_MAC ? 'Option+Delete' : 'Ctrl+Delete'],
            ['transpose', 'Ctrl+T'],
          ] as [Command, string][]
        ).map(([cmd, label]) => (
          <button key={cmd} className='btn' onMouseDown={(e) => e.preventDefault()} onClick={() => run(cmd)}>
            {label}
          </button>
        ))}
        <button className='btn' onClick={() => setText(START)}>
          Đặt lại
        </button>
      </div>
      <p className='hint'>
        Đặt con trỏ ngay sau emoji gia đình rồi bấm Backspace ở hai chế độ. Kiểu Draft.js xoá từng mảnh: người, ký tự nối, người. Đặt con trỏ sau lá cờ và bấm Ctrl+T: kiểu Draft.js chẻ đôi cặp surrogate.
      </p>
      <div className='wc-units' aria-label='Các đơn vị UTF-16'>
        {us.map((u, i) => (
          <span key={i} className={u.lone ? 'lone' : ''}>
            {u.hex}
          </span>
        ))}
      </div>
      <p className='hint'>
        {text.length} đơn vị UTF-16, {[...text].length} code point. Ô đỏ là nửa cặp surrogate bị bỏ rơi.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
