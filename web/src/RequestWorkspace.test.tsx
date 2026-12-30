import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router'
import type { Decision, PurchaseOrder, RequestDetail, RequestPage, RequestStatus, RequestSummary, Supplier } from './api'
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

// jsdom does not implement the native dialog methods yet.
HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
HTMLDialogElement.prototype.close ??= function () {
  this.open = false
  this.dispatchEvent(new Event('close'))
}

function deleteConfirmation() {
  return within(screen.getByRole('dialog', { name: 'Delete draft #7?' }))
}

function renderWorkspace(role: 'REQUESTER' | 'APPROVER', path = '/requests') {
  window.history.replaceState(null, '', path)
  return render(
    <BrowserRouter>
      <RequestWorkspace role={role} suppliers={role === 'REQUESTER' ? suppliers : []} />
    </BrowserRouter>,
  )
}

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

function respondPage(items: RequestSummary[], page = 0, totalItems = items.length, size = 10) {
  respond({ items, page, size, totalItems } satisfies RequestPage)
}

function provideCsrf() {
  respond({ headerName: 'X-CSRF-TOKEN', token: 'test-token' })
}

it('loads a saved draft directly and returns to the list when opened from a bookmark', async () => {
  respond(draft)
  renderWorkspace('REQUESTER', '/requests/7')
  expect(await screen.findByDisplayValue('Packing sleeves')).toBeTruthy()
  expect(network).toHaveBeenCalledWith('/api/requests/7', expect.anything())

  respondPage([draft.summary])
  fireEvent.click(screen.getByRole('button', { name: 'Back to requests' }))
  await screen.findByRole('heading', { name: 'My requests' })
  expect(location.pathname).toBe('/requests')
})

it('restores the queue, filters and page from a bookmarked URL', async () => {
  respondPage([{ ...draft.summary, status: 'APPROVED' }], 1, 11)
  const search = '?decided=true&search=%237&status=APPROVED&sort=oldest&page=1'
  renderWorkspace('APPROVER', '/requests' + search)
  expect(await screen.findByText('Page 2 of 2')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Decided' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('#7')
  expect(network).toHaveBeenCalledWith('/api/requests' + search, expect.anything())
})

it('redirects an approver away from the new request form', async () => {
  respondPage([])
  renderWorkspace('APPROVER', '/requests/new')
  await screen.findByText('No requests are awaiting a decision.')
  expect(location.pathname).toBe('/requests')
  expect(screen.queryByLabelText('Supplier')).toBeNull()
})

it('opens a bookmarked order and uses its request ID for the return path', async () => {
  let resolveOrder!: (response: Response) => void
  network.mockReturnValueOnce(new Promise(resolve => { resolveOrder = resolve }))
  renderWorkspace('REQUESTER', '/orders/3')
  expect(screen.getByRole('status').textContent).toBe('Loading order…')
  expect(network).toHaveBeenCalledWith('/api/purchase-orders/3', expect.anything())
  resolveOrder(Response.json({
    summary: { id: 3, requestId: 7, orderNumber: 'PO-000007', issuedAt: '2026-12-30T08:15:00Z',
      supplierName: 'Banyan Office Supply', requesterName: 'Amira Tan', total: '39.90' },
    items: draft.items,
  } satisfies PurchaseOrder))
  await screen.findByRole('heading', { name: 'Purchase order PO-000007' })
  respond({ ...submitted, summary: { ...submitted.summary, status: 'APPROVED' }, purchaseOrderId: 3 })
  fireEvent.click(screen.getByRole('button', { name: 'Back to request' }))
  await screen.findByRole('heading', { name: 'Request #7' })
  expect(location.pathname).toBe('/requests/7')
})

it('shows loading and empty states for a requester with no drafts', async () => {
  respondPage([])
  renderWorkspace('REQUESTER')

  expect(screen.getByRole('status').textContent).toBe('Loading requests…')
  expect(await screen.findByText('You haven’t created a purchase request yet.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'New request' })).toBeTruthy()
})

it('lets an approver retry a failed queue load and switch to the decided list', async () => {
  network.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  respondPage([])
  renderWorkspace('APPROVER')

  expect((await screen.findByRole('alert')).textContent).toBe('Could not load requests.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No requests are awaiting a decision.')).toBeTruthy()

  respondPage([])
  fireEvent.click(screen.getByRole('button', { name: 'Decided' }))
  expect(await screen.findByText('No decisions have been recorded yet.')).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests?decided=true', expect.anything())
})

it('combines search, status and sort, returns to page one and clears filters', async () => {
  respondPage([draft.summary], 0, 2, 1)
  renderWorkspace('REQUESTER')
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Previous' })).disabled).toBe(true)
  respondPage([{ ...draft.summary, id: 8 }], 1, 2, 1)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Page 2 of 2')).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests?page=1', expect.anything())
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true)

  respondPage([draft.summary])
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'DRAFT' } })
  expect(await screen.findByText('Request #7')).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests?status=DRAFT', expect.anything())
  respondPage([draft.summary])
  fireEvent.change(screen.getByLabelText('Last updated'), { target: { value: 'oldest' } })
  await screen.findByText('Request #7')
  respondPage([])
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: '  #99 ' } })
  expect(await screen.findByText('No requests match your filters.')).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests?search=%2399&status=DRAFT&sort=oldest', expect.anything())

  respondPage([draft.summary])
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
  expect(await screen.findByText('1–1 of 1 request')).toBeTruthy()
  expect(network).toHaveBeenLastCalledWith('/api/requests', expect.anything())
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('')
})

