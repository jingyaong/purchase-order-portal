import { useEffect, useState } from 'react'
import { listRequests, readRequest } from './api'
import type { Account, RequestDetail, RequestPage, RequestQuery, RequestStatus as Status, Supplier } from './api'
import { DraftEditor } from './DraftEditor'
import { RequestReview, RequestStatus } from './RequestReview'
import { formatMyr, statusLabels } from './requestFormatting'

type Selection = { id?: number }
const initialQuery: RequestQuery = { decided: false, search: '', status: '', sort: 'newest', page: 0 }

type ListProps = {
  approver: boolean
  query: RequestQuery
  onChange: (query: RequestQuery) => void
}

export function RequestWorkspace({ role, suppliers }: { role: Account['role']; suppliers: Supplier[] }) {
  const [selection, setSelection] = useState<Selection | null>(null)
  const [query, setQuery] = useState(initialQuery)
  const approver = role === 'APPROVER'

  function switchQueue(decided: boolean) {
    setQuery({ ...query, decided, status: '', page: 0 })
  }

  if (selection) {
    return <RequestScreen key={selection.id ?? 'new'} id={selection.id} approver={approver}
      suppliers={suppliers} onBack={() => setSelection(null)} />
  }

  return (
    <section aria-labelledby="requests-title">
      <div className="request-heading">
        <h1 id="requests-title">{approver ? 'Approval queue' : 'My requests'}</h1>
        {!approver && suppliers.length > 0 && <button className="button primary" onClick={() => setSelection({})}>New request</button>}
      </div>
      {approver && (
        <div className="queue-filters" role="group" aria-label="Filter requests">
          <button className="button outline" aria-pressed={!query.decided} onClick={() => switchQueue(false)}>Awaiting decision</button>
          <button className="button outline" aria-pressed={query.decided} onClick={() => switchQueue(true)}>Decided</button>
        </div>
      )}
      {!approver && suppliers.length === 0 && <p className="muted">A supplier is required to start a new request.</p>}
      <RequestFilters approver={approver} query={query} onChange={setQuery} />
      <RequestList key={JSON.stringify(query)} approver={approver} query={query} onChange={setQuery}
        onOpen={id => setSelection({ id })} />
    </section>
  )
}

function RequestFilters({ approver, query, onChange }: ListProps) {
  const [search, setSearch] = useState(query.search)
  const statuses: Status[] = approver ? ['APPROVED', 'REJECTED'] : ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']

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
      <div className="field search-field">
        <label htmlFor="search">Search requests</label>
        <input id="search" type="search" placeholder="Request # or supplier" value={search}
          onChange={event => setSearch(event.target.value)} />
      </div>
      {(!approver || query.decided) && (
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" value={query.status}
            onChange={event => onChange({ ...query, status: event.target.value as RequestQuery['status'], page: 0 })}>
            <option value="">All statuses</option>
            {statuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="sort">Last updated</label>
        <select id="sort" value={query.sort}
          onChange={event => onChange({ ...query, sort: event.target.value as RequestQuery['sort'], page: 0 })}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>
      <button className="link-button" onClick={reset}>Reset filters</button>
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
      return <p role="status" className="panel empty-message">No requests match your filters.</p>
    }
    const emptyMessage = approver
      ? (query.decided ? 'No decisions have been recorded yet.' : 'No requests are awaiting a decision.')
      : 'You haven’t created a purchase request yet.'
    return <p className="panel empty-message">{emptyMessage}</p>
  }

  const totalPages = Math.ceil(totalItems / size)
  return (
    <div className="table-panel">
      <div className="table-scroll">
        <table className="request-table">
          <thead><tr>
            <th scope="col">Request</th>
            {approver && <th scope="col">Requester</th>}
            <th scope="col">Supplier</th><th scope="col">Status</th><th scope="col">Total</th>
          </tr></thead>
          <tbody>
            {items.map(request => (
              <tr key={request.id}>
                <th scope="row"><button className="link-button" onClick={() => onOpen(request.id)}>Request #{request.id}</button></th>
                {approver && <td>{request.requesterName}</td>}
                <td>{request.supplierName}</td>
                <td><RequestStatus status={request.status} /></td>
                <td className="money">{formatMyr(request.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav className="pagination" aria-label="Request pages">
        <span className="muted" aria-live="polite">
          {page * size + 1}–{page * size + items.length} of {totalItems} {totalItems === 1 ? 'request' : 'requests'}
        </span>
        {totalPages > 1 && (
          <div>
            <button className="button outline" disabled={page === 0}
              onClick={() => onChange({ ...query, page: page - 1 })}>Previous</button>
            <span>Page {page + 1} of {totalPages}</span>
            <button className="button outline" disabled={page + 1 >= totalPages}
              onClick={() => onChange({ ...query, page: page + 1 })}>Next</button>
          </div>
        )}
      </nav>
    </div>
  )
}

function RequestScreen({ id, approver, suppliers, onBack }: { id?: number; approver: boolean; suppliers: Supplier[]; onBack: () => void }) {
  const [request, setRequest] = useState<RequestDetail | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (id === undefined) return
    const controller = new AbortController()
    readRequest(id, controller.signal).then(setRequest).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [id, attempt])

  if (id !== undefined && request === null) {
    return (
      <section>
        <button className="link-button back-button" onClick={onBack}>Back to requests</button>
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

  return <DraftEditor request={request} suppliers={suppliers} onBack={onBack} onSaved={setRequest} />
}
