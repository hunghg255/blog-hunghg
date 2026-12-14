import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'funnel-audit',
  title: 'Tự đo tỉ lệ mất log',
  desc: 'Đếm bắt đầu, kết thúc, huỷ trong localStorage theo cửa sổ 30 phút, và số thứ tự để máy chủ thấy sự kiện rơi',
  order: 167,
  load: () => import('../FunnelAuditDemo'),
} satisfies DemoRegistration;
