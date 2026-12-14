import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'search-metrics',
  title: 'Đo một phiên tìm kiếm',
  desc: 'Query cuối chưa xoá lùi, lịch sử giới hạn theo ký tự, ghép id request theo tiền tố',
  order: 181,
  load: () => import('../SearchMetricsDemo'),
} satisfies DemoRegistration;
