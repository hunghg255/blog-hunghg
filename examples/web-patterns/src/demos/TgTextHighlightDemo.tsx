import { useEffect, useRef, useState } from 'react';
import { highlightText, isHighlightSupported } from '../lib/tgTextHighlight';
import { Stat } from './shared';
import './TgTextHighlightDemo.css';

const PARAGRAPHS = [
  <>
    Sáng nay <b>đường phố Hà Nội</b> vắng hơn mọi khi. Quán <i>phở</i> đầu ngõ vẫn mở, mùi nước dùng bay ra tận ngoài <b>đường</b>.
  </>,
  <>
    Lan nhắn: “Anh ơi, tối nay mình ăn <a href='#/tg-text-highlight'>phở bò</a> hay bún chả?”. Minh trả lời bằng một cái{' '}
    <code>👍🏽</code> rồi cất máy.
  </>,
  <>
    Tàu chạy dọc theo <b>đường ray</b> cũ, chậm tới mức nhìn rõ từng <i>khung cửa sổ</i> hai bên. Trẻ con vẫy tay, người lớn nhìn
    lên rồi lại cúi xuống làm việc.
  </>,
];

export default function TgTextHighlightDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('duong');
  const [count, setCount] = useState(0);
  const [touched, setTouched] = useState(0);
  const [extra, setExtra] = useState(0);
  const supported = isHighlightSupported();

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !supported || !query.trim()) {
      setCount(0);
      return;
    }
    // đếm xem việc tô sáng có đụng vào DOM không
    const observer = new MutationObserver((records) => setTouched((current) => current + records.length));
    observer.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
    const highlight = highlightText(root, query, 'tg-demo-search');
    setCount(highlight.count());
    return () => {
      highlight.dispose();
      observer.disconnect();
    };
  }, [query, supported, extra]);

  return (
    <div className='page tgth'>
      <h1>Tô sáng chữ mà không sửa DOM</h1>
      <p className='hint'>
        Gõ không dấu cũng được. Thử <code>duong pho</code> (cụm nằm trong thẻ đậm), <code>pho bo</code> (trong link),{' '}
        <code>nghieng duong</code> (không có cả cụm thì tìm từng từ).
      </p>
      <div className='toolbar'>
        <input type='text' value={query} aria-label='Tìm trong bài' onChange={(e) => setQuery(e.target.value)} />
        <button onClick={() => setExtra((current) => current + 1)}>Thêm một đoạn</button>
      </div>
      <div className='stats'>
        <Stat label='chỗ khớp' value={count} />
        <Stat label='lần DOM bị sửa vì tô sáng' value={touched} />
      </div>
      {!supported && <p className='warn'>Trình duyệt này chưa có CSS Custom Highlight API, nên chữ không được tô.</p>}
      <div ref={rootRef} className='tgth-text'>
        {PARAGRAPHS.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
        {Array.from({ length: extra }, (_, i) => (
          <p key={`extra-${i}`}>Đoạn mới thêm số {i + 1}: con đường này chưa ai đi.</p>
        ))}
      </div>
    </div>
  );
}
