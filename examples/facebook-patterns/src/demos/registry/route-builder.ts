import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'route-builder',
  title: 'Dựng URL từ mẫu có kiểu',
  desc: 'Đoạn tuỳ chọn, tham số dư thành query, sai kiểu báo lỗi ngay ở client',
  order: 172,
  load: () => import('../RouteBuilderDemo'),
} satisfies DemoRegistration;
