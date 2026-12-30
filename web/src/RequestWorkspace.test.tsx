import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Decision, PurchaseOrder, RequestDetail, RequestStatus, Supplier } from './api'
import { RequestWorkspace } from './RequestWorkspace'

const suppliers: Supplier[] = [{ id: 1, name: 'Banyan Office Supply' }]
const draft: RequestDetail = {
  summary: {
    id: 7, supplierId: 1, supplierName: 'Banyan Office Supply', requesterName: 'Amira Tan',
    status: 'DRAFT', total: '39.90',
  },
  justification: 'Workshop materials',
  items: [{ id: 1, description: 'Packing sleeves', quantity: 2, unitPrice: '19.95', lineTotal: '39.90' }],
  purchaseOrderId: null,
  history: [],
}
const submitted: RequestDetail = {
  ...draft,
  summary: { ...draft.summary, status: 'SUBMITTED' },
  history: [{ id: 1, status: 'SUBMITTED', actor: 'Amira Tan', occurredAt: '2026-12-30T08:00:00Z', note: null }],
}

const network = vi.fn<typeof fetch>()

beforeEach(() => {
  network.mockReset()
  vi.stubGlobal('fetch', network)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function respond(body: unknown, status = 200) {
  network.mockResolvedValueOnce(Response.json(body, { status }))
}

function provideCsrf() {
  respond({ headerName: 'X-CSRF-TOKEN', token: 'test-token' })
}

it('shows loading and empty states for a requester with no drafts', async () => {
  respond([])
  render(<RequestWorkspace role="REQUESTER" suppliers={suppliers} />)

  expect(screen.getByRole('status').textContent).toBe('Loading requests…')
  expect(await screen.findByText('You haven’t created a purchase request yet.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'New request' })).toBeTruthy()
})

it('lets an approver retry a failed queue load and switch to the decided list', async () => {
  network.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  respond([])
  render(<RequestWorkspace role="APPROVER" suppliers={[]} />)

  expect((await screen.findByRole('alert')).textContent).toBe('Could not load requests.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No requests are awaiting a decision.')).toBeTruthy()

  respond([])
  fireEvent.click(screen.getByRole('button', { name: 'Decided' }))
  expect(await screen.findByText('No decisions have been recorded yet.')).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests?decided=true', expect.anything())
})

it('keeps draft input after a failed save and lets the requester submit after saving', async () => {
  respond([])
  render(<RequestWorkspace role="REQUESTER" suppliers={suppliers} />)
  await screen.findByText('You haven’t created a purchase request yet.')
  fireEvent.click(screen.getByRole('button', { name: 'New request' }))
  fireEvent.change(screen.getByLabelText('Supplier'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add line item' }))
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Packing sleeves' } })
  const quantity = screen.getByLabelText<HTMLInputElement>('Quantity')
  fireEvent.change(quantity, { target: { value: '0' } })
  expect(quantity.checkValidity()).toBe(false)
  fireEvent.change(quantity, { target: { value: '2' } })
  fireEvent.change(screen.getByLabelText('Unit price (MYR)'), { target: { value: '19.95' } })

  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Submit for approval' }).disabled).toBe(true)
  provideCsrf()
  respond({ detail: 'The draft could not be saved. Try again.' }, 503)
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  expect((await screen.findByRole('alert')).textContent).toBe('The draft could not be saved. Try again.')
  expect(screen.getByDisplayValue('Packing sleeves')).toBeTruthy()

  provideCsrf()
  respond(draft, 201)
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(await screen.findByText('Draft saved.')).toBeTruthy()
  expect(screen.getByText('MYR 39.90')).toBeTruthy()

  provideCsrf()
  respond(submitted)
  fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }))
  await screen.findByRole('heading', { name: 'History' })
  expect(screen.getByRole('status').textContent).toBe('Submitted')
})

const decisions: { action: Decision; status: RequestStatus; button: string; note: string; orderId: number | null }[] = [
  { action: 'APPROVE', status: 'APPROVED', button: 'Approve and issue order', note: 'Within budget.', orderId: 3 },
  { action: 'REJECT', status: 'REJECTED', button: 'Reject request', note: 'Please get a second quote.', orderId: null },
]

it.each(decisions)('records $action in history and shows the order when issued', async ({ action, status, button, note, orderId }) => {
  respond([submitted.summary])
  respond(submitted)
  render(<RequestWorkspace role="APPROVER" suppliers={[]} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Request #7' }))

  const decisionButton = await screen.findByRole<HTMLButtonElement>('button', { name: button })
  expect(decisionButton.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Decision note'), { target: { value: note } })
  expect(decisionButton.disabled).toBe(false)

  provideCsrf()
  respond({
    ...submitted,
    summary: { ...submitted.summary, status },
    purchaseOrderId: orderId,
    history: [...submitted.history, { id: 2, status, actor: 'Daniel Lim', occurredAt: '2026-12-30T08:15:00Z', note }],
  } satisfies RequestDetail)
  fireEvent.click(decisionButton)
  expect(await screen.findByText(note)).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests/7/decision', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ decision: action, note }),
  }))
  expect(screen.queryByRole('button', { name: button })).toBeNull()

  if (orderId === null) {
    expect(screen.queryByRole('button', { name: 'View purchase order' })).toBeNull()
    return
  }
  respond({
    summary: { id: orderId, requestId: 7, orderNumber: 'PO-000007', issuedAt: '2026-12-30T08:15:00Z',
      supplierName: 'Banyan Office Supply', requesterName: 'Amira Tan', total: '39.90' },
    items: draft.items,
  } satisfies PurchaseOrder)
  fireEvent.click(screen.getByRole('button', { name: 'View purchase order' }))
  expect(screen.getByRole('status').textContent).toBe('Loading order…')
  expect(await screen.findByRole('heading', { name: 'Purchase order PO-000007' })).toBeTruthy()
  expect(screen.getByRole('rowheader', { name: 'Packing sleeves' })).toBeTruthy()
})
