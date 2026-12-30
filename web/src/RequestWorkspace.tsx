import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  ArrowDownUp, ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, FileText, Inbox,
  ListFilter, Plus, RotateCcw, Search, SearchX,
} from 'lucide-react'
import { listRequests, readRequest, requestParams } from './api'
import type { Account, RequestDetail, RequestPage, RequestQuery, RequestStatus as Status, Supplier } from './api'
import { DraftEditor } from './DraftEditor'
import { PurchaseOrderView, RequestReview, RequestStatus } from './RequestReview'
import { formatMyr, statusLabels } from './requestFormatting'

const initialQuery: RequestQuery = { decided: false, search: '', status: '', sort: 'newest', page: 0 }
const requesterStatuses: Status[] = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']
const decidedStatuses: Status[] = ['APPROVED', 'REJECTED']

function readQuery(params: URLSearchParams, approver: boolean): RequestQuery {
  const decided = approver && params.get('decided') === 'true'
  const statuses = approver ? decidedStatuses : requesterStatuses
  const page = Number(params.get('page'))
  return {
    decided,
    search: params.get('search')?.trim() ?? '',
    status: approver && !decided ? '' : statuses.find(status => status === params.get('status')) ?? '',
    sort: params.get('sort') === 'oldest' ? 'oldest' : 'newest',
    page: Number.isInteger(page) && page > 0 && page <= 2147483647 ? page : 0,
  }
}

type ListProps = {
  approver: boolean
  query: RequestQuery
  onChange: (query: RequestQuery) => void
}

export function RequestWorkspace({ role, suppliers }: { role: Account['role']; suppliers: Supplier[] }) {
  const approver = role === 'APPROVER'
  const canCreate = !approver && suppliers.length > 0
  return (
    <Routes>
      <Route path="/requests" element={<RequestDashboard approver={approver} canCreate={canCreate} />} />
      <Route path="/requests/:id" element={<RequestRoute approver={approver} suppliers={suppliers} />} />
      <Route path="/orders/:id" element={<OrderRoute />} />
      <Route path="*" element={<Navigate to="/requests" replace />} />
    </Routes>
  )
}

function validId(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
}

function OrderRoute() {
  const { id = '' } = useParams()
  if (!validId(id)) return <Navigate to="/requests" replace />
  return <PurchaseOrderView key={id} id={Number(id)} />
}

function RequestRoute({ approver, suppliers }: { approver: boolean; suppliers: Supplier[] }) {
  const { id = '' } = useParams()
  const isNew = id === 'new' && !approver && suppliers.length > 0
  if (!isNew && !validId(id)) return <Navigate to="/requests" replace />
  return <RequestScreen id={isNew ? undefined : Number(id)} approver={approver} suppliers={suppliers} />
}

function RequestDashboard({ approver, canCreate }: { approver: boolean; canCreate: boolean }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const query = useMemo(() => readQuery(params, approver), [params, approver])
  const setQuery = useCallback((next: RequestQuery) => {
    setParams(requestParams(next), { replace: true })
  }, [setParams])

  function openRequest(id: number | 'new') {
    navigate(`/requests/${id}`, { state: { fromList: true } })
  }

  function switchQueue(decided: boolean) {
    setQuery({ ...query, decided, status: '', page: 0 })
  }

  return (
    <section aria-labelledby="requests-title">
      <div className="request-heading">
        <div>
          <h1 id="requests-title">{approver ? 'Approval queue' : 'My requests'}</h1>
          <p className="muted">{approver
            ? 'Review submitted purchases and track your decisions.'
            : 'Manage drafts and track your purchase requests.'}</p>
        </div>
        {canCreate && (
          <button className="button primary" onClick={() => openRequest('new')}><Plus />New request</button>
        )}
      </div>
      {approver && (
        <div className="queue-filters" role="group" aria-label="Filter requests">
          <button className="button outline" aria-pressed={!query.decided} onClick={() => switchQueue(false)}>Awaiting decision</button>
          <button className="button outline" aria-pressed={query.decided} onClick={() => switchQueue(true)}>Decided</button>
        </div>
      )}
      {!approver && !canCreate && <p className="muted">A supplier is required to start a new request.</p>}
      <div className="panel list-panel">
        <RequestFilters approver={approver} query={query} onChange={setQuery} />
        <RequestList key={JSON.stringify(query)} approver={approver} query={query} onChange={setQuery}
          onOpen={openRequest} />
      </div>
    </section>
  )
}

