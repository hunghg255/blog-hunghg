import { useMemo, useState, type ReactNode } from 'react';
import { buildTree, getRanges, splitCodeBubbles, type FormatNode } from '../lib/messengerFormatting';
import './MessengerFormattingDemo.css';

const SAMPLES: { label: string; text: string }[] = [
  { label: 'Cơ bản', text: '*đậm*, _nghiêng_, ~gạch~ và `code`' },
  { label: 'Không định dạng nhầm', text: 'biến snake_case_name, phép 2*3*4 và giá ~50k' },
  { label: 'Lồng nhau', text: '*đậm có _nghiêng_ bên trong*' },
  { label: 'Cắt ngang', text: '*đậm _cắt* ngang_' },
  { label: 'Trích dẫn', text: '>>> Anh nói:\nđừng deploy *thứ Sáu*\n<<<\nok anh' },
  { label: 'Dòng >', text: '> dòng một\n> dòng _hai_\nhết trích' },
  { label: 'Khối code', text: 'Xem đoạn này:\n```ts\nconst a = 1;\n```\nchạy được chưa?' },
  { label: 'Emoji + khối code', text: 'Xem 🎉🎉 đoạn này:\n```js\nconsole.log(1)\n```\nok chưa?' },
];

function render(nodes: FormatNode[]): ReactNode[] {
  return nodes.map((n, i) => {
    if (n.kind === 'text') return <span key={i}>{n.text}</span>;
    const kids = render(n.children);
    switch (n.kind) {
      case 'bold':
        return <b key={i}>{kids}</b>;
      case 'italic':
        return <i key={i}>{kids}</i>;
      case 'strike':
        return <s key={i}>{kids}</s>;
      case 'code':
        return <code key={i}>{kids}</code>;
      case 'codeblock':
        return (
          <pre key={i} data-lang={n.lang || undefined}>
            {kids}
          </pre>
        );
      default:
        return <blockquote key={i}>{kids}</blockquote>;
    }
  });
}

export default function MessengerFormattingDemo() {
  const [text, setText] = useState(SAMPLES[0].text);
  const [unit, setUnit] = useState<'utf16' | 'codepoint'>('utf16');
  const ranges = useMemo(() => getRanges(text), [text]);
  const tree = useMemo(() => buildTree(text, ranges), [text, ranges]);
  const bubbles = useMemo(() => splitCodeBubbles(text, unit), [text, unit]);
  const fixed = useMemo(() => splitCodeBubbles(text, 'codepoint'), [text]);
  const differs = JSON.stringify(bubbles) !== JSON.stringify(fixed);

  return (
    <div className='page mf-demo'>
      <h1>Định dạng tin nhắn Messenger</h1>
      <p className='hint'>Gõ tin nhắn bên dưới. Mỗi kiểu định dạng là một regex có biên: dấu mở phải đứng sau khoảng trắng hoặc dấu câu, dấu đóng phải đứng trước khoảng trắng hoặc dấu câu.</p>
      <div className='toolbar'>
        {SAMPLES.map((s) => (
          <button key={s.label} className={text === s.text ? 'primary' : ''} onClick={() => setText(s.text)}>
            {s.label}
          </button>
        ))}
      </div>
      <textarea className='mf-input' rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      <div className='mf-grid'>
        <section>
          <h2>Một bong bóng</h2>
          <div className='mf-bubble mine'>{render(tree)}</div>
        </section>
        <section>
          <h2>Tách bong bóng khi có khối code</h2>
          <div className='toolbar'>
            <label>
              <input type='radio' checked={unit === 'utf16'} onChange={() => setUnit('utf16')} /> Như bản gốc (offset code point, cắt bằng substring)
            </label>
            <label>
              <input type='radio' checked={unit === 'codepoint'} onChange={() => setUnit('codepoint')} /> Bản sửa
            </label>
          </div>
          <div className='mf-stack'>
            {bubbles.map((b, i) =>
              b.kind === 'code' ? (
                <pre key={i} className='mf-bubble code' data-lang={b.lang || undefined}>
                  {b.text}
                </pre>
              ) : (
                <div key={i} className={`mf-bubble mine ${differs && unit === 'utf16' ? 'bad' : ''}`}>
                  {b.text}
                </div>
              ),
            )}
          </div>
          {differs && unit === 'utf16' && <p className='hint mf-err'>Mỗi emoji đứng trước khối code là 2 đơn vị UTF-16 nhưng 1 code point, nên chỗ cắt lệch: chữ trước mất ký tự cuối, chữ sau dính dấu ` thừa.</p>}
        </section>
      </div>
      <h2>Range tìm được</h2>
      <table className='mf-table'>
        <thead>
          <tr>
            <th>Kiểu</th>
            <th>offset</th>
            <th>length</th>
            <th>bên trong</th>
            <th>lồng tiếp?</th>
          </tr>
        </thead>
        <tbody>
          {ranges.length === 0 && (
            <tr>
              <td colSpan={5} className='mf-muted'>
                Không có range nào
              </td>
            </tr>
          )}
          {ranges.map((r, i) => (
            <tr key={i}>
              <td>{r.type}</td>
              <td>{r.offset}</td>
              <td>{r.length}</td>
              <td>
                <code>{r.innerText.length > 40 ? r.innerText.slice(0, 40) + '…' : r.innerText}</code>
              </td>
              <td>{r.recursive ? 'có' : 'không'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className='hint'>offset và length tính theo code point (emoji là 1). Range cắt ngang range đã chọn trước đó bị bỏ qua khi dựng cây.</p>
    </div>
  );
}
