import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'photo-fit',
  title: 'Khung xem ảnh và chọn bản ảnh vừa đủ',
  desc: 'Sân khấu theo khung nhìn, thu vừa khít không phóng to, chọn bản nhỏ nhất đủ nét theo DPR',
  order: 211,
  load: () => import('../PhotoFitDemo'),
} satisfies DemoRegistration;
