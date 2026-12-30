CREATE TABLE users (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email text NOT NULL UNIQUE CHECK (email = lower(email) AND btrim(email) <> ''),
    display_name text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('REQUESTER', 'APPROVER'))
);

CREATE TABLE suppliers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE purchase_requests (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requester_id bigint NOT NULL REFERENCES users (id),
    supplier_id bigint NOT NULL REFERENCES suppliers (id),
    status text NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED')),
    justification text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_request_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id bigint NOT NULL REFERENCES purchase_requests (id),
    description text NOT NULL CHECK (btrim(description) <> ''),
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0 AND unit_price <> 'NaN'::numeric)
);

CREATE TABLE request_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id bigint NOT NULL REFERENCES purchase_requests (id),
    actor_id bigint NOT NULL REFERENCES users (id),
    from_status text NOT NULL,
    to_status text NOT NULL,
    decision_note text,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (from_status = 'DRAFT' AND to_status = 'SUBMITTED' AND decision_note IS NULL)
        OR (from_status = 'SUBMITTED' AND to_status IN ('APPROVED', 'REJECTED')
            AND decision_note IS NOT NULL AND btrim(decision_note) <> '')
    )
);

CREATE TABLE purchase_orders (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id bigint NOT NULL UNIQUE REFERENCES purchase_requests (id),
    order_number text NOT NULL UNIQUE CHECK (btrim(order_number) <> ''),
    issued_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX purchase_requests_requester_id_idx ON purchase_requests (requester_id);
CREATE INDEX purchase_request_items_request_id_idx ON purchase_request_items (request_id);
CREATE INDEX request_events_request_id_idx ON request_events (request_id);
