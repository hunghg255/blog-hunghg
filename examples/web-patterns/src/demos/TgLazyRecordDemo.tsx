import { useState } from 'react';
import { encodeRecord, fieldName, RecordReader, type Fields } from '../lib/tgLazyRecord';
import { Bars, breathe, num, timed, useRun, type Bar } from './tgPerf';

const COUNT = 2000;
const WORDS = 'mình vừa đẩy bản sửa lên nhánh mới bạn xem giúp phần cache hôm trước còn thiếu chỗ dọn khi đổi tài khoản nhé'.split(' ');
const words = (count: number, seed: number) => Array.from({ length: count }, (_, i) => WORDS[(seed * 7 + i * 3) % WORDS.length]).join(' ');

const makeMessage = (i: number, length: number): Fields => ({
  id: 1_000_000 + i,
  date: 1_767_200_000 + i * 60,
  author: { id: 5_000_000_000 + (i % 40), name: words(2, i), color: i % 7 },
  text: words(length, i),
  entities: Array.from({ length: length > 40 ? 12 : 2 }, (_, k) => ({ type: 'bold', offset: k * 9, length: 4 })),
  reply: { id: 1_000_000 + i - 3, text: words(12, i + 1) },
  media: { kind: 'photo', w: 1280, h: 960, sizes: [{ w: 320, h: 240, bytes: 12_000 }, { w: 800, h: 600, bytes: 64_000 }] },
});

const ID = fieldName('id');
const DATE = fieldName('date');
const AUTHOR = fieldName('author');
const NAME = fieldName('name');

export default function TgLazyRecordDemo() {
  const [length, setLength] = useState(200);
  const [bars, setBars] = useState<Bar[]>([]);
  const [info, setInfo] = useState('');
  const { busy, button } = useRun(async () => {
    const messages = Array.from({ length: COUNT }, (_, i) => makeMessage(i, length));
    const utf8 = new TextEncoder();
    const json = messages.map((message) => utf8.encode(JSON.stringify(message)));
    const records = messages.map(encodeRecord);
    let sink = 0;
    await breathe();
    const decoder = new TextDecoder();
    const whole = timed(() => {
      for (const bytes of json) {
        const message = JSON.parse(decoder.decode(bytes)) as { id: number; date: number; author: { name: string } };
        sink += message.id + message.date + message.author.name.length;
      }
    });
    await breathe();
    const reader = new RecordReader();
    const partial = timed(() => {
      for (const bytes of records) {
        reader.open(bytes);
        sink += reader.number(ID) + reader.number(DATE) + reader.record(AUTHOR)!.string(NAME).length;
      }
    });
    if (!sink) throw new Error('không đọc được gì');
    setBars([
      { label: 'JSON.parse cả tin', value: whole },
      { label: 'đọc đúng 3 trường', value: partial, tone: 'ok' },
    ]);
    const average = (list: Uint8Array[]) => list.reduce((sum, bytes) => sum + bytes.length, 0) / list.length;
    setInfo(`Trung bình một tin: ${num(average(json))} byte dạng JSON, ${num(average(records))} byte dạng bản ghi.`);
  });

  return (
    <div className='page'>
      <h1>Chỉ cần ba trường trong một tin dài</h1>
      <p className='hint'>Danh sách chat cần id, ngày và tên người gửi của {num(COUNT)} tin đang nằm dưới dạng byte.</p>
      <div className='toolbar'>
        <label className='switch'>
          Mỗi tin
          <select value={length} onChange={(e) => setLength(Number(e.target.value))} disabled={busy}>
            {[20, 200, 1500].map((n) => (
              <option key={n} value={n}>
                {num(n)} từ
              </option>
            ))}
          </select>
        </label>
        {button()}
      </div>
      {bars.length > 0 && <Bars bars={bars} title={`Đọc ${num(COUNT)} tin`} />}
      {info && <p className='hint'>{info}</p>}
    </div>
  );
}
