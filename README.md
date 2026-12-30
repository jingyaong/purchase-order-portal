# Purchase Order Portal

An employee drafts a purchase request and sends it to an approver. Approval creates one numbered purchase order. Rejection leaves a note explaining the decision. Both people can see the history.

**Java 17 · Spring Boot · Spring Security · Spring JDBC · PostgreSQL · Flyway · React · TypeScript**

## Portfolio demo

[**Open the live portal**](https://purchase-order-portal-beta.vercel.app) · [**Watch the 55-second walkthrough**](https://purchase-order-portal-beta.vercel.app/demo/purchase-order-demo.webm) · [Recording in this repo](demo/purchase-order-demo.webm) · [API guide](#try-the-api-with-swagger-ui) · [Run locally](#run-locally)

On the [sign-in screen](demo/sign-in.png), select **Requester** to create a draft or **Approver** to review submitted requests. You can also enter the demo credentials below.

| Sign in as | Email | Demo password |
| --- | --- | --- |
| Requester | `requester@example.test` | `PortalDemo123!` |
| Approver | `approver@example.test` | `PortalDemo123!` |

**These accounts are shared.** Use fictional data only. Other visitors can see or change requests under the same account. Create your own examples and keep track of their request numbers.

![My requests with search, status filter, sort controls and four requests in different stages](demo/requests.png)

### Two requests to try

1. **Draft CRUD · 0:00–0:26** — As the requester, select **New request**, choose a supplier and add three label packs at MYR 12.50 each. Save the draft, reopen it from **My requests**, change the quantity to four and save again. The total changes from MYR 37.50 to MYR 50.00. Select **Delete draft**, check the draft number in the dialog and confirm.
2. **Approval · 0:26–0:55** — Create a second request for two monitors at MYR 580 each. Save and submit it. Sign out, select **Approver** and find the request by number in **Awaiting decision**. Enter a note, select **Approve and issue order**, then **View purchase order**.

The recording shows request #6 becoming [order PO-000006 for MYR 1,160.00](demo/order.png). Your request and order numbers will vary.

## How it works

```mermaid
flowchart LR
    UI["React + TypeScript"] -->|HTTP| C["Controller"]
    C --> S["Service"]
    S --> R["Repository"]
    R -->|Spring JDBC| DB[(PostgreSQL)]
```

Spring Security checks the session, role and CSRF token. The controller maps HTTP requests and status codes. The service validates quantities, prices and workflow transitions. The repository applies ownership rules in SQL and calculates totals using decimal prices.

| What could go wrong? | How the portal handles it | Integration test |
| --- | --- | --- |
| An approver clicks twice | A row lock serializes decisions. An identical retry returns the existing result, and a unique constraint permits only one order per request. | [Concurrent approvals](api/src/test/java/com/example/purchaseorder/PurchaseOrderWorkflowTest.java#L315) |
| Order creation fails after approval | The status change, history entry and order share a transaction. A failed insert leaves the request submitted and ready to retry. | [Rollback](api/src/test/java/com/example/purchaseorder/PurchaseOrderWorkflowTest.java#L334) |
| A requester deletes someone else’s draft | The owner check runs before any items are removed. The API returns `404` for another requester's draft. | [Ownership and CSRF](api/src/test/java/com/example/purchaseorder/PurchaseOrderWorkflowTest.java#L213) |

### Data model

```mermaid
erDiagram
    users ||--o{ purchase_requests : creates
    suppliers ||--o{ purchase_requests : supplies
    purchase_requests ||--o{ purchase_request_items : contains
    purchase_requests ||--o{ request_events : records
    users ||--o{ request_events : performs
    purchase_requests ||--o| purchase_orders : generates

    users {
        bigint id PK
        text email UK
        text role
    }
    suppliers {
        bigint id PK
        text name UK
    }
    purchase_requests {
        bigint id PK
        bigint requester_id FK
        bigint supplier_id FK
        text status
        timestamptz updated_at
    }
    purchase_request_items {
        bigint id PK
        bigint request_id FK
        text description
        integer quantity
        numeric unit_price
    }
    request_events {
        bigint id PK
        bigint request_id FK
        bigint actor_id FK
        text from_status
        text to_status
        text decision_note
    }
    purchase_orders {
        bigint id PK
        bigint request_id FK, UK
        text order_number UK
        timestamptz issued_at
    }
```

The diagram shows the main fields in the [six business tables](api/src/main/resources/db/migration/V1__create_purchase_order_schema.sql). Flyway also creates [two tables for HTTP sessions](api/src/main/resources/db/migration/V2__create_http_session_tables.sql). A draft can start empty. Submission requires at least one item, and only approval creates an order.

## How draft deletion works

1. [PurchaseRequestController](api/src/main/java/com/example/purchaseorder/controller/PurchaseRequestController.java) gets the signed-in user and request ID from `DELETE /api/requests/{id}`. It returns `204 No Content` on success.
2. [PurchaseRequestService](api/src/main/java/com/example/purchaseorder/service/PurchaseRequestService.java) starts a transaction, asks the repository to lock the request for its owner and checks that it is still a draft. If submission happened first, the controller returns `409 Conflict`.
3. [PurchaseRequestRepository](api/src/main/java/com/example/purchaseorder/repository/PurchaseRequestRepository.java) uses Spring JDBC to lock the row with `FOR UPDATE` and execute the two deletes. The service keeps both deletes in the same transaction so the line items and their draft are removed together.

The [workflow tests](api/src/test/java/com/example/purchaseorder/PurchaseOrderWorkflowTest.java) exercise these rules through HTTP against a temporary PostgreSQL database.

## Finding requests

In **My requests** or **Approval queue**, type a request number such as `#7` or part of a supplier name. Change **Last updated** to switch between newest and oldest first. Requesters can filter by any status. Approvers see submitted requests in **Awaiting decision** and can filter **Decided** by approval or rejection.

The list shows 10 requests per page. Changing filters returns to page one. Opening a request and going back keeps the current filters and page. If a deletion or decision empties the last page, the list returns to the last available page.

For example, a signed-in requester can find drafts from suppliers whose names contain “Banyan” with this request.

```http
GET /api/requests?search=Banyan&status=DRAFT&sort=newest&page=0&size=10
```

| Parameter | Behavior |
| --- | --- |
| `search` | Match a numeric request ID exactly or look for a case-insensitive substring in the supplier name. Encode a leading `#` as `%23` in URLs. |
| `status` | Omit for all visible statuses or use `DRAFT`, `SUBMITTED`, `APPROVED` or `REJECTED`. |
| `decided` | For approvers, `true` selects recorded decisions and `false` selects pending submissions. Defaults to `false`. |
| `sort` | `newest` (default) or `oldest`, ordered by update time with request ID as the tie-breaker. |
| `page` | Zero-based page number, starting at `0`. |
| `size` | 1 to 100 rows per page, defaulting to 10. |

`GET /api/requests` returns an object with `items`, `page`, `size` and `totalItems`. Both the count and the rows use the same visibility rules and filters in one read-only transaction. An out-of-range page returns an empty `items` array and the matching count.

## Run locally

Use JDK 17 or later, Maven, PostgreSQL 16, and Node.js 22.12 or later (Node.js 20.19 also works).

Connect to your local PostgreSQL instance as an administrator and create a database for the app. Choose a local password for `purchase_order`. In pgAdmin, run these statements one at a time in the Query Tool connected to the `postgres` database.

```sql
CREATE ROLE purchase_order LOGIN PASSWORD 'replace-with-your-local-password';
CREATE DATABASE purchase_order_portal OWNER purchase_order;
```

If `api/.env` is missing, copy `api/.env.example` to `api/.env`. Set `DB_PASSWORD` to the password you chose for `purchase_order`. The file uses Java properties syntax. Leave the password unquoted and write any literal backslash as `\\`. The local file is ignored by Git.

Start the API from the repository root in PowerShell. Use a fresh terminal if you previously set `DB_PASSWORD` or `SPRING_PROFILES_ACTIVE`, since environment variables take precedence over the file.

```powershell
Set-Location api
mvn spring-boot:run
```

The API defaults to `127.0.0.1:8080` and connects to `jdbc:postgresql://127.0.0.1:5432/purchase_order_portal` as `purchase_order`. Set `DB_JDBC_URL` or `DB_USERNAME` for a different PostgreSQL setup. Flyway runs at startup. Use the `demo` profile with a dedicated local demo database. It inserts the demo accounts and suppliers on startup if they are missing.

To also load the portfolio samples, set `spring.profiles.active=demo,portfolio` in `api/.env` for a demo database with no purchase requests. The app adds one draft, one submitted request, one approved request with a purchase order, and one rejected request. Start with the draft to follow the full workflow.

In a second terminal at the repository root, run the React app.

```powershell
Set-Location web
npm ci
npm run dev
```

`npm ci` replaces `node_modules` and installs the exact dependency versions in `web/package-lock.json`. Run it after cloning the project or when the lockfile changes. For everyday restarts, just run `npm run dev`.

Open [the local portal](http://127.0.0.1:5173) and follow the [two-request walkthrough](#portfolio-demo) with the demo accounts above. To explore rejection, submit another request and choose **Reject request** with a note. Sign back in as the requester to see the note in the history.

Check the API and database connection with `http://127.0.0.1:8080/actuator/health`.

## Try the API with Swagger UI

After [setting up PostgreSQL and api/.env](#run-locally), start the API with the local `docs` profile. Use the following command in place of the normal API startup command. The React server is optional for this walkthrough.

```powershell
Set-Location api
mvn spring-boot:run "-Dspring-boot.run.profiles=demo,docs"
```

Open [Swagger UI](http://127.0.0.1:8080/swagger-ui/index.html) or the [OpenAPI JSON](http://127.0.0.1:8080/v3/api-docs). Both are disabled by default. Keep the hosted demo on `demo,portfolio`.

### Sign in

1. Expand `GET /api/csrf`, select **Try it out**, then **Execute**. Copy the `token` value without the quotes.
2. In `POST /api/login`, paste it into **X-CSRF-TOKEN**. Enter `requester@example.test` and `PortalDemo123!` in the form and execute. Expect `204`. The browser keeps the session cookie, so you can skip **Authorize**.
3. Execute `GET /api/csrf` again after login. Use the fresh token in **X-CSRF-TOKEN** for each POST, PUT and DELETE in that session. Check `GET /api/session` for the requester role.

### Create, read, edit and delete a draft

Use `GET /api/suppliers` to find a supplier ID. In `POST /api/requests`, use the following body and replace `1` if needed.

```json
{
  "supplierId": 1,
  "justification": "Workshop materials",
  "items": [{ "description": "Packing sleeves", "quantity": 3, "unitPrice": 19.95 }]
}
```

| Action | Expected result |
| --- | --- |
| Execute the POST | `201`. Copy `summary.id` for the remaining steps. |
| `GET /api/requests/{id}` | `200` with a draft total of MYR 59.85. |
| `PUT /api/requests/{id}` with the same body and quantity changed to 4 | `200` with a total of MYR 79.80. |
| `DELETE /api/requests/{id}` | `204` with no body. Repeating the GET returns `404`. |

To try approval, create another draft and call `POST /api/requests/{id}/submit`. Execute `POST /api/logout` and repeat the sign-in steps with `approver@example.test` and the same demo password. Send `{"decision":"APPROVE","note":"Within the workshop budget."}` to `POST /api/requests/{id}/decision`. Use the returned `purchaseOrderId` in `GET /api/purchase-orders/{id}`.

If a write returns `403`, check the current role and fetch a fresh CSRF token. Editing or deleting a submitted request returns `409` for its owner.

## Verify the workflow

The [CI workflow](.github/workflows/ci.yml) runs two independent jobs on pushes and pull requests. It uses JDK 17 for Maven and Node.js 24 for the frontend. Both jobs run from the repository files without a local `.env` or hosted database credentials.

- In `api`, run `mvn verify`. The integration tests start a temporary PostgreSQL database and API. They check draft creation, updates and deletion, approval, rejection, invalid input, access permissions, duplicate approvals, and rollback if order creation fails. The [OpenAPI tests](api/src/test/java/com/example/purchaseorder/OpenApiTest.java) also exercise the draft example from the generated specification.
- In `web`, run `npm test` after installing dependencies. The React tests check loading and empty states, recovery from errors, and the screens for submitting requests and recording decisions. Run `npm run build` to type-check and build the frontend.

For a browser check, submit two requests. Approve one and reject the other with a note. Sign back in as the requester, open the approved purchase order, and confirm the rejected request shows the note in its history.

## Host the demo

The [Dockerfile](Dockerfile) packages the React build inside the Spring Boot JAR, so the portal and API share one HTTPS origin. Use a fresh PostgreSQL database dedicated to the fictional demo. The container listens on the port set by the host’s `PORT` variable, with `8080` as the default.

The included `vercel.json` selects the Vercel Container runtime. If you connect Neon through the Vercel Marketplace, the app can use the injected `PGHOST`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` values. The app prefers `PGHOST_UNPOOLED` when available so Flyway and the app use the direct database connection.

| Environment variable | Hosted setting |
| --- | --- |
| `SPRING_PROFILES_ACTIVE` | `demo,portfolio` |
| `DB_JDBC_URL` | JDBC URL for the dedicated PostgreSQL database, including TLS options required by the provider |
| `DB_USERNAME` | Database user with permission to run Flyway migrations |
| `DB_PASSWORD` | Password for that database user, set as a secret in the hosting dashboard |
| `DB_SSL_MODE` | `require` when using a managed database through the `PG*` settings |
| `SESSION_COOKIE_SECURE` | `true` for the HTTPS demo |

Set the host’s health check to `/actuator/health`. Verify sign-in, submission, approval, and purchase order access on the hosted URL before sharing it.
