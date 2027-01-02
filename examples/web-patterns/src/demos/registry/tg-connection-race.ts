import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-connection-race',
  title: 'Telegram #87: Đua kết nối, biết chờ',
  desc: 'Mở ba đường cùng lúc và chờ đường tốt hơn một chút',
  order: 187,
  load: () => import('../TgConnectionRaceDemo'),
} satisfies DemoRegistration;
