import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'fbt-result-string',
  title: 'Kết quả dịch giả làm chuỗi',
  desc: 'Báo khi code viết hoa, cắt, nối chữ đã dịch; length, contains và dấu +',
  order: 304,
  load: () => import('../FbtResultDemo'),
} satisfies DemoRegistration;
