import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'location-spec-equal',
  title: 'So hai vùng nhắm quảng cáo',
  desc: 'So như tập hợp, ghim theo khoảng cách, đơn vị mặc định',
  order: 294,
  load: () => import('../LocationSpecDemo'),
} satisfies DemoRegistration;
