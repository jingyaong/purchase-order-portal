export type Account = {
  displayName: string
  email: string
  role: 'REQUESTER' | 'APPROVER'
}

export type Supplier = {
  id: number
  name: string
}

export type RequestStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED'

export type RequestQuery = {
  decided: boolean
  search: string
  status: RequestStatus | ''
  sort: 'newest' | 'oldest'
  page: number
}

export type RequestPage = {
  items: RequestSummary[]
  page: number
  size: number
  totalItems: number
}

export type RequestSummary = {
  id: number
  supplierId: number
  supplierName: string
  requesterName: string
  status: RequestStatus
  total: string
}

type LineItem = {
  id: number
  description: string
  quantity: number
  unitPrice: string
  lineTotal: string
}

export type RequestDetail = {
  summary: RequestSummary
  justification: string
  items: LineItem[]
  purchaseOrderId: number | null
  history: {
    id: number
    status: RequestStatus
    actor: string
    occurredAt: string
    note: string | null
  }[]
}

export type Decision = 'APPROVE' | 'REJECT'

export type PurchaseOrder = {
  summary: {
    id: number
    orderNumber: string
    requestId: number
    supplierName: string
    requesterName: string
    issuedAt: string
    total: string
  }
  items: LineItem[]
}

type DraftInput = {
  supplierId: number
  justification: string
  items: { description: string; quantity: number; unitPrice: string }[]
}

type CsrfToken = {
  headerName: string
  token: string
}

export async function readSession(signal?: AbortSignal): Promise<Account | null> {
  const response = await fetch('/api/session', { signal })
  if (response.status === 401) return null
  if (!response.ok) throw new Error('Could not load your session.')
  return response.json()
}

export async function readSuppliers(signal?: AbortSignal): Promise<Supplier[]> {
  const response = await fetch('/api/suppliers', { signal })
  if (!response.ok) throw new Error('Could not load suppliers.')
  return response.json()
}

async function writeWithCsrf(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch('/api/csrf')
  if (!response.ok) throw new Error('Could not reach the portal.')
  const { headerName, token }: CsrfToken = await response.json()
  const headers = new Headers(options.headers)
  headers.set(headerName, token)
  return fetch(path, { method: 'POST', ...options, headers })
}

export async function signIn(email: string, password: string): Promise<void> {
  const response = await writeWithCsrf('/api/login', { body: new URLSearchParams({ email, password }) })
  if (response.status === 401) throw new Error('Check your email and password and try again.')
  if (!response.ok) throw new Error('Could not sign in. Try again.')
}

export async function signOut(): Promise<void> {
  const response = await writeWithCsrf('/api/logout')
  if (!response.ok) throw new Error('Could not sign out. Try again.')
}

async function checkedResponse(request: Promise<Response>, fallback: string): Promise<Response> {
  const response = await request.catch((failure: unknown) => {
    if (failure instanceof TypeError) throw new Error(fallback)
    throw failure
  })
  if (response.ok) return response
  if (response.status === 401) throw new Error('Your session expired. Sign in again to continue.')
  const problem = await response.json().catch(() => null)
  throw new Error(typeof problem?.detail === 'string' ? problem.detail : fallback)
}

async function requestResult<T>(request: Promise<Response>, fallback: string): Promise<T> {
  const response = await checkedResponse(request, fallback)
  return response.json().catch(() => { throw new Error(fallback) })
}

export function requestParams(query: RequestQuery): URLSearchParams {
  const params = new URLSearchParams()
  if (query.decided) params.set('decided', 'true')
  if (query.search) params.set('search', query.search)
  if (query.status) params.set('status', query.status)
  if (query.sort !== 'newest') params.set('sort', query.sort)
  if (query.page > 0) params.set('page', String(query.page))
  return params
}

export async function listRequests(signal: AbortSignal, query: RequestQuery): Promise<RequestPage> {
  const params = requestParams(query)
  const path = params.size ? `/api/requests?${params}` : '/api/requests'
  return requestResult(fetch(path, { signal }), 'Could not load requests.')
}

export async function readRequest(id: number, signal: AbortSignal): Promise<RequestDetail> {
  return requestResult(fetch(`/api/requests/${id}`, { signal }), 'Could not open this request.')
}

export async function saveDraft(draft: DraftInput, id?: number): Promise<RequestDetail> {
  const response = writeWithCsrf(id === undefined ? '/api/requests' : `/api/requests/${id}`, {
    method: id === undefined ? 'POST' : 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
  return requestResult(response, 'Could not save your draft.')
}

export async function deleteDraft(id: number): Promise<void> {
  await checkedResponse(writeWithCsrf(`/api/requests/${id}`, { method: 'DELETE' }), 'Could not delete your draft.')
}

export async function submitRequest(id: number): Promise<RequestDetail> {
  return requestResult(writeWithCsrf(`/api/requests/${id}/submit`), 'Could not submit the request.')
}

export async function recordDecision(id: number, decision: Decision, note: string): Promise<RequestDetail> {
  const response = writeWithCsrf(`/api/requests/${id}/decision`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, note }),
  })
  return requestResult(response, 'Could not record the decision.')
}

export async function readPurchaseOrder(id: number, signal: AbortSignal): Promise<PurchaseOrder> {
  return requestResult(fetch(`/api/purchase-orders/${id}`, { signal }), 'Could not open the purchase order.')
}
