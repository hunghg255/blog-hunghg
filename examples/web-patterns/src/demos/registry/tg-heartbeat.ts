import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-heartbeat',
  title: 'Telegram #88: Nhịp tim theo độ trễ',
  desc: 'Biết mạng đứt sau 5 giây mà không tốn thêm gói nào',
  order: 188,
  load: () => import('../TgHeartbeatDemo'),
} satisfies DemoRegistration;
