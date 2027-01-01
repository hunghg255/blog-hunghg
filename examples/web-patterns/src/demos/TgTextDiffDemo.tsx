import { useEffect, useRef, useState } from 'react';
import { animateText, diffText } from '../lib/tgTextDiff';
import '../lib/tgTextDiff.css';
import './TgTextDiffDemo.css';

const TYPING = ['Lan đang gõ', 'Lan và Minh đang gõ', 'Lan, Minh và 2 người nữa đang gõ', 'Minh đang gõ', 'trực tuyến'];
const format = (n: number) => n.toLocaleString('vi-VN');

export default function TgTextDiffDemo() {
  const number = useRef<HTMLSpanElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  const [count, setCount] = useState(1299);
  const [typing, setTyping] = useState(0);
  const [slow, setSlow] = useState(false);
  const [last, setLast] = useState(() => diffText('1.298', '1.299', 'end'));
  // React không được vẽ chữ trong hai ô này: nội dung của chúng do animateText giữ
  useEffect(() => {
    number.current!.textContent = format(1299);
    status.current!.textContent = TYPING[0];
  }, []);

  const change = (delta: number) => {
    const next = Math.max(0, count + delta);
    setLast(diffText(format(count), format(next), 'end'));
    animateText(number.current!, format(next), { align: 'end', direction: delta > 0 ? 1 : -1, duration: slow ? 1500 : 260 });
    setCount(next);
  };
  const nextStatus = () => {
    const next = (typing + 1) % TYPING.length;
    setLast(diffText(TYPING[typing], TYPING[next]));
    animateText(status.current!, TYPING[next], { duration: slow ? 1500 : 260 });
    setTyping(next);
  };

  return (
    <div className='page'>
      <h1>Chỉ phần khác nhau mới chuyển động</h1>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Chạy chậm để nhìn rõ
        </label>
      </div>
      <div className='card tgtdd'>
        <div>
          <span className='tgtdd-number' ref={number} />
          <span className='muted'> người đăng ký</span>
        </div>
        <div className='toolbar'>
          <button className='primary' onClick={() => change(1)}>
            +1
          </button>
          <button onClick={() => change(-1)}>−1</button>
          <button onClick={() => change(137)}>+137</button>
          <button onClick={() => change(8701)}>+8.701</button>
        </div>
      </div>
      <div className='card tgtdd'>
        <div>
          <span ref={status} />
        </div>
        <div className='toolbar'>
          <button className='primary' onClick={nextStatus}>
            Đổi trạng thái
          </button>
        </div>
      </div>
      <p className='hint'>Kết quả so sánh gần nhất:</p>
      <p className='tgtdd-parts'>
        {last.map((part, i) => (
          <code key={i} className={part.kind}>
            {part.text.replaceAll(' ', '·')}
          </code>
        ))}
      </p>
    </div>
  );
}
