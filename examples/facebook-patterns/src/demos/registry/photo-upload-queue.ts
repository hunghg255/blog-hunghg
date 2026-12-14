import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'photo-upload-queue',
  title: 'Hàng đợi tải ảnh có thu nhỏ và thử lại',
  desc: 'Thu nhỏ trong lượt của hàng đợi, thử lại chen lên đầu, huỷ muộn mà ảnh vẫn lên máy chủ',
  order: 169,
  load: () => import('../PhotoUploadQueueDemo'),
} satisfies DemoRegistration;
