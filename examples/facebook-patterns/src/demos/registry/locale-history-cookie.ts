import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'locale-history-cookie',
  title: 'Lịch sử ngôn ngữ trong cookie',
  desc: 'Xoá trùng chỉ khi kề nhau, slice bỏ kết quả, cookie phình tới 4096 byte rồi đứng yên',
  order: 307,
  load: () => import('../LocaleHistoryDemo'),
} satisfies DemoRegistration;
