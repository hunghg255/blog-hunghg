import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'compact-number',
  title: 'Rút gọn số 1,2K',
  desc: 'Mẫu theo bậc, phát hiện tràn khi làm tròn (999.950 → 1 triệu), lỗi toFixed với 1,15',
  order: 124,
  load: () => import('../CompactNumberDemo'),
} satisfies DemoRegistration;
