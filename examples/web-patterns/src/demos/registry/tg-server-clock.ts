import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-server-clock',
  title: 'Telegram #43: Đồng hồ server',
  desc: 'Máy sai giờ 5 tiếng vẫn biết giờ server, chỉ nhờ giữ độ lệch lớn nhất',
  order: 143,
  load: () => import('../TgServerClockDemo'),
} satisfies DemoRegistration;
