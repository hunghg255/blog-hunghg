import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'commerce-string-checks',
  title: 'Kiểm link, email và số trong form bán hàng',
  desc: 'Regex từ chối link có %20 và tên miền tiếng Việt nhưng nhận a..b.com; thay bằng new URL, kiểm từng nhãn và punycode',
  order: 324,
  load: () => import('../CommerceStringsDemo'),
} satisfies DemoRegistration;
