import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'partition-ranges',
  title: 'Cắt chữ giữ range',
  desc: 'Lùi chỗ cắt tới khi không còn range nào bị cắt đôi',
  order: 275,
  load: () => import('../PartitionRangesDemo'),
} satisfies DemoRegistration;
