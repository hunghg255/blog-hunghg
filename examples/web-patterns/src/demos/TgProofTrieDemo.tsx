import { useEffect, useRef, useState } from 'react';
import { countNodes, emptyTrie, getBits, keyBits, prune, setBits, verify, type Node } from '../lib/tgProofTrie';
import { Log, Stat, useLog } from './shared';

const TOTAL = 600;

export default function TgProofTrieDemo() {
  const server = useRef<Node>(emptyTrie());
  const [root, setRoot] = useState(''); // tất cả những gì client nhớ
  const [ready, setReady] = useState(0);
  const [player, setPlayer] = useState(42);
  const [proofSize, setProofSize] = useState({ bytes: 0, full: 0, pruned: 0 });
  const [fullBytes, setFullBytes] = useState(0);
  const { lines, add } = useLog(12);

  useEffect(() => {
    let alive = true;
    void (async () => {
      let node = emptyTrie();
      for (let i = 0; i < TOTAL && alive; i++) {
        node = await setBits(node, await keyBits(`người chơi ${i}`), `${(i * 37) % 500} điểm`);
        if (i % 50 === 49) setReady(i + 1);
      }
      if (!alive) return;
      server.current = node;
      setFullBytes(JSON.stringify(node).length);
      setRoot(node.hash);
    })();
    return () => void (alive = false);
  }, []);

  const ask = async (forge: boolean) => {
    const bits = await keyBits(`người chơi ${player}`);
    const wire = JSON.stringify(prune(server.current, [bits]));
    const sent = forge ? wire.replace(/"value":"\d+ điểm"/, '"value":"9999 điểm"') : wire;
    setProofSize({ bytes: sent.length, ...countNodes(JSON.parse(sent)) });
    try {
      const proof = await verify(JSON.parse(sent), root);
      add(`người chơi ${player}: ${getBits(proof, bits) ?? 'không tồn tại, và có bằng chứng là không tồn tại'}`, 'ok');
    } catch (error) {
      add(`${(error as Error).message}: server nói dối, bỏ câu trả lời`, 'err');
    }
  };

  const update = async () => {
    const bits = await keyBits(`người chơi ${player}`);
    const proof = await verify(prune(server.current, [bits]), root);
    const value = `${Math.floor(Math.random() * 500)} điểm`;
    const mine = await setBits(proof, bits, value); // client tự tính gốc mới chỉ từ bằng chứng nhỏ
    server.current = await setBits(server.current, bits, value);
    setRoot(mine.hash);
    add(`ghi ${value}. Gốc client tự tính ${mine.hash === server.current.hash ? 'khớp' : 'KHÔNG khớp'} gốc của server`, mine.hash === server.current.hash ? 'ok' : 'err');
  };

  return (
    <div className='page'>
      <h1>Nhớ 32 byte, kiểm được cả bảng điểm</h1>
      <p className='hint'>
        Server giữ {TOTAL} người chơi. Client chỉ giữ mã băm gốc: <code>{root ? `${root.slice(0, 24)}…` : `đang dựng cây ${ready}/${TOTAL}`}</code>
      </p>
      <div className='toolbar'>
        <label className='switch'>
          Người chơi số {player}
          <input type='range' min={0} max={TOTAL + 60} value={player} onChange={(e) => setPlayer(Number(e.target.value))} />
        </label>
        <button className='primary' onClick={() => void ask(false)} disabled={!root}>
          Hỏi điểm
        </button>
        <button onClick={() => void ask(true)} disabled={!root || player >= TOTAL}>
          Hỏi khi server nói dối
        </button>
        <button onClick={() => void update()} disabled={!root}>
          Ghi điểm mới
        </button>
      </div>
      <div className='stats'>
        <Stat label='cả cây trên server' value={fullBytes ? `${Math.round(fullBytes / 1024)} KB` : '…'} />
        <Stat label='bằng chứng gửi về' value={proofSize.bytes ? `${(proofSize.bytes / 1024).toFixed(1)} KB` : '–'} />
        <Stat label='nút đầy đủ / nhánh cắt' value={`${proofSize.full} / ${proofSize.pruned}`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
