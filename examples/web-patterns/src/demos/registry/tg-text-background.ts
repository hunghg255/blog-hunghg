import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-text-background',
  title: 'Telegram #61: Nền chữ bo cả góc lõm',
  desc: 'Một đường SVG ôm cả khối chữ nhiều dòng',
  order: 161,
  load: () => import('../TgTextBackgroundDemo'),
} satisfies DemoRegistration;
