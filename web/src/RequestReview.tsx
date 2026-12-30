import { useEffect, useState } from 'react'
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
  const [viewOrder, setViewOrder] = useState(false)
  const { summary, items, history, purchaseOrderId } = request
  const hasOrder = typeof purchaseOrderId === 'number'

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

  if (viewOrder && hasOrder) {
    return <PurchaseOrderView id={purchaseOrderId} onBack={() => setViewOrder(false)} />
  }

  return (
    <section aria-labelledby="detail-title">
      <button className="link-button back-button" onClick={onBack} disabled={pending !== null}>Back to requests</button>
      <div className="request-heading">
        <h1 id="detail-title">Request #{summary.id}</h1>
        <div className="review-heading-actions">
          <span role="status"><RequestStatus status={summary.status} /></span>
          {hasOrder && <button className="button primary" onClick={() => setViewOrder(true)}>View purchase order</button>}
        </div>
      </div>
      <dl className="panel request-facts">
        <div><dt>Supplier</dt><dd>{summary.supplierName}</dd></div>
        <div><dt>Request total</dt><dd className="money">{formatMyr(summary.total)}</dd></div>
        <div><dt>Requester</dt><dd>{summary.requesterName}</dd></div>
        {request.justification && <div className="request-justification"><dt>Justification</dt><dd>{request.justification}</dd></div>}
      </dl>
      <h2>Line items</h2>
      <LineItemsTable items={items} />
      {canDecide && (
        <section className="panel decision-panel" aria-labelledby="decision-title">
          <h2 id="decision-title">Record a decision</h2>
          <div className="field">
            <label htmlFor="decision-note">Decision note</label>
            <textarea id="decision-note" rows={3} value={note} disabled={pending !== null} required
              onChange={event => setNote(event.target.value)} />
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="request-actions">
            {error && <button className="link-button" onClick={onReload}>Reload request</button>}
            <button className="button outline reject-button" onClick={() => void decide('REJECT')}
              disabled={pending !== null || !note.trim()}>{pending === 'REJECT' ? 'Rejecting…' : 'Reject request'}</button>
            <button className="button primary" onClick={() => void decide('APPROVE')}
              disabled={pending !== null || !note.trim()}>{pending === 'APPROVE' ? 'Approving…' : 'Approve and issue order'}</button>
          </div>
        </section>
      )}
      <h2 className="history-heading">History</h2>
      {history.length === 0 ? <p className="muted">No history yet.</p> : (
        <ol className="supplier-list request-history">
          {history.map(event => (
            <li key={event.id}>
              <strong>{statusLabels[event.status]}</strong> by {event.actor}
              <time dateTime={event.occurredAt}>{formatDateTime(event.occurredAt)}</time>
              {event.note && <p>{event.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function PurchaseOrderView({ id, onBack }: { id: number; onBack: () => void }) {
  const [order, setOrder] = useState<PurchaseOrder | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    readPurchaseOrder(id, controller.signal).then(setOrder).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [id, attempt])

  return (
    <section aria-labelledby="order-title">
      <button className="link-button back-button" onClick={onBack}>Back to request</button>
      <h1 id="order-title">{order ? `Purchase order ${order.summary.orderNumber}` : 'Purchase order'}</h1>
      {error ? (
        <div className="panel">
          <p className="error" role="alert">{error}</p>
          <button className="button outline" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try again</button>
        </div>
      ) : order ? (
        <>
          <dl className="panel request-facts order-facts">
            <div><dt>Supplier</dt><dd>{order.summary.supplierName}</dd></div>
            <div><dt>Order total</dt><dd className="money">{formatMyr(order.summary.total)}</dd></div>
            <div><dt>Requester</dt><dd>{order.summary.requesterName}</dd></div>
            <div><dt>Issued</dt><dd><time dateTime={order.summary.issuedAt}>{formatDateTime(order.summary.issuedAt)}</time></dd></div>
            <div><dt>Purchase request</dt><dd>Request #{order.summary.requestId}</dd></div>
          </dl>
          <h2>Line items</h2>
          <LineItemsTable items={order.items} />
        </>
      ) : <p role="status">Loading order…</p>}
    </section>
  )
}

function LineItemsTable({ items }: { items: RequestDetail['items'] }) {
  return (
    <div className="table-panel">
      <table className="request-table">
        <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Line total</th></tr></thead>
        <tbody>
          {items.map(item => (
            <tr key={item.id}>
              <th scope="row">{item.description}</th>
              <td>{item.quantity}</td>
              <td className="money">{formatMyr(item.unitPrice)}</td>
              <td className="money">{formatMyr(item.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
