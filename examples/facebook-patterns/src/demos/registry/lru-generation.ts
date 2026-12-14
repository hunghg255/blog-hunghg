import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'lru-generation',
  title: 'LRU xoá theo thế hệ',
  desc: 'Hai nút canh, khoá từ đối số và xoá O(1) bằng số thế hệ',
  order: 258,
  load: () => import('../LruGenerationDemo'),
} satisfies DemoRegistration;
