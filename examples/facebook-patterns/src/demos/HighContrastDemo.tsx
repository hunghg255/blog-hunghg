import { useEffect, useRef, useState } from 'react';
import { createForcedColorsWatcher, probeLooksForced, runForcedColorsProbe, type ForcedColorsSource } from '../lib/highContrast';
import { Log, Stat, useLog } from './shared';
import './HighContrastDemo.css';

export default function HighContrastDemo() {
  const { lines, add, clear } = useLog(30);
  const [state, setState] = useState<{ active: boolean; source: ForcedColorsSource } | null>(null);
  const [probe, setProbe] = useState<boolean | null>(null);
  const [simulate, setSimulate] = useState(false);
  const [changes, setChanges] = useState(0);
  const onceRef = useRef<boolean | null>(null);

  useEffect(() => {
    const w = createForcedColorsWatcher(
      { matchMedia: (q) => window.matchMedia(q), probe: () => runForcedColorsProbe(document) },
      (active, source) => {
        setState({ active, source });
        setChanges((n) => n + 1);
        add(`đổi chế độ: ${active ? 'đang ép màu' : 'tắt'} (nguồn ${source})`, 'ok');
      },
    );
    // Bản gốc chỉ đo một lần lúc tải trang rồi thay hàm bằng hàm rỗng.
    if (onceRef.current == null) onceRef.current = w.active;
    setState({ active: w.active, source: w.source });
    setProbe(runForcedColorsProbe(document));
    return () => w.destroy();
  }, [add]);

  function runSimulatedProbe() {
    // Khi ép màu, trình duyệt thay mọi màu viền bằng một màu hệ thống và bỏ ảnh nền.
    const forced = { borderTopColor: 'rgb(255, 255, 255)', borderRightColor: 'rgb(255, 255, 255)', backgroundImage: 'none' };
    const normal = { borderTopColor: 'rgb(255, 0, 0)', borderRightColor: 'rgb(0, 128, 0)', backgroundImage: 'url("data:image/gif;...")' };
    add(`phép đo với style bình thường: ${probeLooksForced(normal)}; với style bị ép: ${probeLooksForced(forced)}`, 'muted');
  }

  return (
    <div className='page hc-demo'>
      <h1>Phát hiện chế độ tương phản cao</h1>
      <div className='stats'>
        <Stat label='media query' value={state ? (state.source === 'probe' ? 'không hỗ trợ' : state.source) : '…'} />
        <Stat label='đang ép màu' value={state == null ? '…' : state.active ? 'có' : 'không'} />
        <Stat label='phép đo DOM' value={probe == null ? '…' : probe ? 'ép màu' : 'bình thường'} />
        <Stat label='số lần đổi khi đang mở' value={changes} />
      </div>
      <p className='hint'>
        Bật tương phản cao của Windows, hoặc trong DevTools mở Rendering và chọn Emulate CSS media feature forced-colors: active. Bản gốc chỉ đo lúc tải, nên đổi giữa chừng vẫn giữ giá trị ban
        đầu: <b>{onceRef.current == null ? '…' : onceRef.current ? 'ép màu' : 'bình thường'}</b>.
      </p>
      <section className='card hc-box'>
        <h2>Nút dùng ảnh nền làm biểu tượng</h2>
        <label className='switch'>
          <input type='checkbox' checked={simulate} onChange={(e) => setSimulate(e.target.checked)} /> giả lập ảnh nền bị bỏ
        </label>
        <div className={`hc-row${simulate ? ' hc-sim' : ''}`}>
          <div>
            <button className='hc-icon hc-plain' aria-label='Đóng' />
            <span>chỉ có ảnh nền</span>
          </div>
          <div>
            <button className='hc-icon hc-glyph' aria-label='Đóng' />
            <span>có ký tự dự phòng qua ::before</span>
          </div>
          <div>
            <button className='hc-icon hc-content' aria-label='Đóng' />
            <span>ảnh đặt bằng content: url() trong ::before</span>
          </div>
          <div>
            <label className='hc-check'>
              <input type='checkbox' defaultChecked /> <i aria-hidden='true' />
            </label>
            <span>ô tick vẽ bằng CSS</span>
          </div>
        </div>
        <p className='hint'>Ở chế độ tương phản cao của IE và Edge cũ, ảnh nền bị bỏ nên nút đầu thành ô trống. Facebook thêm lớp highContrast vào thẻ html rồi vẽ lại biểu tượng bằng content: url() (ảnh nội dung không bị bỏ như ảnh nền), hoặc bằng ký tự như dấu tick, mũi tên.</p>
      </section>
      <div className='toolbar'>
        <button className='btn' onClick={runSimulatedProbe}>
          Chạy phép đo với style giả
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
