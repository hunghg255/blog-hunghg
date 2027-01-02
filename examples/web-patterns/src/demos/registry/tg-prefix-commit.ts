import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-prefix-commit',
  title: 'Telegram #89: Mốc liền mạch',
  desc: 'Việc xong lộn xộn mà tắt máy không mất tin nào',
  order: 189,
  load: () => import('../TgPrefixCommitDemo'),
} satisfies DemoRegistration;
