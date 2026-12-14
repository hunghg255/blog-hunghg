import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'cors-request-once',
  title: 'Request khác origin, callback đúng một lần',
  desc: 'Chặn ".." bằng chuỗi con, chỉ 200 là thành công, và hai cờ riêng làm callback chạy hai lần',
  order: 308,
  load: () => import('../CorsRequestDemo'),
} satisfies DemoRegistration;
