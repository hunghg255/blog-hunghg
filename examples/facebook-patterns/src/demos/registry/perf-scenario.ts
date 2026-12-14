import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'perf-scenario',
  title: 'Đo thao tác theo kịch bản',
  desc: 'Action nào kết thúc thành công, bỏ dở, lỗi; hết giờ; lấy mẫu lúc bắt đầu; chặn action mở tự bỏ dở chính nó',
  order: 166,
  load: () => import('../PerfScenarioDemo'),
} satisfies DemoRegistration;
