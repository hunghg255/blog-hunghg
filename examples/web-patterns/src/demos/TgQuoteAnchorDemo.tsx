import { useRef, useState } from 'react';
import { findQuote, makeQuote } from '../lib/tgQuoteAnchor';
import './TgQuoteAnchorDemo.css';

const START = `Lịch tuần này:
Thứ hai: họp nhóm lúc 9 giờ.
Thứ tư: họp nhóm lúc 9 giờ.
Thứ sáu: họp nhóm lúc 9 giờ.`;
const PHRASE = 'họp nhóm lúc 9 giờ';

export default function TgQuoteAnchorDemo() {
  const [text, setText] = useState(START);
  const [quote, setQuote] = useState(() => {
    const at = START.indexOf(PHRASE, START.indexOf('Thứ sáu'));
    return makeQuote(START, at, at + PHRASE.length);
  });
  const area = useRef<HTMLTextAreaElement>(null);
  const near = findQuote(text, quote);
  const first = text.indexOf(quote.text);
  const show = (at: number, tone: string) =>
    at === -1 ? (
      <span className='err'>Đoạn trích không còn trong tin.</span>
    ) : (
      <>
        {text.slice(0, at)}
        <mark className={tone}>{quote.text}</mark>
        {text.slice(at + quote.text.length)}
      </>
    );

  return (
    <div className='page'>
      <h1>Tin đã sửa, trích dẫn vẫn đúng chỗ</h1>
      <p className='hint'>Đoạn trích ban đầu là lịch thứ sáu. Sửa tin gốc, hoặc bôi chọn đoạn khác rồi bấm Trích đoạn này.</p>
      <textarea ref={area} className='tgqa' aria-label='Tin gốc' rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      <div className='toolbar'>
        <button
          onClick={() => {
            const { selectionStart, selectionEnd } = area.current!;
            if (selectionEnd > selectionStart) setQuote(makeQuote(text, selectionStart, selectionEnd));
          }}
        >
          Trích đoạn này
        </button>
        <button onClick={() => setText((old) => `Mọi người lưu ý nhé!\n${old}`)}>Thêm một dòng ở đầu</button>
        <button onClick={() => setText((old) => old.replace(/Thứ hai.*\n/, ''))}>Xoá lịch thứ hai</button>
        <button onClick={() => setText(START)}>Trả lại</button>
      </div>
      <div className='tgqa-pair'>
        <section>
          <small>gần chỗ cũ nhất (chỗ cũ: {quote.at}, tìm thấy: {near})</small>
          <div className='card'>{show(near, 'ok')}</div>
        </section>
        <section>
          <small>chỗ đầu tiên, bằng indexOf ({first})</small>
          <div className='card'>{show(first, 'err')}</div>
        </section>
      </div>
    </div>
  );
}
