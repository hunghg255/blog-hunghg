import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-spoiler-particles',
  title: 'Telegram #58: Hạt che nội dung trên GPU',
  desc: 'Hàng chục nghìn hạt tự cập nhật bằng transform feedback',
  order: 158,
  load: () => import('../TgSpoilerDemo'),
} satisfies DemoRegistration;
