import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-word-reveal',
  title: 'Telegram #40: Chữ hiện từng từ mà ô soạn không bị đụng tới',
  desc: 'Lớp phủ hiện chữ từng từ trên ô soạn',
  order: 140,
  load: () => import('../TgWordRevealDemo'),
} satisfies DemoRegistration;
