import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'soft-navigation',
  title: 'Chuyển trang mềm mà không mang timer theo',
  desc: 'Sổ timer của trang, huỷ khi chuyển, tải cứng sau N lần hoặc khi máy chủ đổi phiên bản, đo thời gian bỏ phí',
  order: 165,
  load: () => import('../SoftNavigationDemo'),
} satisfies DemoRegistration;
