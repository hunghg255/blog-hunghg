import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'debug-history',
  title: 'Tua lại lịch sử gỡ lỗi',
  desc: 'Mỗi thuộc tính một cách ghi, lùi và tiến từng bước',
  order: 254,
  load: () => import('../DebugHistoryDemo'),
} satisfies DemoRegistration;
