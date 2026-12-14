import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'code-use-monitor',
  title: 'Theo dõi nơi còn gọi code cũ',
  desc: 'Chuỗi component, tóm tắt hình dạng dữ liệu, lấy mẫu',
  order: 267,
  load: () => import('../CodeUseMonitorDemo'),
} satisfies DemoRegistration;
