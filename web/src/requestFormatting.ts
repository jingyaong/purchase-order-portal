import type { RequestStatus } from './api'

export const statusLabels: Record<RequestStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
}

const integerFormat = new Intl.NumberFormat('en-MY')
const dateFormat = new Intl.DateTimeFormat('en-MY', { dateStyle: 'medium', timeStyle: 'short' })

export function formatMyr(amount: string): string {
  const [whole, cents = ''] = amount.split('.')
  return `MYR ${integerFormat.format(BigInt(whole))}.${cents.padEnd(2, '0')}`
}

export function formatDateTime(value: string): string {
  return dateFormat.format(new Date(value))
}
