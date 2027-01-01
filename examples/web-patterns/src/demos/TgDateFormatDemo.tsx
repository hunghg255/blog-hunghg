import { useState } from 'react';
import { DateFormats } from '../lib/tgDateFormat';
import { Bars, num, breathe, timed, useRun, type Bar } from './tgPerf';

const COUNT = 2000;
const options = { hour: '2-digit', minute: '2-digit' } as const;
const dates = Array.from({ length: COUNT }, (_, i) => new Date(Date.UTC(2027, 0, 1) - i * 61_000));

export default function TgDateFormatDemo() {
  const [bars, setBars] = useState<Bar[]>([]);
  const { button } = useRun(async () => {
    const formats = new DateFormats();
    const kept = new DateFormats(COUNT * 2);
    for (const date of dates) kept.format('vi-VN', date, options);
    const ways: [string, Bar['tone'], () => void][] = [
      ['toLocaleTimeString', 'err', () => dates.forEach((date) => date.toLocaleTimeString('vi-VN', options))],
      ['new Intl mỗi lần', 'err', () => dates.forEach((date) => new Intl.DateTimeFormat('vi-VN', options).format(date))],
      ['cache bộ định dạng', undefined, () => dates.forEach((date) => formats.format('vi-VN', date, options))],
      ['lấy ra ngoài vòng lặp', 'ok', () => {
        const formatter = formats.formatter('vi-VN', options);
        dates.forEach((date) => formatter.format(date));
      }],
      ['giữ cả kết quả (trúng 100%)', undefined, () => dates.forEach((date) => kept.format('vi-VN', date, options))],
    ];
    const result: Bar[] = [];
    for (const [label, tone, run] of ways) {
      await breathe();
      result.push({ label, value: timed(run), tone });
    }
    setBars(result);
  });

  return (
    <div className='page'>
      <h1>Giờ gửi của {num(COUNT)} tin nhắn</h1>
      <p className='hint'>Năm cách ra cùng một chuỗi như "{new Intl.DateTimeFormat('vi-VN', options).format(dates[0])}". Trung vị của 5 lần đo.</p>
      <div className='toolbar'>{button()}</div>
      {bars.length > 0 && <Bars bars={bars} />}
    </div>
  );
}
