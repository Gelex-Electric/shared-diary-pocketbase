/**
 * Gọi API hóa đơn điện tử của server (`server/einvoiceApi.ts`) — tạo BILLVAL (link giấy báo CCIS).
 * Khóa BILLVAL chỉ ở server; trình duyệt chỉ gửi token PocketBase của người dùng.
 */
import { pb } from './pocketbase';

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`/api/einvoice/${path}`, {
    ...init,
    headers: { Authorization: pb.authStore.token, ...(init.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.message || `Lỗi máy chủ (HTTP ${res.status})`);
  }
  return res;
}

/** Dựng BILLVAL từ XML đã lưu và ghi vào `einvoice` (server làm hết, không gọi CCIS). */
export async function requestBillval(einvoiceId: string): Promise<string> {
  const res = await call(`${einvoiceId}/billval`, { method: 'POST' });
  return (await res.json()).billval;
}
