import { useState } from 'react';
import { largestRemainder, naivePercents, pollPercents } from '../lib/tgPollPercent';
import './TgPollPercentDemo.css';

const OPTIONS = ['Phở', 'Bún chả', 'Cơm tấm', 'Bánh mì', 'Mì Quảng', 'Hủ tiếu'];
const PRESETS: [string, number[]][] = [
  ['Ba món hoà nhau', [1, 1, 1, 0, 0, 0]],
  ['Sáu món hoà nhau', [1, 1, 1, 1, 1, 1]],
  ['Hai hoà, một dẫn', [3, 2, 2, 0, 0, 0]],
  ['Sát nút', [200, 199, 1, 0, 0, 0]],
];

export default function TgPollPercentDemo() {
  const [votes, setVotes] = useState(PRESETS[0][1]);
  const methods = [
    { name: 'Làm tròn từng số', values: naivePercents(votes) },
    { name: 'Phần dư lớn nhất', values: largestRemainder(votes) },
    { name: 'Cách của Telegram', values: pollPercents(votes) },
  ];
  const verdict = (values: number[]) => {
    const sum = values.reduce((a, b) => a + b, 0);
    const unfair = votes.some((a, i) => votes.some((b, j) => a === b && values[i] !== values[j]));
    if (sum > 100) return <span className='err'>tổng {sum}%, lố</span>;
    if (unfair) return <span className='err'>tổng {sum}%, hoà mà lệch</span>;
    return <span className='ok'>tổng {sum}%, hoà thì bằng</span>;
  };

  return (
    <div className='page'>
      <h1>Làm tròn phần trăm bình chọn</h1>
      <p className='hint'>Bấm vào món để thêm phiếu, hoặc chọn một ví dụ. Xem dòng cuối của từng cột.</p>
      <div className='toolbar'>
        {PRESETS.map(([name, value]) => (
          <button key={name} onClick={() => setVotes(value)}>
            {name}
          </button>
        ))}
        <button onClick={() => setVotes(OPTIONS.map(() => Math.floor(Math.random() ** 2 * 40)))}>Ngẫu nhiên</button>
      </div>
      <div className='tgpp-scroll'>
        <table className='tgpp'>
          <thead>
            <tr>
              <th>Món</th>
              <th>Phiếu</th>
              {methods.map((method) => (
                <th key={method.name}>{method.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {OPTIONS.map((option, i) => (
              <tr key={option}>
                <td>
                  <button onClick={() => setVotes((prev) => prev.map((v, n) => (n === i ? v + 1 : v)))}>{option} +1</button>
                </td>
                <td>{votes[i]}</td>
                {methods.map((method) => (
                  <td key={method.name}>{method.values[i]}%</td>
                ))}
              </tr>
            ))}
            <tr>
              <td />
              <td />
              {methods.map((method) => (
                <td key={method.name}>{verdict(method.values)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
