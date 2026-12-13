import { useState } from 'react';
import { applyGender, applyGenderOriginal, applyTone, applyToneOriginal, FEMALE, fromCps, hex, MALE, removeTone, removeToneOriginal, SAMPLES, TONES } from '../lib/emojiVariants';
import './EmojiVariantsDemo.css';

type Step = { kind: 'tone'; value: number } | { kind: 'gender'; value: number } | { kind: 'untone' };

const TONE_LABEL = ['🏻', '🏼', '🏽', '🏾', '🏿'];

function stepLabel(s: Step) {
  if (s.kind === 'tone') return `màu da ${TONE_LABEL[TONES.indexOf(s.value as (typeof TONES)[number])]}`;
  if (s.kind === 'gender') return s.value === FEMALE ? 'nữ ♀' : 'nam ♂';
  return 'bỏ màu da';
}

function run(base: number[], steps: Step[], fixed: boolean) {
  return steps.reduce((acc, s) => {
    if (s.kind === 'tone') return fixed ? applyTone(acc, s.value) : applyToneOriginal(acc, s.value);
    if (s.kind === 'gender') return fixed ? applyGender(acc, s.value) : applyGenderOriginal(acc, s.value);
    return fixed ? removeTone(acc) : removeToneOriginal(acc);
  }, base);
}

export default function EmojiVariantsDemo() {
  const [sample, setSample] = useState(2);
  const [steps, setSteps] = useState<Step[]>([{ kind: 'gender', value: FEMALE }, { kind: 'tone', value: TONES[2] }]);
  const base = SAMPLES[sample].cps;
  const orig = run(base, steps, false);
  const fix = run(base, steps, true);
  const same = hex(orig) === hex(fix);
  const add = (s: Step) => setSteps((x) => [...x, s].slice(-6));

  return (
    <div className='page ev-demo'>
      <h1>Màu da và giới tính emoji</h1>
      <p className='hint'>Emoji là một mảng code point. Bản gốc chỉ nhìn phần tử cuối: bỏ FE0F, nối màu da (hoặc ZWJ + ♀/♂), nối lại FE0F. Bấm theo thứ tự khác nhau để thấy khi nào chuỗi ra sai chuẩn Unicode.</p>
      <div className='toolbar'>
        {SAMPLES.map((s, i) => (
          <button key={s.label} className={i === sample ? 'primary' : ''} onClick={() => setSample(i)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {TONES.map((t, i) => (
          <button key={t} onClick={() => add({ kind: 'tone', value: t })} title='Thêm màu da'>
            + {TONE_LABEL[i]}
          </button>
        ))}
        <button onClick={() => add({ kind: 'gender', value: FEMALE })}>+ ♀</button>
        <button onClick={() => add({ kind: 'gender', value: MALE })}>+ ♂</button>
        <button onClick={() => add({ kind: 'untone' })}>bỏ màu da</button>
        <button onClick={() => setSteps([])}>làm lại</button>
      </div>
      <p className='ev-steps'>
        Các bước: {steps.length ? steps.map(stepLabel).join(' → ') : '(chưa có)'}
      </p>
      <div className='ev-grid'>
        <Card title='Bản gốc' cps={orig} bad={!same} />
        <Card title='Bản sửa (theo cấu trúc chuỗi)' cps={fix} />
      </div>
      {!same && <p className='hint ev-err'>Hai bản khác nhau. Màu da phải đứng ngay sau người (🏃), trước ZWJ; có màu da thì không cần FE0F. Trình duyệt thường vẽ chuỗi sai thành hai hình hoặc bỏ màu da.</p>}
      <h2>Năm màu da trên từng mẫu</h2>
      <table className='ev-table'>
        <thead>
          <tr>
            <th>Mẫu</th>
            <th>Bản gốc + 🏽</th>
            <th>Bản sửa + 🏽</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLES.map((s) => {
            const o = applyToneOriginal(s.cps, TONES[2]);
            const f = applyTone(s.cps, TONES[2]);
            const diff = hex(o) !== hex(f);
            return (
              <tr key={s.label}>
                <td>{s.label}</td>
                <td className={diff ? 'ev-bad' : undefined}>
                  <span className='ev-big'>{fromCps(o)}</span> <code>{hex(o)}</code>
                </td>
                <td>
                  <span className='ev-big'>{fromCps(f)}</span> <code>{hex(f)}</code>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Card({ title, cps, bad }: { title: string; cps: number[]; bad?: boolean }) {
  return (
    <div className={`ev-card ${bad ? 'bad' : ''}`}>
      <h3>{title}</h3>
      <div className='ev-emoji'>{fromCps(cps)}</div>
      <code>{hex(cps)}</code>
      <div className='ev-muted'>{[...fromCps(cps)].length} code point · {fromCps(cps).length} đơn vị UTF-16</div>
    </div>
  );
}
