import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-fractional-id',
  title: 'Telegram #52: Chỗ chừa giữa hai id',
  desc: 'Tin đang gửi có chỗ đứng riêng giữa hai tin của server',
  order: 152,
  load: () => import('../TgMessageIdDemo'),
} satisfies DemoRegistration;
