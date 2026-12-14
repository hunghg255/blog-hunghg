import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'debug-snapshot-ring',
  title: 'Bộ nhớ snapshot cho debugger time travel',
  desc: 'Đổi sức chứa mà vẫn giữ các snapshot mới nhất, không lộ ô trống, và báo người nghe sau khi đã lưu',
  order: 321,
  load: () => import('../SnapshotRingDemo'),
} satisfies DemoRegistration;
