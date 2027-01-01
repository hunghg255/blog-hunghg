import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-first-screen',
  title: 'Telegram #38: Render đúng một màn hình trước, bằng cách đoán thấp',
  desc: 'Ước lượng thấp để render đúng một màn hình',
  order: 138,
  load: () => import('../TgFirstScreenDemo'),
} satisfies DemoRegistration;