it('offers only decision statuses in Decided and clears status when returning to the pending queue', async () => {
  respondPage([submitted.summary])
  renderWorkspace('APPROVER')
  await screen.findByText('Request #7')
  expect(screen.queryByLabelText('Status')).toBeNull()
  respondPage([])
  fireEvent.click(screen.getByRole('button', { name: 'Decided' }))
  await screen.findByText('No decisions have been recorded yet.')
  const status = screen.getByLabelText<HTMLSelectElement>('Status')
  expect(Array.from(status.options, option => option.value)).toEqual(['', 'APPROVED', 'REJECTED'])
  respondPage([])
  fireEvent.change(status, { target: { value: 'APPROVED' } })
  await screen.findByText('No requests match your filters.')
  expect(network).toHaveBeenLastCalledWith('/api/requests?decided=true&status=APPROVED', expect.anything())
  respondPage([submitted.summary])
  fireEvent.click(screen.getByRole('button', { name: 'Awaiting decision' }))
  await screen.findByText('Request #7')
  expect(network).toHaveBeenLastCalledWith('/api/requests', expect.anything())
})

it('returns to the previous filtered page after deleting the only draft on the last page', async () => {
  const first = { ...draft.summary, id: 8 }
  respondPage([first], 0, 2, 1)
  renderWorkspace('REQUESTER')
  await screen.findByText('Page 1 of 2')
  respondPage([first], 0, 2, 1)
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'DRAFT' } })
  const next = await screen.findByRole('button', { name: 'Next' })
  respondPage([draft.summary], 1, 2, 1)
  fireEvent.click(next)
  respond(draft)
  fireEvent.click(await screen.findByRole('button', { name: 'Request #7' }))
  const remove = await screen.findByRole('button', { name: 'Delete draft' })
  provideCsrf()
  network.mockResolvedValueOnce(new Response(null, { status: 204 }))
  respondPage([], 1, 1, 1)
  respondPage([first], 0, 1, 1)
  fireEvent.click(remove)
  fireEvent.click(deleteConfirmation().getByRole('button', { name: 'Delete draft' }))
  expect(await screen.findByText('Request #8')).toBeTruthy()
  expect(network.mock.calls.slice(-2).map(([url]) => url)).toEqual([
    '/api/requests?status=DRAFT&page=1', '/api/requests?status=DRAFT',
  ])
})

