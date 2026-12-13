import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'download-queue',
  title: 'Hàng đợi tải video',
  desc: 'Một suất tải cho cả trang, xô ưu tiên làm tròn, tác vụ gấp huỷ tác vụ đang chạy',
  order: 130,
  load: () => import('../DownloadQueueDemo'),
} satisfies DemoRegistration;
