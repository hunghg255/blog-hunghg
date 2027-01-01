import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-adaptive-download',
  title: 'Telegram #33: Tải song song bao nhiêu là vừa?',
  desc: 'Tự dò số phần tải song song',
  order: 133,
  load: () => import('../TgAdaptiveDownloadDemo'),
} satisfies DemoRegistration;
