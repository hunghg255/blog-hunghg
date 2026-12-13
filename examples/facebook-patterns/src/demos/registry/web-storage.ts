import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'web-storage',
  title: 'Lấy localStorage cho chắc',
  desc: 'Chờ đồng ý cookie, thử ghi trước khi dùng, nhớ kết quả theo đọc và ghi, log ai chiếm chỗ khi đầy và gỡ key trùng tên method',
  order: 157,
  load: () => import('../WebStorageDemo'),
} satisfies DemoRegistration;
