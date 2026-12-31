/**
 * Link giấy báo tiền điện (PDF) trên CCIS — trình duyệt mở thẳng, không qua server (user chốt 31/12/2026):
 * chứng chỉ CCIS hết hạn 30/12/2026 thì server không nối được, còn trình duyệt vẫn cho người dùng đi tiếp.
 * Dùng IP Internet vì có máy không vào được bằng tên miền `muabandien.gelex-electric.com`; IP lệch tên trên
 * chứng chỉ nên máy không có Kaspersky sẽ thấy cảnh báo. IT sửa xong tên miền thì đổi `CCIS_ORIGIN`.
 */
const CCIS_ORIGIN = 'https://1.55.17.129';

export const ccisNotiUrl = (billval: string) =>
  `${CCIS_ORIGIN}/ReportViewer/BillViewer.aspx?viewType=NOTI&BILLVAL=${encodeURIComponent(billval)}`;
