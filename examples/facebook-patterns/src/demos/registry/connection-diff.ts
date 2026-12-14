import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'connection-diff',
  title: 'So hai lần chụp danh sách bình luận',
  desc: 'Tìm bình luận mới, bị xoá, bị ẩn và id tạm đổi sang id thật giữa hai lần render',
  order: 243,
  load: () => import('../ConnectionDiffDemo'),
} satisfies DemoRegistration;
