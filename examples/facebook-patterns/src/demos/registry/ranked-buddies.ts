import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'ranked-buddies',
  title: 'Danh sách bạn xếp hạng sẵn',
  desc: 'Giữ thứ hạng khi trạng thái còn khớp, thanh bên, ô tìm kiếm xen kẽ',
  order: 216,
  load: () => import('../RankedBuddiesDemo'),
} satisfies DemoRegistration;