it('keeps draft input after a failed save and lets the requester submit after saving', async () => {
  respondPage([])
  renderWorkspace('REQUESTER')
  await screen.findByText('You haven’t created a purchase request yet.')
  fireEvent.click(screen.getByRole('button', { name: 'New request' }))
  await screen.findByRole('heading', { name: 'New request' })
  expect(location.pathname).toBe('/requests/new')
  expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull()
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
  expect(location.pathname).toBe('/requests/7')
  expect(screen.getByRole('button', { name: 'Delete draft' })).toBeTruthy()
  expect(screen.getByText('MYR 39.90')).toBeTruthy()

  provideCsrf()
  respond(submitted)
  fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }))
  await screen.findByRole('heading', { name: 'History' })
  expect(screen.getByRole('status').textContent).toBe('Submitted')
  expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull()
})

async function openDraft() {
  respondPage([draft.summary])
  respond(draft)
  renderWorkspace('REQUESTER')
  fireEvent.click(await screen.findByRole('button', { name: 'Request #7' }))
  return screen.findByRole('button', { name: 'Delete draft' })
}

it('cancels deletion without sending a request or losing edits', async () => {
  const button = await openDraft()
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Paper sleeves' } })
  const callsBeforeCancel = network.mock.calls.length
  fireEvent.click(button)
  expect(deleteConfirmation().getByText(/can’t be undone/)).toBeTruthy()
  fireEvent.click(deleteConfirmation().getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByDisplayValue('Paper sleeves')).toBeTruthy()
  expect(network).toHaveBeenCalledTimes(callsBeforeCancel)
})

it('only deletes a confirmed draft once and refreshes the list after an empty 204 response', async () => {
  const button = await openDraft()
  provideCsrf()
  network.mockResolvedValueOnce(new Response(null, { status: 204 }))
  respondPage([])
  fireEvent.click(button)
  const confirm = deleteConfirmation().getByRole('button', { name: 'Delete draft' })
  fireEvent.click(confirm)
  expect(confirm.matches(':disabled')).toBe(true)
  fireEvent.click(confirm)
  expect(button.matches(':disabled')).toBe(true)
  expect(await screen.findByText('You haven’t created a purchase request yet.')).toBeTruthy()
  const deletes = network.mock.calls.filter(([, options]) => options?.method === 'DELETE')
  expect(deletes).toHaveLength(1)
  expect(deletes[0][0]).toBe('/api/requests/7')
  expect(new Headers(deletes[0][1]?.headers).get('X-CSRF-TOKEN')).toBe('test-token')
  expect(network).toHaveBeenLastCalledWith('/api/requests', expect.anything())
})

it('keeps unsaved edits and shows the API error when deletion fails', async () => {
  const button = await openDraft()
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Paper sleeves' } })
  provideCsrf()
  respond({ detail: 'Only draft requests can be changed.' }, 409)
  fireEvent.click(button)
  fireEvent.click(deleteConfirmation().getByRole('button', { name: 'Delete draft' }))
  expect((await deleteConfirmation().findByRole('alert')).textContent).toBe('Only draft requests can be changed.')
  fireEvent.click(deleteConfirmation().getByRole('button', { name: 'Cancel' }))
  expect(screen.getByDisplayValue('Paper sleeves')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Back to requests' }).matches(':disabled')).toBe(false)
  fireEvent.click(button)
  expect(deleteConfirmation().queryByRole('alert')).toBeNull()
})

const decisions: { action: Decision; status: RequestStatus; button: string; note: string; orderId: number | null }[] = [
  { action: 'APPROVE', status: 'APPROVED', button: 'Approve and issue order', note: 'Within budget.', orderId: 3 },
  { action: 'REJECT', status: 'REJECTED', button: 'Reject request', note: 'Please get a second quote.', orderId: null },
]

it.each(decisions)('records $action in history and shows the order when issued', async ({ action, status, button, note, orderId }) => {
  respondPage([submitted.summary])
  respond(submitted)
  renderWorkspace('APPROVER')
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
  expect(await screen.findByRole('heading', { name: 'Purchase order PO-000007' })).toBeTruthy()
  expect(location.pathname).toBe('/orders/3')
  expect(screen.getByRole('rowheader', { name: 'Packing sleeves' })).toBeTruthy()
})
