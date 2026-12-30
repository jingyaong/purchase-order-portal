import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ArrowLeft, Check, FileCheck2, Printer, X } from 'lucide-react'
import { readPurchaseOrder, recordDecision } from './api'
import type { Decision, PurchaseOrder, RequestDetail, RequestStatus as StatusValue } from './api'
import { formatDateTime, formatMyr, statusLabels } from './requestFormatting'

type ReviewProps = {
  request: RequestDetail
  canDecide: boolean
  onBack: () => void
  onDecision: (request: RequestDetail) => void
  onReload: () => void
}

export function RequestStatus({ status }: { status: StatusValue }) {
  return <span className={`request-status ${status.toLowerCase()}`}>{statusLabels[status]}</span>
}

export function RequestReview({ request, canDecide, onBack, onDecision, onReload }: ReviewProps) {
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<Decision | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const { summary, items, history, purchaseOrderId } = request
  const hasOrder = typeof purchaseOrderId === 'number'
  const submittedAt = history.find(event => event.status === 'SUBMITTED')?.occurredAt

  async function decide(decision: Decision) {
    setPending(decision)
    setError('')
    try {
      onDecision(await recordDecision(summary.id, decision, note))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not record the decision.')
    } finally {
      setPending(null)
    }
  }

  return (
    <section aria-labelledby="detail-title">
      <button className="link-button back-button" onClick={onBack} disabled={pending !== null}><ArrowLeft />Back to requests</button>
      <div className="request-heading">
        <h1 id="detail-title">Request #{summary.id}</h1>
        <span role="status"><RequestStatus status={summary.status} /></span>
        {hasOrder && (
          <button className="button primary" onClick={() => navigate(`/orders/${purchaseOrderId}`, { state: { fromRequest: summary.id } })}>
            <FileCheck2 />View purchase order
          </button>
        )}
      </div>
      <div className="detail-grid">
        <div className="stack">
          <dl className="panel request-facts">
            <div><dt>Supplier</dt><dd>{summary.supplierName}</dd></div>
            <div><dt>Request total</dt><dd className="money">{formatMyr(summary.total)}</dd></div>
            <div><dt>Requester</dt><dd>{summary.requesterName}</dd></div>
            {submittedAt && (
              <div><dt>Submitted on</dt><dd><time dateTime={submittedAt}>{formatDateTime(submittedAt)}</time></dd></div>
            )}
            {request.justification && <div className="request-justification"><dt>Justification</dt><dd>{request.justification}</dd></div>}
          </dl>
          <section className="panel items-panel">
            <h2>Line items</h2>
            <LineItemsTable items={items} />
          </section>
        </div>
        <aside className="stack">
          {canDecide && (
            <section className="panel decision-panel" aria-labelledby="decision-title">
              <h2 id="decision-title">Record a decision</h2>
              <div className="field">
                <label htmlFor="decision-note">Decision note</label>
                <textarea id="decision-note" placeholder="Explain your decision" rows={3} value={note} disabled={pending !== null} required
                  onChange={event => setNote(event.target.value)} />
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="request-actions">
                {error && <button className="link-button" onClick={onReload}>Reload request</button>}
                <button className="button outline reject-button" onClick={() => void decide('REJECT')}
                  disabled={pending !== null || !note.trim()}><X />{pending === 'REJECT' ? 'Rejecting…' : 'Reject request'}</button>
                <button className="button primary" onClick={() => void decide('APPROVE')}
                  disabled={pending !== null || !note.trim()}><Check />{pending === 'APPROVE' ? 'Approving…' : 'Approve and issue order'}</button>
              </div>
            </section>
          )}
          <section className="panel">
            <h2>History</h2>
            {history.length === 0 ? <p className="muted">No history yet.</p> : (
              <ol className="request-history">
                {history.map(event => (
                  <li key={event.id} className={event.status.toLowerCase()}>
                    <strong>{statusLabels[event.status]}</strong> by {event.actor}
                    <time dateTime={event.occurredAt}>{formatDateTime(event.occurredAt)}</time>
                    {event.note && <p>{event.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>
    </section>
  )
}

export function PurchaseOrderView({ id }: { id: number }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [order, setOrder] = useState<PurchaseOrder | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  function back() {
    if (state?.fromRequest) navigate(-1)
    else navigate(order ? `/requests/${order.summary.requestId}` : '/requests', { replace: true })
  }

  useEffect(() => {
    const controller = new AbortController()
    readPurchaseOrder(id, controller.signal).then(setOrder).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [id, attempt])

  return (
    <section aria-labelledby="order-title">
      <button className="link-button back-button" onClick={back}>
        <ArrowLeft />{state?.fromRequest || order ? 'Back to request' : 'Back to requests'}
      </button>
      <div className="request-heading">
        <h1 id="order-title">{order ? `Purchase order ${order.summary.orderNumber}` : 'Purchase order'}</h1>
        {order && <button className="button outline" onClick={() => window.print()}><Printer />Print order</button>}
      </div>
      {error ? (
        <div className="panel">
          <p className="error" role="alert">{error}</p>
          <button className="button outline" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>
        </div>
      ) : order ? (
        <div className="panel items-panel">
          <dl className="request-facts order-facts">
            <div><dt>Supplier</dt><dd>{order.summary.supplierName}</dd></div>
            <div><dt>Requester</dt><dd>{order.summary.requesterName}</dd></div>
            <div><dt>Issued</dt><dd><time dateTime={order.summary.issuedAt}>{formatDateTime(order.summary.issuedAt)}</time></dd></div>
            <div><dt>Purchase request</dt><dd>Request #{order.summary.requestId}</dd></div>
          </dl>
          <h2>Line items</h2>
          <LineItemsTable items={order.items} />
          <div className="order-total">Order total <strong>{formatMyr(order.summary.total)}</strong></div>
        </div>
      ) : <p role="status">Loading order…</p>}
    </section>
  )
}

function LineItemsTable({ items }: { items: RequestDetail['items'] }) {
  return (
    <div className="table-panel">
      <table className="request-table lines">
        <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Line total</th></tr></thead>
        <tbody>
          {items.map(item => (
            <tr key={item.id}>
              <th scope="row">{item.description}</th>
              <td><span>Qty </span>{item.quantity}</td>
              <td className="money"><span>Unit price </span>{formatMyr(item.unitPrice)}</td>
              <td className="money"><span>Line total </span>{formatMyr(item.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
