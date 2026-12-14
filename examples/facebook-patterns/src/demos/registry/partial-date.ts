import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'partial-date',
  title: 'Bộ chọn ngày điền dần có giới hạn',
  desc: 'Kẹp năm, tháng, ngày theo từng tầng và mốc trên của ngày điền dở',
  order: 246,
  load: () => import('../PartialDateDemo'),
} satisfies DemoRegistration;
