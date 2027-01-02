import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-byte-chain',
  title: 'Telegram #77: Ráp gói từ từng mẩu mạng',
  desc: 'Ghép mảng mỗi lần hay giữ nguyên các mẩu',
  order: 177,
  load: () => import('../TgByteChainDemo'),
} satisfies DemoRegistration;
