import { useLayoutEffect, useRef, useState } from 'react';
import { EMOTICONS, renderEmoticons, replaceWhileTyping } from '../lib/emoticons';
import { Log, useLog } from './shared';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** Biểu thức kiểu bản gốc: hai biên là nhóm bắt, nên biên phải bị "ăn" mất. */
const consuming = (() => {
  const codes = EMOTICONS.flatMap((d) => d.codes.map((c) => [c, d.emoji] as const));
  const map = new Map(codes);
  const alts = codes.map(([c]) => esc(c) + (c.endsWith(')') ? '(?!\\))' : '')).join('|');
  const re = new RegExp(`(^|[\\s'".(])(${alts})([\\s'".,!?)]|$)`, 'g');
  return (s: string) => s.replace(re, (_m, l: string, c: string, r: string) => l + (map.get(c) ?? c) + r);
})();

const CASES = [':) :)', 'ok:)', 'haha :))', '(:D)', 'http://x.y', '>:( hừ', 'yêu <3.', 'B-) ngầu'];

export default function EmoticonReplaceDemo() {
  const [text, setText] = useState('');
  const [caret, setCaret] = useState<number | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const log = useLog(8);

  useLayoutEffect(() => {
    if (caret !== null && ref.current) {
      ref.current.setSelectionRange(caret, caret);
      setCaret(null);
    }
  }, [caret]);

  const onChange = (el: HTMLTextAreaElement) => {
    const r = replaceWhileTyping({ text: el.value, selectionStart: el.selectionStart, selectionEnd: el.selectionEnd });
    setText(r.text);
    if (r.changed) {
      setCaret(r.caret);
      log.add(`Đổi ${r.replaced.map((m) => `${m.code} → ${m.def.emoji}`).join(', ')}`, 'ok');
    }
    for (const s of r.skipped) if (s.reason === 'caret') log.add(`Chưa đổi ${s.code}: con trỏ còn sát nó`, 'muted');
  };

  return (
    <div className='page'>
      <p className='hint'>
        Gõ ":)" rồi gõ tiếp một dấu cách. Mặt cười chỉ đổi khi đứng riêng và khi con trỏ đã rời khỏi nó, nên gõ ":-" rồi "P" vẫn ra ":-P" thay vì dừng ở giữa.
      </p>
      <textarea
        ref={ref}
        rows={3}
        value={text}
        placeholder='Thử: chào :) mai gặp <3 nhé :D'
        onChange={(e) => onChange(e.currentTarget)}
        style={{ width: '100%', fontSize: 16 }}
      />
      <div className='card'>
        <div className='muted'>Khi gửi (đổi hết):</div>
        <div style={{ fontSize: 18 }}>{renderEmoticons(text) || '…'}</div>
      </div>
      <div className='card' style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', fontFamily: 'monospace', fontSize: 13 }}>
          <thead>
            <tr>
              <th align='left'>Gõ</th>
              <th align='left'>Biên bị ăn (như bản gốc)</th>
              <th align='left'>Biên nhìn trước/sau</th>
            </tr>
          </thead>
          <tbody>
            {CASES.map((c) => {
              const a = consuming(c);
              const b = renderEmoticons(c);
              return (
                <tr key={c}>
                  <td>{c}</td>
                  <td className={a !== b ? 'warn' : ''}>{a}</td>
                  <td className='ok'>{b}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Log lines={log.lines} />
    </div>
  );
}
