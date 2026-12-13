import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'time-slice',
  title: 'Ngữ cảnh cho callback bất đồng bộ',
  desc: 'Biết callback trong setTimeout, promise sinh ra từ cú click nào, observer trước và sau',
  order: 179,
  load: () => import('../TimeSliceDemo'),
} satisfies DemoRegistration;
