import { useRef, useState } from 'react';
import { DecayRating } from '../lib/tgDecayRating';
import { Stat } from './shared';
import './TgDecayRatingDemo.css';

const DAY = 86_400;
const PEOPLE = ['Lan', 'Minh', 'Nhóm gia đình', 'Nhóm công ty', 'Shop hoa'];

export default function TgDecayRatingDemo() {
  const now = useRef(0);
  const rating = useRef(new DecayRating(241_920, 0));
  const counts = useRef(new Map<string, number>());
  const [writes, setWrites] = useState(0);
  const [, render] = useState(0);

  const use = (name: string, times = 1) => {
    for (let i = 0; i < times; i++) rating.current.use(name, now.current + i);
    counts.current.set(name, (counts.current.get(name) ?? 0) + times);
    setWrites((n) => n + times);
  };
  const skip = (days: number) => {
    now.current += days * DAY; // thời gian trôi: không có gì phải ghi lại
    render((n) => n + 1);
  };

  const byDecay = rating.current.top(5, now.current);
  const byCount = [...counts.current].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...byDecay.map((row) => row.score));
  const raw = rating.current.save().scores.reduce((best, [, score]) => Math.max(best, score), 0);

  return (
    <div className='page'>
      <h1>Ai là người hay nhắn nhất, dạo này?</h1>
      <p className='hint'>Nhắn cho vài người, cho thời gian trôi, rồi nhắn người khác. Cột trái quên dần, cột phải nhớ mãi.</p>
      <div className='toolbar'>
        {PEOPLE.map((name) => (
          <button key={name} onClick={() => use(name)}>
            {name} +1
          </button>
        ))}
        <button onClick={() => use('Shop hoa', 30)}>Shop hoa +30</button>
      </div>
      <div className='toolbar'>
        <button className='primary' onClick={() => skip(1)}>
          Qua 1 ngày
        </button>
        <button onClick={() => skip(7)}>Qua 7 ngày</button>
        <button
          onClick={() => {
            rating.current.normalize(now.current);
            render((n) => n + 1);
          }}
        >
          Chuẩn hoá điểm
        </button>
      </div>
      <div className='stats'>
        <Stat label='ngày thứ' value={(now.current / DAY).toFixed(0)} />
        <Stat label='số lần ghi điểm' value={writes} />
        <Stat label='điểm thô lớn nhất đang lưu' value={raw > 1e5 ? raw.toExponential(1) : raw.toFixed(2)} />
      </div>
      <div className='tgdr-cols'>
        <div>
          <b>Điểm phai dần</b>
          {byDecay.map((row) => (
            <div key={row.id} className='tgdr-row'>
              <span>{row.id}</span>
              <i style={{ width: `${(row.score / max) * 100}%` }} />
              <code>{row.score.toFixed(2)}</code>
            </div>
          ))}
        </div>
        <div>
          <b>Đếm tổng số lần</b>
          {byCount.map(([name, count]) => (
            <div key={name} className='tgdr-row'>
              <span>{name}</span>
              <i style={{ width: `${(count / byCount[0][1]) * 100}%` }} />
              <code>{count}</code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
