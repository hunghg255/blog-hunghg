import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'spherical-guide',
  title: 'Đường dẫn hướng video 360',
  desc: 'Giữ yên ở mốc rồi xoay mềm 2 giây trước mốc mới, người xem kéo đi thì quay về đường dẫn trong 2 giây',
  order: 153,
  load: () => import('../SphericalGuideDemo'),
} satisfies DemoRegistration;
