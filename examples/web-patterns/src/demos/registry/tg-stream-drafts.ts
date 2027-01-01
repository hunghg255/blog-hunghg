import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-stream-drafts',
  title: 'Telegram #37: AI đang viết dở thì tin thật tới',
  desc: 'Bong bóng AI trở thành tin thật',
  order: 137,
  load: () => import('../TgStreamDraftsDemo'),
} satisfies DemoRegistration;
