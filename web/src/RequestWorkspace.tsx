import { useEffect, useState } from 'react'
import { listRequests, readRequest } from './api'
import type { Account, RequestDetail, RequestSummary, Supplier } from './api'
import { DraftEditor } from './DraftEditor'
import { RequestReview, RequestStatus } from './RequestReview'
import { formatMyr } from './requestFormatting'

type Selection = { id?: number }

export function RequestWorkspace({ role, suppliers }: { role: Account['role']; suppliers: Supplier[] }) {
  const [selection, setSelection] = useState<Selection | null>(null)
  const [decided, setDecided] = useState(false)
  const approver = role === 'APPROVER'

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
          <button className="button outline" aria-pressed={!decided} onClick={() => setDecided(false)}>Awaiting decision</button>
          <button className="button outline" aria-pressed={decided} onClick={() => setDecided(true)}>Decided</button>
        </div>
      )}
      {!approver && suppliers.length === 0 && <p className="muted">A supplier is required to start a new request.</p>}
      <RequestList key={String(decided)} approver={approver} decided={decided} onOpen={id => setSelection({ id })} />
    </section>
  )
}

function RequestList({ approver, decided, onOpen }: { approver: boolean; decided: boolean; onOpen: (id: number) => void }) {
  const [requests, setRequests] = useState<RequestSummary[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listRequests(controller.signal, decided).then(setRequests).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [attempt, decided])

  if (error) {
    return (
      <div className="panel">
        <p className="error" role="alert">{error}</p>
        <button className="button outline" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>
      </div>
    )
  }
  if (requests === null) return <p role="status">Loading requests…</p>
  if (requests.length === 0) {
    const emptyMessage = approver
      ? (decided ? 'No decisions have been recorded yet.' : 'No requests are awaiting a decision.')
      : 'You haven’t created a purchase request yet.'
    return <p className="panel empty-message">{emptyMessage}</p>
  }

  return (
    <div className="table-panel">
      <table className="request-table">
        <thead><tr>
          <th scope="col">Request</th>
          {approver && <th scope="col">Requester</th>}
          <th scope="col">Supplier</th><th scope="col">Status</th><th scope="col">Total</th>
        </tr></thead>
        <tbody>
          {requests.map(request => (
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
