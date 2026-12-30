# Purchase Order Portal

## Goal

Build a full-stack web app where an employee submits a purchase request, an approver makes a decision, and an approved request becomes a numbered purchase order. The portfolio demo should show the whole workflow and its history.

## Start here

Open `C:\Projects\purchase-order-portal-app` in VS Code. This folder contains both parts of the Purchase Order Portal.

- `api/` is the Spring Boot backend. It connects to PostgreSQL and applies the Flyway migrations.
- `web/` is the React and TypeScript frontend. It runs in the browser and calls the API.

Follow the [local setup instructions](README.md#run-locally) to set up PostgreSQL and run both apps.

**All five milestones are complete.** Try the [live portfolio demo](https://purchase-order-portal-beta.vercel.app) or see the [README](README.md#portfolio-demo) for the recorded walkthrough, local setup, and verification checks.

## First release

- **Requester.** Create a draft for a supplier. Add line items with a description, quantity, and unit price. Edit the draft, submit it, and track its status.
- **Approver.** Open submitted requests, review their line items and totals, and approve or reject them with a note.
- **Purchase order.** Approval creates one order with a unique order number. The requester can open it from the approved request.
- **History.** Show who submitted and decided the request, when each action happened, and the decision note.

The first version uses a seeded supplier list and one currency, MYR. A request can be edited in **Draft**. From **Submitted**, the approver can move it to **Approved** or **Rejected**. Each decision closes the request.

## Suggested stack

React and TypeScript for the web interface, Spring Boot for the REST API, and PostgreSQL for persistence. Use Flyway to version database changes and Spring Security for login and backend role checks. Keep the stack of an existing implementation if it already supports the workflow.

## Data model

| Table | Responsibility |
| --- | --- |
| `users` | Demo accounts and their requester or approver role |
| `suppliers` | Supplier names available when drafting a request |
| `purchase_requests` | Requester, supplier, status, justification, and timestamps |
| `purchase_request_items` | Descriptions, quantities, and unit prices attached to a request |
| `request_events` | Status changes, actor, timestamp, and decision note |
| `purchase_orders` | Unique order number linked to one approved request |

Calculate totals on the server using decimal amounts. Save the approval, status change, audit event, and order in one database transaction. Enforce one order per request with a database constraint so retries cannot issue a second one.

## Screens and API

1. **Sign in and requests list.** Show a requester their own requests and an approver the submissions awaiting a decision.
2. **Request editor and detail.** Edit draft line items, show the total, and submit the request. After submission, show status and history.
3. **Approval and purchase order.** Record an approval or rejection and show the resulting order when a request is approved.

| API | Purpose |
| --- | --- |
| `GET /api/requests` | List the requester’s own requests or the approver’s pending queue. Approvers can pass `?decided=true` to see recorded decisions. |
| `POST /api/requests` | Create a draft |
| `GET /api/requests/{id}` | Read the request, items, history, and order reference |
| `PUT /api/requests/{id}` | Update a draft and its items |
| `POST /api/requests/{id}/submit` | Submit a draft for approval |
| `POST /api/requests/{id}/decision` | Accept an approval or rejection with its note |
| `GET /api/purchase-orders/{id}` | Read an order visible to the signed-in user |

## Build order

1. **Set up the project.** Confirm the intended checkout. Run or create the API, React app, and PostgreSQL migrations. Seed two demo users and a few suppliers.
2. **Complete the requester flow.** Save line items and totals, then submit a draft from the React interface. Add server-side validation for quantities and prices.
3. **Complete the approval flow.** Enforce role and ownership rules in the API. Record status history and create the order on approval. Show approvals and rejections in the UI.
4. **Verify the workflow.** Test the happy path, rejection, invalid line items, user access, and duplicate approval. Add basic empty, loading, and error states to the screens.
5. **Prepare the portfolio demo.** Document how to run the project. Seed realistic sample requests and record a short demo of submitting, approving, and viewing an order. Publish a demo when the full flow works with fictional data.

## Ready for the portfolio when

- A requester can submit a valid request with at least one line item and later find the outcome.
- An approver can approve or reject a submitted request, with the decision visible in its history.
- Approval produces exactly one numbered purchase order, including when the approval action is repeated. Rejection leaves the request with a rejected status and its decision note.
- Access rules are enforced by the backend. Requesters can see their own requests and only approvers can make decisions.
- A new developer can start the app from the README and try both roles using the demo data.
