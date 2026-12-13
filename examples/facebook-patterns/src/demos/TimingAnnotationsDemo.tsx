import { useRef, useState } from 'react';
import { TraceAnnotations, combine, createAnnotations, type AnnotationPayload, type Annotations } from '../lib/annotations';
import { Stat } from './shared';

/** Đoạn code "nghiệp vụ": không hề kiểm tra phép đo có được lấy mẫu hay không. */
function annotateFeedLoad(a: Annotations, step: number) {
  a.addString('route', step % 2 ? '/feed' : '/home')
    .addToSet('experiments', 'new_composer', step % 3 ? 'dark_mode' : 'new_composer')
    .addToVector('steps', `bước ${step}`)
    .increment('stories', 10);
}

export default function TimingAnnotationsDemo() {
  const [rate, setRate] = useState(50);
  const ann = useRef<Annotations>(createAnnotations(true));
  const [step, setStep] = useState(0);
  const [hooks, setHooks] = useState(0);
  const [, setGen] = useState(0);
  const [sent, setSent] = useState<{ payload: AnnotationPayload | null; sampled: boolean }[]>([]);
  const [merged, setMerged] = useState<AnnotationPayload | null>(null);

  const start = () => {
    const sampled = Math.random() * 100 < rate;
    ann.current = createAnnotations(sampled);
    setStep(0);
    setHooks(0);
    setGen((g) => g + 1);
  };
  const a = ann.current;
  const allocated = a instanceof TraceAnnotations ? a.allocated() : [];

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi lần mở một phép đo, tung xúc xắc theo tỉ lệ lấy mẫu. Trúng thì có bản thật, trượt thì có bản rỗng cùng giao diện. Đoạn code ghi annotation ở dưới
        gọi y hệt nhau trong cả hai trường hợp, không có <code>if</code> nào. Map chỉ được tạo khi có annotation đầu tiên.
      </p>
      <div className='toolbar'>
        <label>
          Tỉ lệ lấy mẫu {rate}% <input type='range' min={0} max={100} value={rate} onChange={(e) => setRate(+e.target.value)} />
        </label>
        <button className='btn' onClick={start}>
          Mở phép đo mới
        </button>
        <button
          className='btn'
          onClick={() => {
            annotateFeedLoad(a, step + 1);
            setStep(step + 1);
          }}
        >
          Chạy một bước (ghi annotation)
        </button>
        <button
          className='btn'
          onClick={() => {
            a.onBeforeSend((x) => x.addString('memory', `${Math.round(Math.random() * 300 + 100)}MB`));
            setHooks(hooks + 1);
          }}
        >
          Thêm hook trước khi gửi
        </button>
        <button
          className='btn primary'
          onClick={() => {
            const payload = a.prepareToSend();
            setSent((s) => [{ payload, sampled: a.enabled }, ...s].slice(0, 4));
            setHooks(0);
          }}
        >
          Đóng gói và gửi
        </button>
      </div>
      <div className='stats'>
        <Stat label='Bản' value={<span className={a.enabled ? 'ok' : 'muted'}>{a.enabled ? 'thật' : 'rỗng'}</span>} />
        <Stat label='Số bước đã ghi' value={step} />
        <Stat label='Map đã tạo' value={allocated.length ? allocated.join(', ') : 'chưa có'} />
        <Stat label='Hook chờ' value={hooks} />
      </div>
      <div className='grid'>
        {sent.map((s, i) => (
          <div key={i} className='card' style={{ fontSize: 12 }}>
            <b>{s.sampled ? 'gói gửi đi' : 'bản rỗng: không gửi gì'}</b>
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{s.payload ? JSON.stringify(s.payload, null, 1) : 'null'}</pre>
          </div>
        ))}
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          disabled={sent.filter((s) => s.payload).length < 2}
          onClick={() => {
            const real = sent.filter((s) => s.payload).map((s) => s.payload);
            setMerged(combine(real[0] ?? null, real[1] ?? null));
          }}
        >
          Gộp hai gói gần nhất (gói mới thắng)
        </button>
      </div>
      {merged && (
        <div className='card' style={{ fontSize: 12 }}>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(merged, null, 1)}</pre>
        </div>
      )}
    </div>
  );
}
