import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'expiring-lru',
  title: 'LRU có hạn dùng',
  desc: 'LRU bằng thứ tự chèn của Map, hết hạn kiểu cơ hội thứ hai: một bit mỗi mục, một vòng quét mỗi 15 phút',
  order: 118,
  load: () => import('../ExpiringLruDemo'),
} satisfies DemoRegistration;
