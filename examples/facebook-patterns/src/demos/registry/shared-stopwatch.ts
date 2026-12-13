import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'shared-stopwatch',
  title: 'Đồng hồ dùng chung',
  desc: 'Thời gian xem của nhiều bản hiển thị cùng một nội dung, đếm tham chiếu, bản cuối cùng ghi log',
  order: 131,
  load: () => import('../SharedStopwatchDemo'),
} satisfies DemoRegistration;
