import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'date-range-presets',
  title: 'Khoảng ngày có preset và so sánh',
  desc: 'Nửa mở, preset lưu bằng tên, kỳ trước và tháng trước không ra khoảng rỗng',
  order: 192,
  load: () => import('../DateRangePresetsDemo'),
} satisfies DemoRegistration;
