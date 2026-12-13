import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'list-duration',
  title: 'Danh sách và thời lượng',
  desc: '"Lan, Minh và Hoa" ghép từ các mẫu dịch được; nhãn "2:05" và vì sao 125.04 giây thành "2:05.040000000000006"',
  order: 137,
  load: () => import('../ListDurationDemo'),
} satisfies DemoRegistration;