function RequestFilters({ approver, query, onChange }: ListProps) {
  const [search, setSearch] = useState(query.search)
  const statuses = approver ? decidedStatuses : requesterStatuses

  useEffect(() => {
    if (search.trim() === query.search) return
    const timeout = window.setTimeout(() => onChange({ ...query, search: search.trim(), page: 0 }), 300)
    return () => window.clearTimeout(timeout)
  }, [search, query, onChange])

  function reset() {
    setSearch('')
    onChange({ ...initialQuery, decided: query.decided })
  }

  return (
    <div className="request-filters" role="search" aria-label="Find requests">
      <div className="input-wrap search-field">
        <Search />
        <input aria-label="Search requests" type="search" placeholder="Request # or supplier" value={search}
          onChange={event => setSearch(event.target.value)} />
      </div>
      {(!approver || query.decided) && (
        <div className="input-wrap">
          <ListFilter />
          <select aria-label="Status" value={query.status}
            onChange={event => onChange({ ...query, status: event.target.value as RequestQuery['status'], page: 0 })}>
            <option value="">All statuses</option>
            {statuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
          </select>
          <ChevronDown />
        </div>
      )}
      <div className="input-wrap">
        <ArrowDownUp />
        <select aria-label="Last updated" value={query.sort}
          onChange={event => onChange({ ...query, sort: event.target.value as RequestQuery['sort'], page: 0 })}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <ChevronDown />
      </div>
      <button className="link-button reset" onClick={reset}
        disabled={!search && !query.status && query.sort === initialQuery.sort && query.page === 0}>
        <RotateCcw />Reset filters
      </button>
    </div>
  )
}

function RequestList({ approver, query, onChange, onOpen }: ListProps & { onOpen: (id: number) => void }) {
  const [result, setResult] = useState<RequestPage | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listRequests(controller.signal, query).then(page => {
      if (controller.signal.aborted) return
      // A deletion or decision can remove the last row on the current page.
      const lastPage = Math.max(0, Math.ceil(page.totalItems / page.size) - 1)
      if (page.page > lastPage) {
        onChange({ ...query, page: lastPage })
        return
      }
      setResult(page)
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [attempt, query, onChange])

  if (error) {
    return (
      <div className="panel">
        <p className="error" role="alert">{error}</p>
        <button className="button outline" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>
      </div>
    )
  }
  if (result === null) return <p role="status">Loading requests…</p>
  const { items, page, size, totalItems } = result
  if (items.length === 0) {
    if (query.search || query.status) {
      return <p role="status" className="empty-message"><SearchX />No requests match your filters.</p>
    }
    const emptyMessage = approver
      ? (query.decided ? 'No decisions have been recorded yet.' : 'No requests are awaiting a decision.')
      : 'You haven’t created a purchase request yet.'
    return <p className="empty-message"><Inbox />{emptyMessage}</p>
  }

  const totalPages = Math.ceil(totalItems / size)
  return (
    <div className="table-panel">
      <div className="table-scroll">
        <table className="request-table requests">
          <thead><tr>
            <th scope="col">Request</th>
            {approver && <th scope="col">Requester</th>}
            <th scope="col">Supplier</th><th scope="col">Status</th><th className="amount" scope="col">Total</th>
            <th aria-label="Open request" />
          </tr></thead>
          <tbody>
            {items.map(request => (
              <tr key={request.id}>
                <th scope="row">
                  <button className="open-request" onClick={() => onOpen(request.id)}>
                    <FileText />Request #{request.id}
                  </button>
                </th>
                {approver && <td className="requester">{request.requesterName}</td>}
                <td className="supplier">{request.supplierName}</td>
                <td className="state"><RequestStatus status={request.status} /></td>
                <td className="money amount">{formatMyr(request.total)}</td>
                <td className="row-arrow"><ChevronRight /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav className="pagination" aria-label="Request pages">
        <span className="muted" aria-live="polite">
          {page * size + 1}–{page * size + items.length} of {totalItems} {totalItems === 1 ? 'request' : 'requests'}
        </span>
        <div>
          <button className="button outline" aria-label="Previous" disabled={page === 0}
            onClick={() => onChange({ ...query, page: page - 1 })}><ChevronLeft /></button>
          <span>Page {page + 1} of {totalPages}</span>
          <button className="button outline" aria-label="Next" disabled={page + 1 >= totalPages}
            onClick={() => onChange({ ...query, page: page + 1 })}><ChevronRight /></button>
        </div>
      </nav>
    </div>
  )
}

function RequestScreen({ id, approver, suppliers }: { id?: number; approver: boolean; suppliers: Supplier[] }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [request, setRequest] = useState<RequestDetail | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  function onBack() {
    if (state?.fromList) navigate(-1)
    else navigate('/requests', { replace: true })
  }

  function onSaved(updated: RequestDetail) {
    setRequest(updated)
    if (id === undefined) navigate(`/requests/${updated.summary.id}`, { replace: true, state })
  }

  useEffect(() => {
    if (id === undefined || request?.summary.id === id) return
    setError('')
    const controller = new AbortController()
    readRequest(id, controller.signal).then(detail => {
      if (!controller.signal.aborted) setRequest(detail)
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [id, attempt, request?.summary.id])

  if (id !== undefined && request?.summary.id !== id) {
    return (
      <section>
        <button className="link-button back-button" onClick={onBack}><ArrowLeft />Back to requests</button>
        {error ? (
          <div className="panel">
            <p className="error" role="alert">{error}</p>
            <button className="button outline" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>
          </div>
        ) : <p role="status">Loading request…</p>}
      </section>
    )
  }

  if (request && request.summary.status !== 'DRAFT') {
    return <RequestReview request={request} canDecide={approver && request.summary.status === 'SUBMITTED'}
      onBack={onBack} onDecision={setRequest} onReload={() => { setRequest(null); setAttempt(attempt + 1) }} />
  }

  return <DraftEditor request={request} suppliers={suppliers} onBack={onBack} onSaved={onSaved} />
}
