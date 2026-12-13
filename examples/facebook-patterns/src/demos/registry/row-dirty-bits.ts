import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'row-dirty-bits',
  title: 'Dirty bit cho từng hàng danh sách',
  desc: 'So bản cũ và mới để biết hàng nào cần render lại, và bẫy key theo vị trí',
  order: 234,
  load: () => import('../RowDirtyBitsDemo'),
} satisfies DemoRegistration;
