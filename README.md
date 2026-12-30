# Purchase Order Portal

The Purchase Order Portal uses a Spring Boot API, a React and TypeScript frontend, and PostgreSQL. Requesters can submit purchases with line items and totals in MYR. Approvers review each submission and record a decision. Approval issues a numbered purchase order.

## Portfolio demo

The demo follows a purchase request from draft to approval and shows the numbered purchase order and decision history. The sample requests and accounts are fictional.

[Open the live portal](https://purchase-order-portal-zeta.vercel.app) or [watch the captioned demo](https://purchase-order-portal-zeta.vercel.app/demo/purchase-order-demo.webm). A copy of the [recording](demo/purchase-order-demo.webm) is included here.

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

Open `http://127.0.0.1:5173`. Both demo accounts use `PortalDemo123!`.

| Role | Email |
| --- | --- |
| Requester | `requester@example.test` |
| Approver | `approver@example.test` |

To try the requester flow, sign in as the requester and select **New request**. Choose a supplier, then add a line item with a description, a quantity, and a unit price. Select **Save draft** to see the total calculated by the API, then **Submit for approval** to record the submission. Reopen the request from **My requests** to see its status and history.

To try the approval flow, sign in as the approver and open a request from **Awaiting decision**. Enter a note and select **Approve and issue order** or **Reject request**. The decision appears in the request history and in the approver’s **Decided** list. Sign back in as the requester, open an approved request, and select **View purchase order** to see its order number and line items.

Check the API and database connection with `http://127.0.0.1:8080/actuator/health`.

## Verify the workflow

- In `api`, run `mvn verify`. The integration tests start a temporary PostgreSQL database and API. They check approval, rejection, invalid input, access permissions, duplicate approvals, and rollback if order creation fails.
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
