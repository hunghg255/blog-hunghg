import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-binlog',
  title: 'Telegram #54: Rút điện giữa lúc ghi',
  desc: 'Cắt file ở một byte bất kỳ, mở lại dữ liệu vẫn khớp',
  order: 154,
  load: () => import('../TgBinlogDemo'),
} satisfies DemoRegistration;
