import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'route-parse',
  title: 'Đọc URL theo bảng kiểu',
  desc: 'Khớp mẫu đường dẫn có tham số tuỳ chọn, ép kiểu đệ quy theo tên kiểu',
  order: 251,
  load: () => import('../RouteParseDemo'),
} satisfies DemoRegistration;
