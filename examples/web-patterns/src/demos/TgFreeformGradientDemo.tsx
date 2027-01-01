import { useEffect, useRef, useState } from 'react';
import { createGradientPlayer, GRADIENT_SIZE, parseHex, renderGradient } from '../lib/tgFreeformGradient';
import { Stat } from './shared';
import './TgFreeformGradientDemo.css';

const THEMES = [
  { name: 'Lá non', colors: ['#dbddbb', '#6ba587', '#d5d88d', '#88b884'] },
  { name: 'Hoàng hôn', colors: ['#ffb37b', '#f2718b', '#a06cd5', '#ffe29a'] },
  { name: 'Biển đêm', colors: ['#0f2a4a', '#1f6f8b', '#123a63', '#2aabee'] },
];

export default function TgFreeformGradientDemo() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerRef = useRef<ReturnType<typeof createGradientPlayer> | undefined>(undefined);
  const [theme, setTheme] = useState(0);
  const [colors, setColors] = useState(THEMES[0].colors);
  const [sent, setSent] = useState(['Gửi thử một tin xem nền đổi thế nào']);
  const [cost, setCost] = useState<{ small: number; large: number }>();

  useEffect(() => {
    if (!canvasRef.current) return;
    const player = createGradientPlayer(canvasRef.current, colors.map(parseHex));
    playerRef.current = player;
    return () => player.dispose();
  }, [colors]);

  const compare = () => {
    const rgb = colors.map(parseHex);
    const time = (size: number, rounds: number) => {
      const startedAt = performance.now();
      for (let i = 0; i < rounds; i++) renderGradient(rgb, i / 10, size);
      return (performance.now() - startedAt) / rounds;
    };
    time(GRADIENT_SIZE, 20); // cho JIT nóng máy
    setCost({ small: time(GRADIENT_SIZE, 30), large: time(800, 2) });
  };

  const send = () => {
    playerRef.current?.next();
    setSent((current) => [...current, ['Ok', 'Đẹp đấy', 'Nền trôi theo từng tin'][current.length % 3]].slice(-4));
  };

  return (
    <div className='page tgfg'>
      <h1>Nền loang màu chỉ với 2.500 điểm ảnh</h1>
      <p className='hint'>
        Canvas thật chỉ {GRADIENT_SIZE}×{GRADIENT_SIZE}, CSS kéo giãn ra. Mỗi lần gửi tin, các điểm màu xoay một phần tám vòng.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={send}>
          Gửi tin
        </button>
        {THEMES.map((item, i) => (
          <button
            key={item.name}
            aria-pressed={theme === i}
            onClick={() => {
              setTheme(i);
              setColors(item.colors);
            }}
          >
            {item.name}
          </button>
        ))}
        {colors.map((color, i) => (
          <input
            key={i}
            type='color'
            value={color}
            aria-label={`Màu ${i + 1}`}
            onChange={(e) => setColors(colors.map((item, j) => (j === i ? e.target.value : item)))}
          />
        ))}
      </div>
      <div className='tgfg-chat'>
        <canvas ref={canvasRef} aria-hidden='true' />
        {sent.map((text, i) => (
          <p key={`${i}-${text}`}>{text}</p>
        ))}
      </div>
      <div className='toolbar'>
        <button onClick={compare}>Đo chi phí một khung</button>
      </div>
      <div className='stats'>
        <Stat label='50×50' value={cost ? `${cost.small.toFixed(2)}ms` : '–'} />
        <Stat label='800×800' value={cost ? `${cost.large.toFixed(1)}ms` : '–'} />
      </div>
    </div>
  );
}
