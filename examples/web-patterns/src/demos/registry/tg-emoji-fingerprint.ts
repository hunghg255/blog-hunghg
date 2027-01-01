import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-emoji-fingerprint',
  title: 'Telegram #46: Bốn emoji chống nghe lén',
  desc: 'Kẻ đứng giữa thử dò cho trùng emoji, và vì sao phải hứa trước',
  order: 146,
  load: () => import('../TgEmojiFingerprintDemo'),
} satisfies DemoRegistration;
