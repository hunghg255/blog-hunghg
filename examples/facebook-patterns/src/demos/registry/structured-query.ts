import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'structured-query',
  title: 'Câu tìm kiếm có cấu trúc',
  desc: 'Dãy mảnh chữ và thực thể, kiểu phân tầng, trim, pad, khoá cache',
  order: 213,
  load: () => import('../StructuredQueryDemo'),
} satisfies DemoRegistration;
