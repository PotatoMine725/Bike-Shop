export const orderNumberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

export function formatOrderMoney(value: number): string {
  return `${orderNumberFormat.format(value)}đ`
}
