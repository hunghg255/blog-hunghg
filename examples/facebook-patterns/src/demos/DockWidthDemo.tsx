import { useEffect, useMemo, useRef, useState } from 'react';
import { CHAT_TAB_SLOT, DockViewport, MIN_FIRST_CHAT, MIN_FIRST_PINNED, PINNED_RAISED, PINNED_SELECTOR, chatTabsThatFit, type DockMetrics, type DockSplit } from '../lib/dockWidth';
import { Log, Stat, useLog } from './shared';

export default function DockWidthDemo() {
  const [viewport, setViewport] = useState(1600);
  const [employee, setEmployee] = useState(60);
  const [chatTabs, setChatTabs] = useState(3);
  const [pinnedTabs, setPinnedTabs] = useState(1);
  const [fullScreen, setFullScreen] = useState(false);
  const [state, setState] = useState<{ split: DockSplit; total: number }>({ split: { chat: 0, pinned: 0 }, total: 0 });
  const { lines, add } = useLog(30);

  const metrics = useRef<DockMetrics>({ viewportWidth: viewport, boundsLeft: 0, boundsRight: 0, buddyNubWidth: 205, employeeNubWidth: employee });
  metrics.current = { viewportWidth: viewport, boundsLeft: 0, boundsRight: 0, buddyNubWidth: 205, employeeNubWidth: employee };

  const dock = useMemo(
    () =>
      new DockViewport({
        measure: () => metrics.current,
        onChange: (split, total) => setState({ split, total }),
        defer: (fn) => setTimeout(fn, 0),
      }),
    [],
  );

  useEffect(() => {
    dock.resize();
  }, [dock, viewport, employee]);

  useEffect(() => {
    dock.setTabs(chatTabs, pinnedTabs);
  }, [dock, chatTabs, pinnedTabs]);

  const firstFs = useRef(true);
  useEffect(() => {
    dock.setFullScreen(fullScreen);
    if (firstFs.current) {
      firstFs.current = false;
      return;
    }
    add(fullScreen ? 'Vào toàn màn hình: đổi kích thước lúc này chỉ được ghi nhớ' : 'Thoát toàn màn hình: nếu có thay đổi thì tính lại ở lượt sau', 'muted');
  }, [dock, fullScreen, add]);

  const { split, total } = state;
  const scale = 0.5;
  const showChat = Math.min(chatTabs, chatTabsThatFit(split.chat));
  const reason =
    pinnedTabs === 0
      ? 'Không có tab ghim: chat lấy hết'
      : chatTabs === 0
        ? 'Không có tab chat: ghim lấy hết'
        : total <= MIN_FIRST_CHAT
          ? `Không đủ ${MIN_FIRST_CHAT}px cho tab chat đầu tiên: chat lấy hết`
          : total - MIN_FIRST_CHAT < MIN_FIRST_PINNED
            ? `Phần còn lại ${total - MIN_FIRST_CHAT}px < ${MIN_FIRST_PINNED}px cho tab ghim đầu: chat lấy hết`
            : `Ghim lấy vừa ${MIN_FIRST_PINNED}px (một tab mở to + nút chọn), chat lấy phần còn lại`;

  return (
    <div className='page'>
      <p className='hint'>
        Kéo bề rộng cửa sổ và đổi số tab. Bề rộng dock được tính một lần rồi chia cho tab chat và tab ghim. Nút "của nhân viên" chỉ được tính theo giá trị lớn nhất từng thấy, nên kéo
        nó nhỏ lại thì dock không rộng ra. Bật toàn màn hình rồi kéo: không tính gì cho tới khi thoát.
      </p>
      <div className='toolbar'>
        <label>
          Cửa sổ {viewport}px <input type='range' min={600} max={2400} value={viewport} onChange={(e) => setViewport(+e.target.value)} />
        </label>
        <label>
          Nút nhân viên {employee}px <input type='range' min={0} max={200} value={employee} onChange={(e) => setEmployee(+e.target.value)} />
        </label>
      </div>
      <div className='toolbar'>
        <label>
          Tab chat <input type='number' min={0} max={8} value={chatTabs} onChange={(e) => setChatTabs(Math.max(0, +e.target.value))} style={{ width: 50 }} />
        </label>
        <label>
          Tab ghim <input type='number' min={0} max={5} value={pinnedTabs} onChange={(e) => setPinnedTabs(Math.max(0, +e.target.value))} style={{ width: 50 }} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={fullScreen} onChange={(e) => setFullScreen(e.target.checked)} /> Đang toàn màn hình
        </label>
      </div>
      <div className='stats'>
        <Stat label='Bề rộng dock' value={total + 'px'} />
        <Stat label='Cho tab chat' value={split.chat + 'px'} />
        <Stat label='Cho tab ghim' value={split.pinned + 'px'} />
        <Stat label='Tab chat hiện được' value={`${showChat}/${chatTabs}`} />
      </div>
      <p className='muted'>{reason}</p>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', minHeight: 70, width: Math.max(total * scale, 40), border: '1px dashed var(--border, #888)', padding: 4 }}>
          {split.pinned > 0 && (
            <div style={{ display: 'flex', gap: 2 }}>
              <div className='card' style={{ width: (PINNED_RAISED - 11) * scale, height: 56, padding: 4, fontSize: 12 }}>
                Ghim (mở to)
              </div>
              <div className='card' style={{ width: PINNED_SELECTOR * scale, height: 56, padding: 4, fontSize: 11 }}>
                +{Math.max(0, pinnedTabs - 1)}
              </div>
            </div>
          )}
          {Array.from({ length: showChat }, (_, i) => (
            <div key={i} className='card' style={{ width: (CHAT_TAB_SLOT - 9) * scale, height: 40, padding: 4, fontSize: 12 }}>
              Chat {i + 1}
            </div>
          ))}
          {chatTabs > showChat && <span className='badge warn'>ẩn {chatTabs - showChat}</span>}
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
