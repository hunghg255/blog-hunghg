import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'flex-columns',
  title: 'Chia cột bảng theo flexGrow',
  desc: 'Nồi còn lại cho tổng khớp từng pixel, và phần dư của nhóm cột bị mất',
  order: 232,
  load: () => import('../FlexColumnsDemo'),
} satisfies DemoRegistration;
