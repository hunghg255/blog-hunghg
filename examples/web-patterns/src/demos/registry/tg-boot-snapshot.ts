import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-boot-snapshot',
  title: 'Telegram #30: Hiện giao diện trước khi JavaScript kịp tải',
  desc: 'Bản chụp giao diện hiện trước khi JS tải xong',
  order: 130,
  load: () => import('../TgBootSnapshotDemo'),
} satisfies DemoRegistration;
