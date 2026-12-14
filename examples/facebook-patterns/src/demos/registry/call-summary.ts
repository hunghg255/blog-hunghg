import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'call-summary',
  title: 'Tóm tắt cuộc gọi qua lần tải lại',
  desc: 'Mốc ghi lần đầu, thời gian gọi cộng dồn, kho localStorage có thử lại và bản mồ côi',
  order: 249,
  load: () => import('../CallSummaryDemo'),
} satisfies DemoRegistration;
