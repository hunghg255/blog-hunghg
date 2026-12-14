import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'pools',
  title: 'Pool object, canvas và kích thước ảnh',
  desc: 'rAF vẫn chạy khi tab ẩn, canvas dùng lại giữa các lượt phát, cache kích thước ảnh gộp yêu cầu đang chạy',
  order: 139,
  load: () => import('../PoolsDemo'),
} satisfies DemoRegistration;
