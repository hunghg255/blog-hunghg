import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'iso-date-parse',
  title: 'Đọc chuỗi ISO 8601',
  desc: 'Phần lẻ của giây không qua số thực, ngày sai thì báo, thiếu múi thì không đoán',
  order: 295,
  load: () => import('../IsoDateParseDemo'),
} satisfies DemoRegistration;
