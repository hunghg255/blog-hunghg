import { useEffect, useRef, useState } from 'react';
import { attachAutosize, supportsFieldSizing } from '../lib/textareaAutosize';
import { Stat } from './shared';
import './TextareaAutosizeDemo.css';

const SAMPLE = 'Viết bình luận dài một chút để thấy ô giãn ra theo từng dòng. Nhấn Enter ở cuối cũng được: dòng trống cuối cùng vẫn được tính.';

function AutoBox({ legacy, styled, maxRows, value, onChange }: { legacy: boolean; styled: boolean; maxRows: number; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const handle = useRef<ReturnType<typeof attachAutosize> | null>(null);
  const [info, setInfo] = useState({ h: 0, capped: false, scroll: 0 });

  useEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    const h = attachAutosize(ta, {
      minRows: 2,
      maxRows,
      legacyStyles: legacy,
      growWithPlaceholder: true,
      onResize: (height, capped) => setInfo({ h: Math.round(height), capped, scroll: ta.scrollHeight }),
    });
    handle.current = h;
    return () => {
      h.destroy();
      handle.current = null;
    };
  }, [legacy, maxRows, styled]);

  // Giá trị đổi bằng code (nút "dán mẫu") không bắn sự kiện input.
  useEffect(() => {
    handle.current?.update();
    const ta = ref.current;
    if (ta) setInfo((i) => ({ ...i, scroll: ta.scrollHeight }));
  }, [value]);

  const clipped = info.scroll - (ref.current?.clientHeight ?? 0) > 2 && !info.capped;
  return (
    <div className='ta-col'>
      <b>{legacy ? 'Chép 6 thuộc tính như bản gốc' : 'Chép đủ thuộc tính ảnh hưởng xuống dòng'}</b>
      <textarea
        ref={ref}
        className={`ta-box${styled ? ' ta-styled' : ''}`}
        value={value}
        placeholder='Placeholder dài: ô trống vẫn đủ cao để hiện hết dòng gợi ý này, kể cả khi nó phải xuống dòng.'
        onChange={(e) => onChange(e.target.value)}
        aria-label={legacy ? 'Ô dùng gương 6 thuộc tính' : 'Ô dùng gương đủ thuộc tính'}
      />
      <div className='stats'>
        <Stat label='chiều cao' value={`${info.h}px`} />
        <Stat label='chạm trần' value={info.capped ? 'có, hiện thanh cuộn' : 'không'} />
        <Stat label='chữ bị che' value={clipped ? 'có' : 'không'} />
      </div>
    </div>
  );
}

export default function TextareaAutosizeDemo() {
  const [value, setValue] = useState('');
  const [styled, setStyled] = useState(true);
  const [maxRows, setMaxRows] = useState(6);
  const native = supportsFieldSizing();

  return (
    <div className='page ta-demo'>
      <h1>Textarea tự giãn bằng một ô gương</h1>
      <div className='toolbar'>
        <button className='btn' onClick={() => setValue(SAMPLE)}>
          Dán mẫu
        </button>
        <button className='btn' onClick={() => setValue('')}>
          Xoá chữ
        </button>
        <label className='switch'>
          <input type='checkbox' checked={styled} onChange={(e) => setStyled(e.target.checked)} /> letter-spacing và chữ hoa
        </label>
        <label className='ta-range'>
          tối đa {maxRows} dòng
          <input type='range' min={3} max={12} value={maxRows} onChange={(e) => setMaxRows(Number(e.target.value))} />
        </label>
      </div>
      <div className='ta-grid'>
        <AutoBox legacy styled={styled} maxRows={maxRows} value={value} onChange={setValue} />
        <AutoBox legacy={false} styled={styled} maxRows={maxRows} value={value} onChange={setValue} />
      </div>
      <section className='card ta-native'>
        <b>CSS field-sizing: content</b> {native ? '(trình duyệt này hỗ trợ)' : '(trình duyệt này chưa hỗ trợ, ô dưới giữ cỡ cố định)'}
        <textarea className={`ta-box ta-field${styled ? ' ta-styled' : ''}`} value={value} onChange={(e) => setValue(e.target.value)} aria-label='Ô dùng field-sizing' />
      </section>
      <p className='hint'>Gõ cùng một đoạn vào ô trái và ô phải. Khi bật letter-spacing và chữ hoa, gương bên trái không biết chữ rộng hơn nên xuống dòng muộn hơn ô thật, và dòng cuối bị che.</p>
    </div>
  );
}
