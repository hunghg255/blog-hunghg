import { useRef, useState } from 'react';
import { Kind, fromServer, insertSorted, kindOf, nextAfter, serverIdOf } from '../lib/tgMessageId';
import { Stat } from './shared';
import './TgMessageIdDemo.css';

interface Row {
  id: number;
  text: string;
}

const KIND_NAME = { [Kind.Server]: 'server', [Kind.Unsent]: 'đang gửi', [Kind.Local]: 'cục bộ' };
const bits = (id: number) => {
  const all = id.toString(2).padStart(51, '0');
  return [all.slice(0, 31), all.slice(31, 48), all.slice(48, 49), all.slice(49)];
};

export default function TgMessageIdDemo() {
  const serverId = useRef(103);
  const [rows, setRows] = useState<Row[]>([101, 102, 103].map((n) => ({ id: fromServer(n), text: `Tin từ server ${n}` })));
  const [picked, setPicked] = useState(rows[2].id);

  const put = (list: Row[], row: Row) => {
    const ids = list.map((r) => r.id);
    const index = insertSorted(ids, row.id);
    return [...list.slice(0, index), row, ...list.slice(index)];
  };
  const addAfterLast = (kind: Kind, text: string) => {
    const id = nextAfter(rows.at(-1)!.id, kind);
    setRows((list) => put(list, { id, text }));
    setPicked(id);
  };
  const receive = () => {
    const id = fromServer(++serverId.current);
    setRows((list) => put(list, { id, text: `Tin từ server ${serverId.current}` }));
    setPicked(id);
  };
  const confirm = () => {
    const unsent = rows.find((row) => kindOf(row.id) === Kind.Unsent);
    if (!unsent) return;
    const id = fromServer(++serverId.current);
    setRows((list) => put(list.filter((row) => row.id !== unsent.id), { id, text: unsent.text.replace('đang gửi', 'đã gửi') }));
    setPicked(id);
  };

  const [server, local, zero, kind] = bits(picked);
  return (
    <div className='page'>
      <h1>Chỗ chừa giữa hai tin server</h1>
      <p className='hint'>Danh sách chỉ xếp theo một con số. Thêm tin đang gửi và dòng thông báo cục bộ, rồi cho tin server tới.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => addAfterLast(Kind.Unsent, 'Tin đang gửi của bạn')}>
          Gửi tin
        </button>
        <button onClick={() => addAfterLast(Kind.Local, 'Bạn vừa đổi hình nền')}>Thêm dòng cục bộ</button>
        <button onClick={receive}>Người kia nhắn</button>
        <button onClick={confirm} disabled={!rows.some((row) => kindOf(row.id) === Kind.Unsent)}>
          Server nhận tin đang gửi
        </button>
      </div>
      <div className='split'>
        <div className='tgmi-list'>
          {rows.map((row) => (
            <button key={row.id} className={`k${kindOf(row.id)} ${row.id === picked ? 'on' : ''}`} onClick={() => setPicked(row.id)}>
              <span>{row.text}</span>
              <code>{row.id}</code>
            </button>
          ))}
        </div>
        <div className='sticky'>
          <div className='stats'>
            <Stat label='loại' value={KIND_NAME[kindOf(picked)]} />
            <Stat label='sau tin server' value={serverIdOf(picked)} />
          </div>
          <div className='tgmi-bits'>
            <code>{server}</code> <code>{local}</code> <code>{zero}</code> <code>{kind}</code>
          </div>
          <p className='hint'>31 bit id server, 17 bit thứ tự cục bộ, 1 bit chừa, 2 bit loại</p>
        </div>
      </div>
    </div>
  );
}
