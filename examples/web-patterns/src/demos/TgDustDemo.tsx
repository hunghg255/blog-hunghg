import { useEffect, useRef, useState } from 'react';
import { createDust } from '../lib/tgDust';
import { Stat } from './shared';
import './TgDustDemo.css';

interface Bubble {
  id: number;
  text: string;
  mine: boolean;
  gone?: boolean;
}
const MESSAGES: Bubble[] = [
  { id: 1, text: 'Tối nay xem phim không?', mine: false },
  { id: 2, text: 'Có chứ! Phim gì?', mine: true },
  { id: 3, text: 'Phim có ông tay đeo găng vàng, búng một cái là mọi thứ thành bụi.', mine: false },
  { id: 4, text: 'À, tin này lỡ tay, xoá nhé', mine: true },
  { id: 5, text: 'Mua vé rồi đó 🍿', mine: false },
];
const COLORS = { mine: '#2b6cb0', theirs: '#3a3a48', text: '#ffffff' };

/** Trang web không chụp được DOM thành ảnh, nên vẽ lại bong bóng lên canvas bằng đúng số đo của nó. */
function paint(element: HTMLElement, mine: boolean) {
  const box = element.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * devicePixelRatio);
  canvas.height = Math.round(box.height * devicePixelRatio);
  const context = canvas.getContext('2d')!;
  context.scale(devicePixelRatio, devicePixelRatio);
  context.fillStyle = mine ? COLORS.mine : COLORS.theirs;
  context.beginPath();
  context.roundRect(0, 0, box.width, box.height, 16);
  context.fill();

  const style = getComputedStyle(element);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.fillStyle = COLORS.text;
  context.textBaseline = 'alphabetic';
  // hỏi trình duyệt xem nó đã xuống dòng ở đâu, thay vì tự tính lại
  const node = element.firstChild as Text;
  const range = document.createRange();
  const lines = new Map<number, { text: string; left: number; bottom: number }>();
  for (const { segment, index } of new Intl.Segmenter('vi', { granularity: 'grapheme' }).segment(node.data)) {
    range.setStart(node, index);
    range.setEnd(node, index + segment.length);
    const rect = range.getBoundingClientRect();
    const key = Math.round(rect.top);
    const line = lines.get(key);
    if (line) line.text += segment;
    else lines.set(key, { text: segment, left: rect.left - box.left, bottom: rect.bottom - box.top });
  }
  const descent = context.measureText('g').fontBoundingBoxDescent;
  for (const line of lines.values()) context.fillText(line.text, line.left, line.bottom - descent);
  return canvas;
}

export default function TgDustDemo() {
  const stage = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dust = useRef<ReturnType<typeof createDust>>(undefined);
  const bubbles = useRef(new Map<number, HTMLElement>());
  const [messages, setMessages] = useState(MESSAGES);
  const [particles, setParticles] = useState(0);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    dust.current = createDust(canvasRef.current!);
    setSupported(!!dust.current);
    return () => dust.current?.dispose();
  }, []);

  const remove = (message: Bubble) => {
    const element = bubbles.current.get(message.id);
    if (!element || message.gone) return;
    const origin = stage.current!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const burst = dust.current?.burst(paint(element, message.mine), { x: box.left - origin.left, y: box.top - origin.top, width: box.width, height: box.height });
      if (burst) setParticles(burst.particles);
    }
    setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, gone: true } : m)));
  };

  return (
    <div className='page'>
      <h1>Bấm vào tin để xoá</h1>
      <p className='hint'>Mỗi hạt bụi là một mẩu ảnh của chính tin nhắn. Không có bộ đệm đỉnh nào, GPU tự suy ra hạt từ số thứ tự.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => setMessages(MESSAGES)}>
          Đặt lại tin nhắn
        </button>
        <button onClick={() => messages.forEach(remove)}>Xoá hết</button>
      </div>
      <div className='tgdu' ref={stage}>
        {messages.map((message) => (
          <div key={message.id} className={`tgdu-row ${message.gone ? 'gone' : ''}`}>
            <div>
              <button
                ref={(el) => {
                  if (el) bubbles.current.set(message.id, el);
                }}
                className={message.mine ? 'mine' : ''}
                style={{ background: message.mine ? COLORS.mine : COLORS.theirs, color: COLORS.text }}
                onClick={() => remove(message)}
              >
                {message.text}
              </button>
            </div>
          </div>
        ))}
        <canvas ref={canvasRef} />
      </div>
      <div className='stats'>
        <Stat label='số hạt của lần xoá gần nhất' value={particles.toLocaleString('vi-VN')} />
      </div>
      {!supported && <p className='err'>Trình duyệt này không có WebGL2, tin biến mất mà không có bụi.</p>}
    </div>
  );
}
