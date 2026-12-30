import { useRef, useState } from 'react'
import { ArrowLeft, Building2, Check, ChevronDown, PackageOpen, Plus, Save, Send, Trash2 } from 'lucide-react'
import type { SubmitEvent } from 'react'
import { deleteDraft, saveDraft, submitRequest } from './api'
import type { RequestDetail, Supplier } from './api'
import { formatMyr } from './requestFormatting'

type EditorItem = {
  key: number
  description: string
  quantity: string
  unitPrice: string
}

type Props = {
  request: RequestDetail | null
  suppliers: Supplier[]
  onBack: () => void
  onSaved: (request: RequestDetail) => void
}

export function DraftEditor({ request, suppliers, onBack, onSaved }: Props) {
  const [supplierId, setSupplierId] = useState(request ? String(request.summary.supplierId) : '')
  const [justification, setJustification] = useState(request?.justification ?? '')
  const [items, setItems] = useState<EditorItem[]>(() => request?.items.map((item, key) => ({
    key, description: item.description, quantity: String(item.quantity), unitPrice: item.unitPrice,
  })) ?? [])
  const nextKey = useRef(items.length)
  const [dirty, setDirty] = useState(false)
  const [action, setAction] = useState<'save' | 'submit' | 'delete' | null>(null)
  const [error, setError] = useState('')
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const [deleteError, setDeleteError] = useState('')
  const [saved, setSaved] = useState(false)

  const id = request?.summary.id
  const total = request ? formatMyr(request.summary.total) : '—'
  const canSubmit = request !== null && request.items.length > 0 && !dirty

  function updateItem(key: number, field: 'description' | 'quantity' | 'unitPrice', value: string) {
    setItems(previous => previous.map(item => item.key === key ? { ...item, [field]: value } : item))
  }

  function addItem() {
    const key = nextKey.current++
    setItems(previous => [...previous, { key, description: '', quantity: '1', unitPrice: '' }])
    setDirty(true)
  }

  function removeItem(key: number) {
    setItems(previous => previous.filter(item => item.key !== key))
    setDirty(true)
  }

  async function handleSave(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setAction('save')
    setError('')
    setSaved(false)
    try {
      const updated = await saveDraft({
        supplierId: Number(supplierId),
        justification,
        items: items.map(item => ({
          description: item.description,
          quantity: Number(item.quantity),
          unitPrice: item.unitPrice,
        })),
      }, id)
      setDirty(false)
      setSaved(true)
      onSaved(updated)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save your draft.')
    } finally {
      setAction(null)
    }
  }

  async function handleDelete() {
    if (id === undefined || action !== null) return
    setAction('delete')
    setDeleteError('')
    setError('')
    setSaved(false)
    try {
      await deleteDraft(id)
      onBack()
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : 'Could not delete your draft.')
      setAction(null)
    }
  }

  async function handleSubmit() {
    if (id === undefined || !canSubmit) return
    setAction('submit')
    setError('')
    setSaved(false)
    try {
      onSaved(await submitRequest(id))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not submit the request.')
    } finally {
      setAction(null)
    }
  }

  return (
    <section aria-labelledby="draft-title">
      <button className="link-button back-button" onClick={onBack} disabled={action !== null}><ArrowLeft />Back to requests</button>
      <div className="request-heading">
        <h1 id="draft-title">{id === undefined ? 'New request' : `Request #${id}`}</h1>
        <span className="request-status">Draft</span>
      </div>
      <form onSubmit={handleSave} onChange={() => setDirty(true)}>
        <fieldset disabled={action !== null} className="detail-grid">
          <div className="panel draft-fields">
            <h2>Request details</h2>
            <div className="field">
              <label htmlFor="request-supplier">Supplier</label>
              <div className="input-wrap">
                <Building2 />
                <select id="request-supplier" value={supplierId} onChange={event => setSupplierId(event.target.value)} required>
                  <option value="">Select a supplier</option>
                  {suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                </select>
                <ChevronDown />
              </div>
            </div>
            <div className="field">
              <label htmlFor="request-justification">Justification <span className="muted">(optional)</span></label>
              <textarea id="request-justification" rows={3} placeholder="What is this purchase for?"
                value={justification} onChange={event => setJustification(event.target.value)} />
            </div>
            <div className="item-heading">
              <h2>Line items</h2>
              <button type="button" className="button outline" onClick={addItem}><Plus />Add line item</button>
            </div>
            {items.length === 0 && <p className="empty-message"><PackageOpen />Add at least one line item before submitting.</p>}
            {items.map((item, index) => (
              <fieldset key={item.key} className="line-item">
                <legend>Item {index + 1}</legend>
                <div className="line-fields">
                  <div className="field line-description">
                    <label htmlFor={`description-${item.key}`}>Description</label>
                    <input id={`description-${item.key}`} value={item.description} placeholder="Item name" required
                      onChange={event => updateItem(item.key, 'description', event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`quantity-${item.key}`}>Quantity</label>
                    <input id={`quantity-${item.key}`} type="number" min="1" max="2147483647" step="1" value={item.quantity} required
                      onChange={event => updateItem(item.key, 'quantity', event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`price-${item.key}`}>Unit price (MYR)</label>
                    <input id={`price-${item.key}`} type="number" placeholder="0.00" min="0" max="9999999999.99" step="0.01" value={item.unitPrice} required
                      onChange={event => updateItem(item.key, 'unitPrice', event.target.value)} />
                  </div>
                  <button type="button" className="icon-button remove" onClick={() => removeItem(item.key)}
                    aria-label={`Remove item ${index + 1}`}><Trash2 /></button>
                </div>
              </fieldset>
            ))}
          </div>
          <aside className="panel summary">
            <h2>Summary</h2>
            <div className="item-count">Line items <strong>{items.length}</strong></div>
            <div className="draft-total">
              <span>{dirty && request ? 'Saved total' : 'Request total'}</span>
              <strong>{total}</strong>
            </div>
            {dirty && request && <p className="muted form-message">Save your changes before submitting.</p>}
            {!request && <p className="muted form-message">Save your draft to calculate the total.</p>}
            {saved && !dirty && <p className="success form-message" role="status"><Check /> Draft saved.</p>}
            {error && <p className="error form-message" role="alert">{error}</p>}
            <div className="request-actions">
              <button type="submit" className="button outline" disabled={suppliers.length === 0}>
                <Save />{action === 'save' ? 'Saving…' : 'Save draft'}
              </button>
              <button type="button" className="button primary" onClick={handleSubmit} disabled={!canSubmit}>
                <Send />{action === 'submit' ? 'Submitting…' : 'Submit for approval'}
              </button>
            </div>
            {id !== undefined && (
              <button type="button" className="link-button delete-draft" aria-haspopup="dialog"
                onClick={() => deleteDialog.current?.showModal()}>
                <Trash2 />Delete draft
              </button>
            )}
          </aside>
        </fieldset>
      </form>
      {id !== undefined && (
        <dialog ref={deleteDialog} className="delete-dialog" aria-labelledby="delete-title" aria-describedby="delete-warning"
          onCancel={event => { if (action === 'delete') event.preventDefault() }}
          onClose={() => setDeleteError('')}>
          <span className="delete-icon"><Trash2 /></span>
          <h2 id="delete-title">Delete draft #{id}?</h2>
          <p id="delete-warning" className="muted">All line items and any unsaved changes will be lost. This action can’t be undone.</p>
          {deleteError && <p className="error form-message" role="alert">{deleteError}</p>}
          <div className="delete-actions">
            <button type="button" className="button outline" disabled={action === 'delete'}
              onClick={() => deleteDialog.current?.close()}>Cancel</button>
            <button type="button" className="button danger" disabled={action === 'delete'} onClick={handleDelete}>
              {action === 'delete' ? 'Deleting…' : 'Delete draft'}
            </button>
          </div>
        </dialog>
      )}
    </section>
  )
}
