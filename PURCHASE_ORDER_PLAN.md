# Purchase Order Portal portfolio plan

## Goal and progress

Demonstrate Spring Boot CRUD through one purchase request. A reviewer should be able to create a draft, read it back, edit its items and delete it. A second request shows why deletion stops at submission and how approval creates exactly one order.

**All five phases are implemented.** Watch the [53-second walkthrough](README.md#portfolio-demo), follow the [Swagger guide](README.md#try-the-api-with-swagger-ui) to try CRUD, or trace [draft deletion](README.md#how-draft-deletion-works) through the source.

See the [live demo and recording](README.md#portfolio-demo) or [run locally](README.md#run-locally). Keep Spring Boot, Spring JDBC (`JdbcClient`), PostgreSQL, Flyway, React and TypeScript. No ORM migration or new user roles are needed.

## Phase 1 — Complete CRUD with draft deletion

- [x] Add `DELETE /api/requests/{id}` in `PurchaseRequestController`. Return `204 No Content` on success.
- [x] In `PurchaseRequestService`, reuse the requester ownership check, row lock and draft check from `update`. Delete line items first, then the request, in one transaction. Preserve history and orders.
- [x] In `web/src/api.ts`, send the CSRF token and handle the empty success response. In `DraftEditor.tsx`, show **Delete draft** only for saved drafts. Confirm the request number, prevent repeat clicks and return to the refreshed list on success.
- [x] Extend `PurchaseOrderWorkflowTest` and `RequestWorkspace.test.tsx` with the cases below.

| Case | Expected result |
| --- | --- |
| Owner deletes a draft with items | `204`, no remaining items, absent from the list, subsequent GET returns `404` |
| Missing draft, repeat deletion or another requester's draft | `404` |
| Approver attempts deletion or CSRF token is missing | `403` |
| Owner attempts deletion after submission, approval or rejection | `409`, with request, history and any order intact |
| User cancels or the API fails | Cancel sends no request. Failure keeps the editor open and shows an error. |

**Done when** a requester can create, reopen, edit and delete a draft through the UI, and the API enforces every restriction independently.

## Phase 2 — Separate business rules from SQL

- [x] Organize the [Spring Boot source](api/src/main/java/com/example/purchaseorder) into `config`, `controller`, `dto`, `exception`, `repository`, `seed` and `service` packages. Keep `PurchaseOrderApplication` at the root for component scanning.
- [x] Move request queries, writes and row mapping into `PurchaseRequestRepository`. Keep validation, status transitions and transaction boundaries in `PurchaseRequestService`.
- [x] Keep HTTP routing and response codes in the controller. Move shared request and response records into the `dto` package so the controller and demo seeding code can use them directly.
- [x] Run the existing workflow tests unchanged in behavior. All nine passed, including concurrent approvals, rollback and draft deletion.

**Done when** the API contract is unchanged and a reviewer can follow a delete from controller to service to repository. Keep this refactor separate from the pagination changes.

## Phase 3 — Search, filter and page requests

- [x] Extend `GET /api/requests` with search by request ID or supplier name, status filtering, newest or oldest first, and zero-based pagination. Start with 10 rows per page. Validate page size and sort choices.
- [x] Apply ownership and approver queue rules before calculating counts or returning results. Keep `decided=true` for completed decisions. Sort by update time with request ID as a tie-breaker.
- [x] Return `items`, `page`, `size` and `totalItems` together. Update the client, API tests and React fixtures in the same change.
- [x] Add controls to `RequestWorkspace.tsx`. Reset to page one when filters change, distinguish no matches from an empty queue and handle deletion of the last item on a page.

**Done when** tests cover multiple pages, combined filters, invalid parameters and both roles. A search for another requester's private draft must return no rows and a count of zero.

## Phase 4 — Document and automate verification

- [x] Add Springdoc OpenAPI and Swagger UI for local development. Document the CRUD and workflow routes, example payloads, response codes, session login and CSRF requirements.
- [x] Add a GitHub Actions workflow for pushes and pull requests. Use JDK 17 and Node.js 24 to match the Docker build. Run the checks below with the temporary PostgreSQL test database.

After each push, check both jobs in the [GitHub Actions run for main](https://github.com/jingyaong/purchase-order-portal/actions/workflows/ci.yml?query=branch%3Amain).

**Done when** a reviewer can follow the documented API example from draft creation through deletion, and CI passes on a fresh checkout without hosted database credentials.

## Phase 5 — Prepare the portfolio walkthrough

- [x] Place the live link, recording, fictional demo credentials and a screenshot near the top of the README. Explain that demo accounts are shared and visitors should use fictional data.
- [x] Add a short controller → service → repository diagram, a Mermaid ERD based on the Flyway schema and a link to the API documentation. Highlight the tests for duplicate approvals and rollback.
- [x] Refresh the recording to show two requests. Create, reopen, edit and delete the first. Submit the second, switch roles, approve it and show the numbered order and history.
- [x] Run the walkthrough from a signed-out browser with both roles and newly created requests.

After each deployment, open the public portal and recording from the README. Repeat the walkthrough using new requests so the check works even if another visitor changed the samples.

**Done when** a reviewer can see all four CRUD operations without installing anything and can find the code and tests behind them.

## Verification after each code change

| Directory | Command | Checks |
| --- | --- | --- |
| `api/` | `mvn verify` | Spring Boot integration tests against temporary PostgreSQL and JAR packaging |
| `web/` | `npm ci` | Install locked dependencies on a fresh checkout or after a lockfile change |
| `web/` | `npm test` | React behavior |
| `web/` | `npm run build` | Type checking and production build |

## Current workflow reference

- **Requester.** Create a draft for a supplier. Add line items with a description, quantity, and unit price. Edit the draft, submit it, and track its status.
- **Approver.** Open submitted requests, review their line items and totals, and approve or reject them with a note.
- **Purchase order.** Approval creates one order with a unique order number. The requester can open it from the approved request.
- **History.** Show who submitted and decided the request, when each action happened, and the decision note.

The first version uses a seeded supplier list and one currency, MYR. A request can be edited in **Draft**. From **Submitted**, the approver can move it to **Approved** or **Rejected**. Each decision closes the request.

### Data model

| Table | Responsibility |
| --- | --- |
| `users` | Demo accounts and their requester or approver role |
| `suppliers` | Supplier names available when drafting a request |
| `purchase_requests` | Requester, supplier, status, justification, and timestamps |
| `purchase_request_items` | Descriptions, quantities, and unit prices attached to a request |
| `request_events` | Status changes, actor, timestamp, and decision note |
| `purchase_orders` | Unique order number linked to one approved request |

Calculate totals on the server using decimal amounts. Save the approval, status change, audit event, and order in one database transaction. Enforce one order per request with a database constraint so retries cannot issue a second one.

### Screens and API

1. **Sign in and requests list.** Show a requester their own requests and an approver the submissions awaiting a decision.
2. **Request editor and detail.** Edit draft line items, show the total, and submit the request. After submission, show status and history.
3. **Approval and purchase order.** Record an approval or rejection and show the resulting order when a request is approved.

| API | Purpose |
| --- | --- |
| `GET /api/requests` | Search, filter, sort and page through visible requests. Approvers can pass `?decided=true` to see recorded decisions. |
| `POST /api/requests` | Create a draft |
| `GET /api/requests/{id}` | Read the request, items, history, and order reference |
| `PUT /api/requests/{id}` | Update a draft and its items |
| `DELETE /api/requests/{id}` | Delete the signed-in requester's draft and its items |
| `POST /api/requests/{id}/submit` | Submit a draft for approval |
| `POST /api/requests/{id}/decision` | Accept an approval or rejection with its note |
| `GET /api/purchase-orders/{id}` | Read an order visible to the signed-in user |
