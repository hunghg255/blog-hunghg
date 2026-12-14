import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'rendition-restrictions',
  title: 'Giới hạn HD, UHD và ngưỡng MOS cho danh sách rendition',
  desc: 'Xét cạnh ngắn của khung hình, lùi về theo tiêu chí rõ ràng thay vì phần tử cuối, và không gom về một rendition khi thiếu điểm MOS',
  order: 323,
  load: () => import('../RenditionFiltersDemo'),
} satisfies DemoRegistration;
