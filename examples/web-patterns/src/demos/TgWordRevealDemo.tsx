import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { revealWords } from '../lib/tgWordReveal';
import { Stat } from './shared';
import './TgWordRevealDemo.css';

const VERSIONS = [
  'anh ơi mai e nghỉ nhé, con e bị ốm, có gì a nhắn e',
  'Chào anh, mai em xin nghỉ một ngày vì con em bị ốm. Nếu có việc gấp, anh cứ nhắn, em vẫn trả lời được.',
  'Anh ơi, cho em xin nghỉ ngày mai để chăm con ốm nhé. Em đã xong phần báo cáo và để sẵn trong thư mục chung. Việc gì gấp anh nhắn em, em xem điện thoại thường xuyên.',
];

export default function TgWordRevealDemo() {
  const textRef = useRef<HTMLParagraphElement>(null);
  const finishRef = useRef(() => {});
  const shouldRevealRef = useRef(false);
  const [version, setVersion] = useState(0);
  const [long, setLong] = useState(false);
  const [animated, setAnimated] = useState(true);
  const [pieces, setPieces] = useState(0);
  const text = long ? Array.from({ length: 3 }, () => VERSIONS[version]).join(' ') : VERSIONS[version];

  // useLayoutEffect: chữ mới đã nằm trong DOM nhưng chưa được vẽ, nên không lóe lên trước animation
  useLayoutEffect(() => {
    finishRef.current();
    if (!textRef.current || !shouldRevealRef.current) return;
    shouldRevealRef.current = false;
    const reveal = revealWords(textRef.current);
    finishRef.current = reveal.finish;
    setPieces(reveal.pieces);
  }, [text]);
  useEffect(() => () => finishRef.current(), []);

  const rewrite = () => {
    shouldRevealRef.current = animated && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    setVersion((current) => (current + 1) % VERSIONS.length);
  };

  return (
    <div className='page tgwv'>
      <h1>Chữ AI viết lại hiện ra từng từ</h1>
      <p className='hint'>
        Bấm "Viết lại", rồi thử bôi đen chữ ngay lúc nó đang hiện: chữ thật đã nằm sẵn bên dưới, lớp đang chuyển động chỉ là hình vẽ.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={rewrite}>
          Viết lại
        </button>
        <label className='switch'>
          <input type='checkbox' checked={long} onChange={(e) => setLong(e.target.checked)} /> Đoạn dài (gộp theo dòng)
        </label>
        <label className='switch'>
          <input type='checkbox' checked={animated} onChange={(e) => setAnimated(e.target.checked)} /> Có hiệu ứng
        </label>
      </div>
      <div className='stats'>
        <Stat label='mảnh đang chuyển động' value={pieces} />
      </div>
      <div className='tgwv-box'>
        <p ref={textRef}>{text}</p>
      </div>
    </div>
  );
}
