# API Contracts Spec

## Context: Sprint 1 Frontend/Backend Sync Contract

---

## Pagination rollout (current contract)

This section is the controlling contract for scalable collection endpoints. It
supersedes earlier array examples for the endpoints listed here. Known frontend
callers were migrated with the server change. Detail endpoints, bounded
configuration collections, and selector endpoints remain arrays or objects.

### Shared query and envelope

All paginated endpoints return this shape, including when the page is past the
last page:

```json
{
  "items": [],
  "pagination": { "page": 3, "limit": 25, "total_items": 26, "total_pages": 2 }
}
```

`page` defaults to `1`; `limit` defaults to `10`. `limit` must be exactly
`10`, `25`, or `50`. `page` must be a positive base-10 integer. `q`, where
supported, is trimmed; blank whitespace is no search and nonblank text is at
most 100 characters. `page`, `limit`, and `q` must occur once as a string.
Invalid or repeated values return `400`. Route-specific query fields below also
require one valid value. An out-of-range page returns `200`, `items: []`, and
accurate totals for the matching result set.

```http
GET /api/products?page=0&limit=20
```

```json
{ "error": { "message": "page must be a positive base-10 integer" } }
```

The normal error envelope is used; an unsupported limit says it must be one of
`10`, `25`, or `50`.

### Admin lists

Both require an authenticated `platform_admin`; both sort newest first with a
unique ID tie-breaker.

| Endpoint | Supported filters and `q` fields | Stable ordering |
| --- | --- | --- |
| `GET /api/admin/users` | `page`, `limit`, `q`; `q` matches user full name, email, membership business name, or membership role. Optional `is_active=true\|false` account-status filter. | `created_at DESC, user_id DESC` |
| `GET /api/admin/businesses` | `page`, `limit`, `q`; `q` matches business name/type or a member's full name/email. Drilldown filters: `type` (a known business type), `is_verified=true\|false`, `from`/`to` (YYYY-MM-DD Manila calendar dates over `businesses.created_at`; `from` must not be later than `to`). Count and page queries always apply identical conditions. | `created_at DESC, business_id DESC` |

```http
GET /api/admin/users?q=warehouse&page=1&limit=10
```

```json
{
  "items": [{ "user_id": 42, "full_name": "Example Admin", "memberships": [] }],
  "pagination": { "page": 1, "limit": 10, "total_items": 1, "total_pages": 1 }
}
```

```http
GET /api/admin/businesses?q=one&q=two
```

```json
{ "error": { "message": "q must be a single string" } }
```

### Parcel outcomes (admin)

`GET /api/admin/parcel-outcomes` requires an authenticated `platform_admin`
and returns period-scoped outcome counts for the admin outcomes strip:

```json
{ "total": 30, "returned": 8, "deliveryFailed": 1 }
```

The `parcels` table has no `created_at`, so "in period" derives from
`tracking_logs` scans. All three counts share one cohort: parcels whose
earliest scan (booking) falls inside the period. `total` is the cohort size;
`returned` and `deliveryFailed` count cohort parcels whose latest status is
that outcome, so `returned / total` is always a share of the same parcels. `from` and
`to` are optional ISO datetimes (each must occur once; `from` must not be
later than `to`; invalid values return `400`). Omitting both means all time (every parcel).
The return rate shown in the UI is `returned / total`, computed client-side.

### Platform analytics (admin)

`GET /api/admin/analytics?period=7d|30d|90d` requires an authenticated
`platform_admin` and returns platform-wide aggregates only (issue #78):

```json
{
  "period": "30d",
  "window": { "from": "2026-11-01", "to": "2026-11-30" },
  "businesses": {
    "total": 12, "buyers": 7, "wholesalers": 3, "logistics": 2,
    "pendingVerification": 4, "newInPeriod": 5
  },
  "orders": {
    "total": 30,
    "byStatus": { "pending": 4, "accepted": 3, "preparing": 2,
                  "shipped": 5, "delivered": 12, "cancelled": 2, "returned": 2 },
    "grossPlacedOrderValue": 15430.75,
    "trend": [{ "date": "2026-11-01", "orders": 0, "value": 0 }]
  }
}
```

`period` defaults to `30d`; unknown, blank, or repeated values return `400`.
The business calendar is Philippine time: the window is the last 7/30/90
Manila calendar days including today, and both the daily trend buckets and
the `businesses.created_at` cohort use Manila calendar dates. Business KPIs
(`total`, `buyers`, `wholesalers`, `logistics`, `pendingVerification`) are
current all-time counts; only `newInPeriod` is window-scoped, and
`pendingVerification` is the current `is_verified = false` state. Orders use
the `orders.created_at` cohort with each order's CURRENT status across all
seven statuses, zero-filled. `grossPlacedOrderValue` is the merchandise
subtotal plus exactly one service-tier base fee per order, aggregated per
order before summing - it is gross placed-order value, not net revenue.
`trend` contains exactly 7, 30, or 90 consecutive zero-filled daily buckets
whose totals reconcile with the headline order totals. The response carries
no order, buyer, product, or unit-price detail, so order KPIs have no admin
drilldown.

### Marketplace lists

`GET /api/products`, `GET /api/suppliers`, and supplier detail-category
collections require authentication. Products include only active products;
suppliers are `wholesaler` businesses; supplier-category rows include only
active categorized products. `GET /api/suppliers/:id` remains one unpaginated
object.

| Endpoint | Filters and search fields | Stable ordering |
| --- | --- | --- |
| `GET /api/products` | `business_id` and `category_id` positive integers; `min_price`/`max_price` non-negative (`min_price <= max_price`); `stock_status` is `out_of_stock`, `low_stock`, `in_stock`, or `attention` (active products with 10 or fewer units — the dashboard restocking cohort); `verified_only` is `true` or `false` (`true` keeps only products from verified wholesalers); `sort` is `name` (default), `featured`, `price_asc`, `price_desc`, or `newest`; `q` matches product name, SKU, or category name. | `name`: `product_name ASC, product_id ASC`; `featured`: verified wholesaler first, newest first, then product name and product ID; `price_asc` / `price_desc`: `unit_price` ascending/descending, then product name and product ID; `newest`: `created_at DESC, product_id DESC`. |
| `GET /api/suppliers` | `category_id` positive integer; `verified_only` is `true` or `false` (`true` keeps only verified wholesalers); `sort=name` (default) or `sort=featured`; `q` matches business name, address province, or address city/municipality. | `name`: `business_name ASC, business_id ASC`; `featured`: verified first, active-product count descending, business name, business ID. |
| `GET /api/suppliers/:id/categories` | `q` matches category name. Missing/non-wholesaler supplier is `404`. | `name ASC, category_id ASC` |

```http
GET /api/products?category_id=3&stock_status=in_stock&q=rice&limit=25
```

```json
{
  "items": [{ "product_id": 17, "product_name": "Sample Rice", "stock_status": "in_stock" }],
  "pagination": { "page": 1, "limit": 25, "total_items": 1, "total_pages": 1 }
}
```

```http
GET /api/suppliers?sort=random
```

```json
{ "error": { "message": "sort must be name or featured" } }
```

Both lists reject any `verified_only` value other than `true` or `false` with
`400` (`verified_only must be true or false`). An unknown product `sort`
returns `400` naming the allowed values.

### Orders and invoices

Both endpoints require `buyer` or `wholesaler` (`403` for every other role,
platform admins included). The list is restricted to the caller's active buyer
or wholesaler business before filters are applied. Order and invoice details keep
full `items` arrays; list rows omit `items` and provide `item_count`.

| Endpoint | Filters and search fields | Stable ordering |
| --- | --- | --- |
| `GET /api/orders` | `status` is a valid order status; `q` matches order ID, buyer/wholesaler business name, invoice number, or linked parcel ID. | `created_at DESC, order_id DESC` |
| `GET /api/invoices` | `status` is a valid order status; `q` matches invoice number, order ID, or buyer/wholesaler business name. | `issued_at DESC, invoice_id DESC` |

Valid statuses: `pending`, `accepted`, `preparing`, `shipped`, `delivered`,
`cancelled`, `returned`.

```http
GET /api/orders?status=accepted&q=INV-1024&page=2
```

```json
{
  "items": [{ "order_id": 1024, "status": "accepted", "item_count": 2, "invoice": null }],
  "pagination": { "page": 2, "limit": 10, "total_items": 11, "total_pages": 2 }
}
```

```http
GET /api/invoices?status=not-a-status
```

```json
{ "error": { "message": "status must be a valid order status" } }
```

### Logistics lists

`GET /api/parcels` follows the active-business scope in §3.6a: coordinators
and platform admins see all; a wholesaler sees parcels sent or received by its
active business; a courier sees handling history plus the unassigned pool at
its assigned branch; a buyer-only active business receives an empty envelope
and zero facets. Scope is applied before filters.

| Endpoint | Filters and search fields | Stable ordering |
| --- | --- | --- |
| `GET /api/parcels` | `status` is `Order Created`, `Picked Up`, `Arrived at Branch`, `Departed Branch`, `Out for Delivery`, `Delivery Failed`, `Out for Return`, `Delivered`, `Returned`, or `Cancelled`; `assignment` is `available`, `active`, or `completed`; `courier_id` is a positive courier ID matched against the latest tracking log; `aging=true` selects latest `Order Created` logs scanned more than two days ago (if `status` is supplied, it must be `Order Created`); `stuck=true` selects in-flight parcels (`Order Created`, `Picked Up`, `Arrived at Branch`, `Departed Branch`, `Out for Delivery`, `Out for Return`) whose latest scan is more than two days old (cannot be combined with `status` or `aging`); `q` matches parcel ID, sender business name, or receiver business name. | latest scan time DESC (nulls last), then `parcel_id ASC` |
| `GET /api/branches` | `q` matches branch name, province, city/municipality, or barangay. Active branches only. | `branch_id ASC` |
| `GET /api/couriers` | `q` matches full name, phone number, vehicle type, or assigned branch name. Active couriers only; rows include `active_parcel_count`. | `full_name ASC, courier_id ASC` |

Parcel results add:

```json
"facets": { "assignment_counts": { "available": 4, "active": 7, "completed": 12 } }
```

`courier_id` must be between 1 and 2147483647, matching the database ID column.

Assignment counts are calculated after visibility and the base filters
(`q`, `status`, `courier_id`, `aging`, `stuck`, and `overdue`), but before the selected
`assignment`. Selecting `assignment=available` therefore retains all three
counts for the same scoped/filter-matched set. `available` has no latest courier
and a non-terminal latest status; `active` has a latest courier and non-terminal
status; `completed` has a terminal latest status. `aging=true` uses the latest
tracking log's `scanned_at` timestamp and the same two-day threshold as the
logistics decisions count. `stuck=true` uses the same timestamp and threshold
across all six in-flight statuses; the count exposed by the logistics decisions
endpoint (`stuckParcels`) applies the identical predicate.

`GET /api/parcels?overdue=true` selects parcels with a non-terminal latest
tracking status and an estimated delivery date earlier than today in
`Asia/Manila`. Parcels without a tracking status or ETA are excluded.
The parameter accepts a single `true` or `false` value. It uses the same
predicate as the overdue count on `GET /api/logistics/decisions`.

`GET /api/logistics/decisions` requires a logistics coordinator or platform
admin and includes this delivery summary alongside existing workload counts.

```json
"deliveryPerformance": {
  "periodDays": 30,
  "completedDeliveries": 8,
  "completedWithEta": 6,
  "completedOnTime": 5,
  "overdueInFlight": 3
}
```

Completed deliveries use the latest `Delivered` scan within the last 30
Philippine calendar days, including today. The on-time rate divides
`completedOnTime` by `completedWithEta`. A parcel qualifies as on time when
its delivery date is on or before its ETA. Deliveries without an ETA still
count toward completed volume. The overdue count is a current snapshot
across all dates.

```http
GET /api/parcels?assignment=available&status=Order%20Created&limit=10
```

```json
{
  "items": [{ "parcel_id": "LKO-DEMO-001", "current_status": "Order Created" }],
  "pagination": { "page": 1, "limit": 10, "total_items": 1, "total_pages": 1 },
  "facets": { "assignment_counts": { "available": 1, "active": 0, "completed": 0 } }
}
```

```http
GET /api/parcels?assignment=queued
```

```json
{ "error": { "message": "assignment must be one of available, active, or completed" } }
```

### Unpaginated collections and selector options

These remain arrays because they are bounded reference/config or selector data:

| Endpoint | Array item shape / restriction |
| --- | --- |
| `GET /api/categories` | Authenticated users; category rows with active-product counts, ordered by category name. |
| `GET /api/categories/options` | Authenticated users; `{ category_id, category_name }`, ordered by category name then ID. |
| `GET /api/admin/businesses/options?type=logistics` | Platform admins only; `type=logistics` required; `{ business_id, business_name, business_type }`, ordered by business name then ID. |
| `GET /api/branches/options` | Authenticated logistics readers; active `{ branch_id, branch_name }`, ordered by name then ID. |
| `GET /api/couriers/options` | Authenticated logistics readers; active `{ courier_id, full_name }`, ordered by name then ID. |
| `GET /api/service-tiers` | Authenticated logistics readers; service-tier configuration rows. |

For example, `GET /api/categories/options` returns
`[{ "category_id": 3, "category_name": "Grains" }]`, not an envelope.
`GET /api/admin/businesses/options?type=retail` returns `400` with
`{ "error": { "message": "type must be logistics" } }`.

---

## 1. Inventory Domain

The warehouse-level inventory subsystem (`/api/inventory`, `inventory_items`,
`inventory_transactions`) was phased out in migration `019`. The app never
adopted it: stock is tracked as `products.stock_quantity` and edited through
`/api/products` (§2b). See that section for the shipped stock CRUD.

### 1.1 Inventory batch expiry tracking

Migration `026` adds `inventory_batches` for expiry metadata. Expiry is stored
per batch rather than on `products`, because separate deliveries of one SKU can
expire on different dates. These records do not duplicate quantity:
`products.stock_quantity` remains the authoritative aggregate stock value.

All endpoints require a wholesaler membership (`403` for every other role,
platform admins included). Wholesalers can access only batches belonging to
products owned by their active business; multi-business users select it with
`X-Active-Business`.

**Batch JSON shape:**

```json
{
  "batch_id": 7,
  "product_id": 3,
  "business_id": 2,
  "business_name": "Cebu Fresh Wholesale",
  "product_name": "Fresh Milk 1L",
  "sku": "MILK-1L",
  "batch_number": "LOT-2026-11-A",
  "manufactured_on": "2026-11-01",
  "received_on": "2026-11-05",
  "expires_on": "2026-11-20",
  "depleted_at": null,
  "notes": "Keep refrigerated",
  "days_until_expiry": 10,
  "expiry_status": "expiring_soon",
  "created_at": "...",
  "updated_at": "..."
}
```

`expiry_status` is derived at read time: `depleted` when the batch has been
marked depleted, `expired` before today, `expiring_soon` from today through the
warning window, and `fresh` after it. The warning window defaults to 30 days.

- `GET /api/inventory-batches` — paginated list. Optional filters: `q`,
  `product_id`, `business_id` (must be the active business), `status`, and `days` (0–3650).
  Every list (unfiltered and every `status`, including `depleted`) shows only
  batches whose product is active (`is_active = TRUE`); batches of soft-deleted
  products stay stored but never list.
- `POST /api/inventory-batches` — requires `product_id`, `batch_number`, and
  `expires_on`; optionally accepts `manufactured_on`, `received_on`, and `notes`.
- `PATCH /api/inventory-batches/:id` — updates batch metadata or accepts
  `depleted: true|false`. `product_id` is immutable.
- `DELETE /api/inventory-batches/:id` — removes an incorrectly entered record.

POST and PATCH also accept `?days=` and use it for `expiry_status` in their
response. "Today" for expiry status and the `received_on` default is the
Philippine calendar date (`Asia/Manila`), not the database server's date.

Dates use `YYYY-MM-DD`. `batch_number` must be unique within a product, and
`manufactured_on` cannot be after `expires_on`.
List responses use the standard `items` / `pagination` envelope and include
`expiry_window_days`. Dates and status use the database calendar date. Expiry
checks are advisory; depletion and batch edits do not change product quantities
or automatically allocate or block orders. Existing stock has no inferred
expiry date until a batch is recorded. Soft-deleted products keep their batch
records stored, but those batches no longer appear in inventory-batches lists;
permanently deleting a product cascades to its batches.

---

## 2. Supplier Domain (`/api/suppliers`)

Note: the route name remains `suppliers` for implementation continuity, but in product language this domain primarily represents wholesaler-facing marketplace profiles.

> Suppliers are derived from wholesaler businesses. Supplier upgrade/application is not offered; account type is chosen at `/api/auth/register`. There are no supplier POST/PATCH registration routes.

### 2.1 `GET /api/suppliers` (shipped, Milestone 2)

This is a paginated list. The controlling pagination contract above replaces
the legacy array example in this historical section.

List businesses acting as wholesalers, each with a count of their active products. Roles: `buyer`, `wholesaler` (`403` otherwise; applies to every `/api/suppliers` route).

**Query Parameters (Optional):**

- `q`: ILIKE match on `business_name`
- `category_id`: only suppliers having ≥1 active product in that category (EXISTS)

**Response Body (`200 OK`):**

```json
[
  {
    "business_id": 2,
    "business_name": "Harbor Bulk Trading",
    "city": "Mandaue",
    "address_line": "88 Portside Ave",
    "is_verified": true,
    "product_count": 12
  }
]
```

Supplier upgrade/application is not offered. Account type is chosen at `/api/auth/register`; `POST /api/suppliers` and `PATCH /api/suppliers/:id` are not available.

---

## 2b. Product & Category Domain (`/api/products`, `/api/categories`) - Milestone 2

All endpoints require authentication (`401` unauthenticated). `stock_status` is derived, never stored: `out_of_stock` when `stock_quantity = 0`, `low_stock` at 1–10, `in_stock` above 10. The `stock_status=attention` query filter is not a derived value: it selects active products with 10 or fewer units (0–10), the dashboard restocking cohort. `unit_price` is a decimal string (`NUMERIC(12,2)`).

**Product JSON shape (returned everywhere):** `business_is_verified` mirrors the
owning wholesaler's `is_verified`; `business_city` and `business_province` come
from its primary (lowest `address_id`) address and are `null` when it has none.

```json
{
  "product_id": 1,
  "business_id": 2,
  "business_name": "Harbor Bulk Trading",
  "business_is_verified": true,
  "business_city": "Mandaue",
  "business_province": "Cebu",
  "product_name": "Jasmine Rice 25kg",
  "sku": "RICE-25",
  "description": "...",
  "category_id": 3,
  "category_name": "Grains",
  "unit_price": "1250.00",
  "stock_quantity": 40,
  "stock_status": "in_stock",
  "image_url": "https://...",
  "created_at": "..."
}
```

### 2b.1 `GET /api/categories`

Roles: `buyer`, `wholesaler` (`403` otherwise; same for `/api/categories/options`). Ordered by name.

```json
[{ "category_id": 1, "category_name": "Bakery" }]
```

### 2b.2 `GET /api/products`

This is a paginated list; use the controlling pagination contract above for
its complete filters, response envelope, and ordering.

Roles: `buyer`, `wholesaler` (`403` otherwise). Returns only `is_active = TRUE` products, ordered by `product_name`.

**Query Parameters (all optional, combinable):** `business_id` (int), `category_id` (int), `q` (ILIKE on `product_name`).

### 2b.3 `GET /api/products/:id`

Roles: `buyer`, `wholesaler` (`403` otherwise). `404` if missing or inactive.

### 2b.4 `POST /api/products`

Roles: `wholesaler` (platform admins get `403`: they are never sellers).

**Body:** `product_name` (required, non-empty, ≤100), `unit_price` (required, number ≥ 0), `sku?` (≤50), `description?`, `category_id?`, `stock_quantity?` (integer from 0 to 2,147,483,647, default 0), `image_url?`. Invalid stock quantities return `400` with a message naming `stock_quantity`; the same bounds apply to PATCH, including stock adjustments.

Owning `business_id` comes from the caller's `wholesaler` membership: 0 memberships → `403`; more than 1 → `400` ("multiple wholesaler businesses not supported yet"). A body `business_id` is ignored. Duplicate `sku` → `400`. Returns `201` + the created product (full shape).

### 2b.5 `PATCH /api/products/:id`

Roles: `wholesaler` (own product only). Partial update of the POST fields (not `business_id`). Not owner → `403`. Missing/owner-deleted → `404`. Currently taken-down products remain editable by their owning wholesaler. Returns the updated product.

### 2b.6 `DELETE /api/products/:id`

Roles: `wholesaler` (own product only). Admin DELETE returns `403`. Final owner deletion sets `is_active = FALSE` and clears `removed_at`; it cannot be relisted. Returns `204`; missing/owner-deleted returns `404`.

### 2b.7 `POST /api/admin/products/:id/takedown`

Platform admin only (`403` otherwise). Body: `{ "reason": "Required non-empty explanation" }`; missing/blank/non-string reason returns `400`. In one transaction, sets `is_active = FALSE`, `removed_by` to the admin, `removal_reason` to the trimmed reason, and `removed_at` to now, and notifies the owning business with type `warning`. Returns `200` with product_id, business_id, product_name; missing or inactive product returns `404` without changes.

### 2b.8 `POST /api/products/:id/relist`

Owning wholesaler only. Only a currently taken-down product (`removed_at IS NOT NULL`) can be relisted. Sets `is_active = TRUE` and clears `removed_at`, retaining `removed_by` and `removal_reason` as the prior strike. Returns `200` with the product; active-SKU conflict returns `409` with instructions to edit the SKU. Missing/owner-deleted returns `404`; an already-active product returns `409`.

Product GET and PATCH expose currently removed rows only to their owning wholesaler. Product lists include currently removed rows owned by the caller's active wholesaler business, with or without a `business_id` filter; non-owner reads remain active-only. Product responses include `is_active`, `removed_by`, `removal_reason`, and `removed_at`. Owner-deleted rows stay invisible.


---

## 2c. Orders & Invoices Domain (`/api/orders`, `/api/invoices`) - Milestone 3

All endpoints require authentication (`401` unauthenticated). Roles: `buyer` or `wholesaler`; every read (`GET` orders and invoices) returns `403` to platform admins and logistics/courier-only users, because order contents are confidential to the two parties. `PATCH /api/orders/:id/status` additionally admits `platform_admin` for the override below.

Order status lifecycle is server-enforced:

`pending → accepted | cancelled`, `accepted → preparing`, `preparing → shipped`, `shipped → delivered | returned`.

Invalid skips/backwards transitions return `400`. Buyers may cancel only their own pending orders. Wholesalers may accept/reject and advance only incoming orders for their business **up to `shipped`**. The terminal `delivered` and `returned` outcomes are tracking-driven: an authorized `Delivered` or `Returned` scan on the linked parcel performs the corresponding order transition (see §3.6). Wholesalers requesting either outcome get `403`. Platform admins cannot read orders or invoices and never place orders or perform seller transitions (`accepted`, `preparing`, `shipped` → `403`). They may set only `delivered` or `returned` (logistics override for stuck parcels) and `cancelled` (governance), still subject to the lifecycle table; a manual `returned` override notifies both businesses with generic failed-delivery wording. An admin override responds with `{ "order_id", "status" }` only, never the order's items.

**Order JSON shape:**

```json
{
  "order_id": 1,
  "buyer_business_id": 1,
  "buyer_business_name": "Sunrise Retail Cooperative",
  "wholesaler_business_id": 2,
  "wholesaler_business_name": "Harbor Bulk Trading",
  "status": "pending",
  "tier_id": 1,
  "total": "351.00",
  "merchandise_subtotal": "301.00",
  "delivery_fee": "50.00",
  "tier_name": "Standard",
  "estimated_days": 3,
  "created_at": "2026-07-05T12:00:00.000Z",
  "updated_at": "2026-07-05T12:00:00.000Z",
  "items": [
    {
      "order_item_id": 1,
      "product_id": 10,
      "product_name": "Premium Pork Belly 5kg",
      "sku": "HBT-PORK-01",
      "quantity": 2,
      "unit_price_snapshot": "150.50",
      "line_total": "301.00"
    }
  ],
  "delivery_address": {
    "label": "Main store",
    "street_address": "123 Rizal Street",
    "barangay": "Barangay Centro",
    "city_municipality": "Cebu City",
    "province": "Cebu",
    "postal_code": "6000"
  },
  "invoice": null
}
```

`total`, `unit_price_snapshot`, and `line_total` are decimal strings from PostgreSQL `NUMERIC`.

Order detail and order-mutation responses include `merchandise_subtotal`, `delivery_fee`, `tier_name`, `estimated_days`, and `delivery_address`, while paginated list rows remain lean and omit them. `merchandise_subtotal` and `delivery_fee` are decimal strings that sum to `total`; `tier_name` and `estimated_days` come from the order's service tier (`null` when unavailable). `delivery_address` contains the buyer business's current canonical logistics address—the address checkout makes default before order placement—or `null` when unavailable. This is not an immutable historical snapshot; changing the canonical address later changes what existing order details return.

### 2c.1 `GET /api/orders`

This is a paginated list. Its legacy row example below predates the rollout:
list rows now have `item_count` rather than `items`; details keep `items`.

Returns visible orders:

- buyers: orders for their buyer business
- wholesalers: incoming orders for their wholesaler business

```json
[
  {
    "order_id": 1,
    "buyer_business_name": "Sunrise Retail Cooperative",
    "wholesaler_business_name": "Harbor Bulk Trading",
    "status": "accepted",
    "parcel_id": "LKO-00000001",
    "total": "240.00",
    "items": [],
    "invoice": {
      "invoice_id": 1,
      "invoice_number": "INV-1-1783253000000",
      "total": "240.00",
      "issued_at": "2026-07-05T12:05:00.000Z"
    }
  }
]
```

`parcel_id` is the order's auto-created parcel, or `null` before the order ships. It backs the buyer's "Track parcel" modal, which then reads the parcel via `GET /api/parcels/:id` (§3.6a). Exposed on both `GET /api/orders` (what the Orders UI consumes) and `GET /api/orders/:id`.

### 2c.2 `GET /api/orders/:id`

Returns one visible order (same shape as the list rows above, including `parcel_id`). Missing, non-numeric, or not-owned orders return `404`.

### 2c.2a `GET /api/orders/summary`

Buyer spending summary for the caller's ACTIVE business (issue #92). Roles: the active business must hold the `buyer` role — wholesalers, logistics callers, and platform admins (no memberships) get `403`. Declared before `GET /api/orders/:id`, so `summary` is never read as an order id.

Optional query: `period` ∈ `30d | all` (default `30d` when absent). A repeated `period` (array), a blank value, or any other value returns `400` ("period must be 30d or all"). `30d` covers the last 30 Manila calendar days including today.

```json
{
  "period": "30d",
  "window": { "from": "2026-11-02", "to": "2026-12-01" },
  "total_spend": "760.00",
  "order_count": 3,
  "top_wholesaler": { "business_id": 12, "business_name": "Harbor Bulk Trading", "total_spend": "410.00" },
  "excluded_statuses": ["cancelled", "returned"]
}
```

Orders count toward the summary only when the active business is the buyer and the status is not in `excluded_statuses`. `total_spend` is the decimal-string sum of per-order value (`SUM(quantity * unit_price_snapshot)` + the order's tier `base_fee`), the same formula as the `total` on `GET /api/orders` rows, so the "all" period reconciles with the eligible orders on that list. `window` is `null` for `period=all`. `top_wholesaler` is the wholesaler business with the highest eligible spend (tie broken by `business_name` ascending) or `null` when there are no eligible orders.

### 2c.3 `POST /api/orders`

Roles: `buyer` or `wholesaler` (the active business is the buyer). Platform admins get `403`.

Owning `buyer_business_id` comes from the caller's buyer membership: 0 memberships → `403`; more than 1 → `400` ("multiple buyer businesses not supported yet"). Order items must reference active products, all from one wholesaler business. Product prices are snapshotted into `order_items.unit_price_snapshot` when the order is created. Placing the order decrements each product's `stock_quantity` in the same transaction. If any line lacks enough stock, the request returns `400` and neither the order nor stock changes.

**Location pin gate (Sprint 13):** placing an order requires the buyer business to be pinned - its canonical logistics address (`businesses.logistics_address_id`, §5) must have both coordinates. Unpinned buyer → **`409`** with message `Pin your business location in Settings before placing orders`. The frontend treats a `409` from this endpoint as the pin gate and links to Settings.

**Body:**

```json
{
  "items": [
    { "product_id": 10, "quantity": 2 },
    { "product_id": 11, "quantity": 1 }
  ]
}
```

Returns `201` + the created order.

### 2c.4 `PATCH /api/orders/:id/status`

Roles: `buyer`, `wholesaler`, or `platform_admin` (admin limited to `delivered`, `returned`, `cancelled`; see §2c).

**Body:**

```json
{ "status": "accepted" }
```

```json
{ "status": "shipped", "weight_kg": 8.5, "dimensions": "40x30x20 cm" }
```

Accepting an order generates exactly one invoice and does not change `stock_quantity` again. Cancelling an order (including a shipped-order cancel) adds each line's quantity back. `returned` does not restock; the wholesaler adjusts `stock_quantity` manually. Rejecting an order uses status `cancelled`.

Marking an order `shipped` **requires** `weight_kg` (a number > 0; missing or non-positive → `400`) and accepts optional `dimensions`. Shipping auto-creates a parcel (`order_id` set, migration 009) plus its payment row and an `'Order Created'` tracking log; the parcel then appears in the courier pickup pool (§3.1). ETA derives from the service tier's `estimated_days`. `parcels.declared_value` is the frozen order-item subtotal; `parcels.shipping_fee` comes from the tier pricing trigger (base + weight + distance components - the same formula as standalone bookings; an earlier revision of this document wrongly claimed `total_distance_km` stays `NULL` and the fee is `base_fee` only). The auto-created payment is `Online`/`'Paid'` at ship time (§3.3).

**Distance & routing (Sprint 13):** `parcels.total_distance_km` is **server-computed** - direct origin → destination Haversine between the two canonical business addresses. The request field `total_distance_km` is removed from this contract and ignored if sent (before Sprint 13 lands, the interim code still requires it from the client). Parcel origin = the wholesaler business's canonical logistics address; destination = the buyer business's canonical logistics address (§5) - replacing the previous first-address pick. The initial branch comes from the shared nearest-available-branch resolver (§3.3).

**Ship pin gates (Sprint 13, `409` + full rollback - order stays `preparing`, no parcel/payment/tracking rows):**

- Wholesaler business unpinned → `409`, message `Pin your business location in Settings before shipping orders`.
- Buyer canonical address missing or unpinned at ship time (defensive - buyers are normally gated at order placement) → `409`, message `Buyer business has no pinned location`.

Returns the updated order.

### 2c.5 `GET /api/invoices`

This is a paginated list. Its legacy row example below predates the rollout:
list rows now have `item_count` rather than `items`; details keep `items`.

Returns visible invoices:

- buyers: invoices for their buyer business
- wholesalers: invoices for their fulfilled orders

```json
[
  {
    "invoice_id": 1,
    "invoice_number": "INV-1-1783253000000",
    "order_id": 1,
    "order_status": "accepted",
    "buyer_business_id": 1,
    "buyer_business_name": "Sunrise Retail Cooperative",
    "wholesaler_business_id": 2,
    "wholesaler_business_name": "Harbor Bulk Trading",
    "total": "240.00",
    "issued_at": "2026-07-05T12:05:00.000Z",
    "items": []
  }
]
```

### 2c.6 `GET /api/invoices/:id`

Returns one visible invoice with item rows. Missing, non-numeric, or not-owned invoices return `404`.

---

## 3. Logistics Domain (course deliverable - Sprint 2-CD)

Exposes the CIS 2104 courier subsystem (migrations 002/003) for the demo UI. Money and measurement fields are JSON numbers. `current_status` is always derived from the latest `tracking_logs` row, never stored on the parcel (see `docs/LINKO_ERD.md`). Since migration 009 a parcel may carry a nullable `order_id` linking it to the marketplace order that spawned it.

### 3.1 `GET /api/parcels`

This is a paginated list with `facets.assignment_counts`; the controlling
pagination contract above replaces the legacy array example in this section.

List parcels with derived current status, most recently scanned first. Row visibility by role: coordinators/admins see all; wholesalers see parcels their businesses send or receive; couriers see parcels they have handled plus the unassigned pickup pool for their assigned handling branch (latest log has no courier and its `branch_id` matches the courier's `assigned_branch_id`, including NULL-to-NULL for branchless couriers).

**Response Body (`200 OK`):**

```json
[
  {
    "parcel_id": "LKO-0005",
    "sender": { "business_id": 5, "full_name": "Fishy Friends" },
    "receiver": { "business_id": 7, "full_name": "Marielle Ocampo" },
    "tier_name": "Express",
    "weight_kg": 6.2,
    "shipping_fee": 318.15,
    "estimated_delivery_date": "2026-07-04",
    "current_status": "Out for Delivery",
    "last_scanned_at": "2026-07-05T09:47:21.662Z",
    "failed_attempts": 0,
    "return_triggered": false
  }
]
```

`failed_attempts` is the derived count of `'Delivery Failed'` tracking rows for the parcel (never stored on the parcel row); the courier dashboard uses it to gate the retry vs return-leg actions.

`return_triggered` is a derived boolean: `true` once the parcel has 3 `'Delivery Failed'` rows **or** any `'Delivery Failed'` row with a hard-reason remark (`'Bad address'` or `'Delivery refused'`), otherwise `false`. It is the single flag the courier UI reads to switch from retry to return-leg actions.

Failure-reason contract: a `POST .../tracking` submission with `status_update = 'Delivery Failed'` requires `remarks` to be exactly one of `Receiver unavailable`, `Delivery refused`, or `Bad address` (`400` otherwise). Soft reason (`Receiver unavailable`) retries up to 3 attempts; hard reasons (`Bad address`, `Delivery refused`) open the return leg on the first fail. On the buyer/receiver-only parcel detail view, the tracking timeline is truncated at and including the triggering `'Delivery Failed'` row - the internal return leg is hidden.

### 3.2 `GET /api/parcels/:id`

Parcel detail with full tracking timeline (oldest first). `404` if unknown. `branch_name` on each tracking history row is the dispatch/handling branch for that event. The UI should not treat it as a literal physical "at this hub" location for every status.

**Response Body (`200 OK`):**

```json
{
  "parcel_id": "LKO-0001",
  "sender": { "business_id": 1, "full_name": "John's Pork", "phone_number": "0917-555-0101" },
  "receiver": { "business_id": 7, "full_name": "Marielle Ocampo", "phone_number": "0918-555-0107" },
  "tier": { "tier_id": 2, "tier_name": "Express", "estimated_days": 2 },
  "origin_address": {
    "province": "Cebu",
    "city_municipality": "Cebu City",
    "barangay": "Mabolo",
    "street_address": "12 Pork Ave",
    "postal_code": "6000"
  },
  "destination_address": {
    "province": "Cebu",
    "city_municipality": "Cebu City",
    "barangay": "Lahug",
    "street_address": "Unit 4B, Gorordo Ave",
    "postal_code": "6000"
  },
  "weight_kg": 3.5,
  "dimensions": "40x30x20 cm",
  "declared_value": 2450,
  "shipping_fee": 235.9,
  "total_distance_km": 12.4,
  "estimated_delivery_date": "2026-07-01",
  "payment": { "method": "Prepaid", "payment_status": "Paid", "amount": 2685.9, "paid_at": "2026-06-26T15:47:21.662Z" },
  "current_status": "Delivered",
  "latest_courier_id": 1,
  "latest_branch_id": 1,
  "tracking_history": [
    {
      "status_update": "Order Created",
      "branch_name": "Cebu Hub",
      "courier_name": null,
      "remarks": "Booking confirmed",
      "scanned_at": "2026-06-26T15:47:21.662Z"
    }
  ],
  "planned_route": [
    { "stop_order": 1, "stop_type": "origin",      "branch_id": null, "label": "John's Pork",    "latitude": 10.3444, "longitude": 123.9137 },
    { "stop_order": 2, "stop_type": "branch",      "branch_id": 1,    "label": "Cebu Hub",       "latitude": 10.3243, "longitude": 123.9234 },
    { "stop_order": 3, "stop_type": "destination", "branch_id": null, "label": "Marielle Ocampo", "latitude": 10.3283, "longitude": 123.8988 }
  ]
}
```

**`declared_value` confidentiality:** the field is present only when the caller's active business is the parcel's sender or receiver. Coordinators, couriers, and platform admins receive the same object without it and without `shipping_fee`, and their `payment` is reduced to `{ "payment_status", "amount_to_collect" }` (the COD amount, `0` for prepaid/online) so goods value cannot be derived. `GET /api/parcels` likewise omits `shipping_fee` for non-party rows. Weight, dimensions, addresses, contacts, tracking, and route are unchanged.

**`planned_route` (Sprint 13):** the immutable route snapshot from `parcel_route_stops`, ordered by `stop_order` (1 = origin, 2 = branch, 3 = destination). `stop_type` ∈ `origin | branch | destination`; `branch_id` is non-null only on the branch stop. `latitude`/`longitude` are JSON numbers or `null` (a NULL-coordinate stop is kept in the array but rendered without a map marker). The array is **`[]`** when no snapshot exists (parcel created branchless and never assigned) - the UI renders an explanatory empty state. Planned stops are display-only reference data and are never mixed into `tracking_history`; actual tracking (hub transfers, reassignment, return leg) diverges freely and never rewrites the snapshot.

### 3.3 `POST /api/parcels`

Book a parcel. The database fills `shipping_fee` (tier pricing trigger) and `payments.amount` (goods + shipping). Also writes the first `'Order Created'` tracking log. `payment_status` is **method-honest**: `Prepaid` / `Online` insert as `'Paid'` with `paid_at` set at booking; `COD` starts `'Pending'` and settles later on the terminal tracking scan (§3.6). The payment→dispatch gate is modeled, not enforced (course-deliverable scope).

**Request Body:**

```json
{
  "sender_id": 1,
  "receiver_id": 7,
  "tier_id": 1,
  "origin_address_id": 1,
  "destination_address_id": 7,
  "weight_kg": 2.5,
  "dimensions": "30x20x15 cm",
  "declared_value": 1000,
  "payment_method": "COD"
}
```

`dimensions` and `declared_value` (defaults 0) are optional. `payment_method` ∈ `COD | Prepaid | Online`. Missing fields / bad references → `400`.

**Sprint 13 changes to this contract:**

- `total_distance_km` is removed from the request (ignored if sent). The server computes it as the direct origin → destination Haversine between the two addresses and feeds it to the fee trigger.
- **Address ownership is validated:** `origin_address_id` must belong to `sender_id` and `destination_address_id` to `receiver_id`; a foreign address ID → `400`.
- **Pin gate:** both addresses must have coordinates. Either endpoint unpinned → **`409`**, message `Origin and destination addresses must have coordinates before booking`.
- **Branch assignment** uses the shared resolver: Haversine nearest branch among branches that are `is_active`, `is_available`, and have pinned addresses (`ORDER BY distance ASC, branch_id ASC`); if no candidate, case/whitespace-insensitive city match against active + available branches (`ORDER BY branch_id`); if neither resolves, `branch_id = NULL` on the `'Order Created'` log for manual coordinator assignment - assignment miss never fails the booking. When a branch resolves, the parcel's immutable `planned_route` snapshot (§3.2) is created in the same transaction; a branchless parcel gets its snapshot when a coordinator first assigns a branch via the tracking route (§3.6).

**Response Body (`201 Created`):**

```json
{
  "parcel_id": "LKO-73912645",
  "shipping_fee": 115,
  "declared_value": 1000,
  "estimated_delivery_date": "2026-07-10",
  "current_status": "Order Created"
}
```

### 3.4 `GET /api/service-tiers`

```json
[
  { "tier_id": 1, "tier_name": "Standard", "base_fee": 50, "base_rate_per_kg": 20, "rate_per_km": 2, "estimated_days": 5 }
]
```

### 3.4.1 `PUT /api/service-tiers/:id`

Roles: `platform_admin` (edit existing tier pricing and SLAs).

**Request Body:**

```json
{
  "tier_name": "Standard Edit",
  "base_fee": 50,
  "base_rate_per_kg": 25,
  "rate_per_km": 3,
  "estimated_days": 4
}
```

**Response (200 OK):** Matches the GET shape (returns the updated tier).
```json
{ "tier_id": 1, "tier_name": "Standard Edit", "base_fee": 50, "base_rate_per_kg": 25, "rate_per_km": 3, "estimated_days": 4 }
```

Duplicate `tier_name` returns `409`.

### 3.4.2 `POST /api/service-tiers`

Roles: `platform_admin`. Same request body and validation as `PUT`. Returns `201` with the new tier in the GET shape. Duplicate `tier_name` returns `409`.

### 3.4.3 `DELETE /api/service-tiers/:id`

Roles: `platform_admin`. Returns `204`. Returns `409` when any order or parcel uses the tier, or when it is the last remaining tier; `404` when it does not exist.


### 3.5 (removed)

`GET /api/businesses` was deleted with the standalone booking surface; it fed only the retired book-a-parcel form. Section number retained so later references (§3.6) stay stable.

### 3.6 `POST /api/parcels/:id/tracking`

Roles: `courier`, `logistics_coordinator`, `platform_admin`. Appends a tracking scan; the parcel's `current_status` becomes this scan.

**Request Body:**

```json
{ "status_update": "Picked Up", "remarks": "optional", "branch_id": null, "courier_id": null }
```

`status_update` is one of `Order Created | Picked Up | Arrived at Branch | Departed Branch | Out for Delivery | Delivery Failed | Out for Return | Delivered | Returned | Cancelled`; anything else returns `400`. `Cancelled` is coordinator/admin-only (`400` for couriers), blocked once the parcel is already terminal, and requires non-empty `remarks` as the cancellation reason (`400` otherwise).

Courier identity is server-side: a courier caller's scan is stamped with their own linked `couriers.user_id` row and assigned handling branch, and any body `courier_id` / `branch_id` is ignored (a courier without a linked row gets `403`). Admin "create courier user" inserts the linked `couriers` row in the same transaction as the user account, so this link always exists for newly provisioned couriers. Coordinators/admins may pass an explicit `courier_id` and `branch_id` (or none). If no branch is supplied, the API carries forward the latest non-null branch for that parcel; if no courier is supplied by a coordinator/admin, the scan deliberately unassigns the parcel back to that branch pool — except on dispatch legs: `Out for Delivery` and `Out for Return` require an explicit `courier_id`, and omitting it on those statuses returns `400` (`courier_id is required for Out for Delivery` / `courier_id is required for Out for Return`) without appending a scan. A courier's first scan on a pool parcel (`Picked Up`) is the claim that assigns it to them. The `suggested_courier_id` field on the parcel detail is advisory only (least-loaded active courier at the current branch): it never represents the current assignment and is never applied automatically — assignment happens only through an explicit `courier_id` on a scan.

Courier-role updates follow an explicit **transition map** (migration 020 - the flow is non-linear, so the old forward-only integer rank is gone). Couriers cannot initialize parcels with a missing tracking status; those require coordinator review. Unknown statuses expose no courier actions and updates are rejected. Coordinators/admins retain initialization for legacy parcels with no tracking history:

```
Order Created     → Picked Up
Picked Up         → Arrived at Branch | Out for Delivery
Arrived at Branch → Departed Branch | Out for Delivery       (fail count < 3)
Departed Branch   → Arrived at Branch | Out for Delivery
Out for Delivery  → Delivered | Delivery Failed
Delivery Failed   → Out for Delivery      (fail count < 3)   [retry]
                  → Arrived at Branch     (fail count >= 3)  [locked return leg]
Arrived at Branch → Out for Return        (fail count >= 3; only move)
Out for Return    → Returned              (fail count >= 3; only move)
Delivered / Returned / Cancelled → terminal
```

The fail count is derived from `tracking_logs` (never stored on `parcels`) and gates the transition; it never auto-writes `Returned`. After the 3rd fail, the parcel enters a one-way path: branch arrival, `Out for Return`, then physical handoff to the sender as `Returned`. Direct `Arrived at Branch → Returned`, redelivery, and hub departure are invalid on the return leg. A courier cannot submit `Cancelled` and cannot append any update after `Delivered` or `Returned`; a move not on an edge returns `400`. Coordinators/admins follow the same movement map and retain `Cancelled` as their operational correction.

**Automatic terminal proof:** for courier callers, `Delivered` generates `courier full_name → receiver business_name`; `Returned` generates `courier full_name → sender business_name`. Any client-sent courier remarks on those terminal scans are replaced. `Arrived at Branch` generates `Arrived at {branches.branch_name}` and `Departed Branch` generates `Departed from {branches.branch_name}`, using the scan's resolved `branch_id`. `Out for Return` is non-terminal and carries the fixed one-tap movement remark. `Delivery Failed` carries a canned failure reason. Coordinators and platform admins retain manual remarks on every status, including the branch checkpoints.

**Payment settlement:** a scan on a parcel whose payment is `COD` and still `Pending` settles inside the same transaction - `Delivered → 'Paid'`, `Returned`/`Cancelled → 'Failed'`. Non-COD payments settle at booking (§3.3); no refund path on cancellation.

Side effects on a parcel with an `order_id` (transactional, all roles): `Delivered` → order `delivered`, notifies buyer. `Returned` → order `returned`, notifies wholesaler. `Cancelled` → order `cancelled`, notifies both buyer and wholesaler. All three guard on the order still being `shipped`. `PATCH /api/orders/:id/status` separately allows `platform_admin` to force `shipped → cancelled` directly (never buyer/wholesaler) - order-status only, no parcel/payment cascade.

**Response Body (`201 Created`):** the inserted `tracking_logs` row.

### 3.6a Buyer read scope on `GET /api/parcels/:id`

`GET /api/parcels/:id` gains a **buyer** scope: a buyer may read a single parcel when its `receiver_id` is one of their buyer businesses - this backs the read-only "Track parcel" modal on the Orders screen. As with every other role, an out-of-scope parcel returns **404** (existence is not leaked), and the internal `sender_id` / `receiver_id` fields are stripped from the response.

The parcel **list** (`GET /api/parcels`) stays **operator-only**: a buyer-only caller receives an empty list - buyers can never enumerate parcels, only read their own delivery by id. The tracking **write** route (§3.6) is unchanged and still excludes `buyer`. A business is exactly one of buyer or wholesaler; a user holding both roles does so via two distinct businesses, and only the active business's roles apply to a given request.

### 3.7 Branches (`/api/branches`)

`GET /api/branches` is a paginated list; its legacy array example below is a
single item shape only. Pagination/filter details are in the controlling contract.

`GET /api/branches` - any authenticated logistics reader. Active branches with their address, joined for display. Sprint 13 adds `address_id`, `postal_code`, `latitude`, `longitude` (JSON numbers or `null` - `NUMERIC` is cast to `float8`), and `is_available`.

```json
[
  { "branch_id": 1, "branch_name": "LINKO Cebu Central Hub", "contact_number": "+639170000001",
    "address_id": 4, "province": "Cebu", "city_municipality": "Cebu City", "barangay": "Lahug",
    "street_address": "1 Hub St", "postal_code": "6000",
    "latitude": 10.3243, "longitude": 123.9234, "is_available": true }
]
```

`is_available` gates **new automatic assignment only** (§3.3 resolver). It never blocks manual coordinator assignment via §3.6, never blocks status transitions on in-flight parcels, and toggling it never unassigns couriers. Retirement stays with `is_active`/DELETE below.

`POST /api/branches` - roles: `logistics_coordinator`, `platform_admin`. Transactional: inserts an `addresses` row then the `branches` row referencing it. Sprint 13 adds optional `latitude`/`longitude` to the body - both or neither (shared coordinate validator: finite numbers or numeric strings; latitude ∈ [-90, 90], longitude ∈ [-180, 180]; exact (0,0) rejected; one-sided pair rejected; violations → `400`). New branches start `is_available: true`. Issue #88 adds shape validation for supplied optional text: `contact_number` must carry **7-15 digits** once spaces, hyphens, parentheses, and `+` are stripped (the submitted formatted value is stored verbatim, only trimmed); `postal_code` must be **exactly 4 digits**. Blank (`""`) and `null` stay allowed for these optional fields. Violations → field-specific `400` (`contact_number must contain 7 to 15 digits …`, `postal_code must be exactly 4 digits`).

**Request Body:**

```json
{ "branch_name": "New Branch", "contact_number": "+639170000009",
  "province": "Cebu", "city_municipality": "Mandaue", "barangay": "Centro",
  "street_address": "2 Test St", "postal_code": "6014",
  "latitude": 10.3236, "longitude": 123.9223 }
```

**Response (`201 Created`):** the created branch in the `GET` row shape (plus `is_active: true`).

`PATCH /api/branches/:id` - **Sprint 13, new.** Roles: `logistics_coordinator`, `platform_admin`. Partial update; omitted keys unchanged. Editable: `branch_name`, `contact_number`, `is_available` (boolean), and the address fields (`province`, `city_municipality`, `barangay`, `street_address`, `postal_code`, `latitude`, `longitude`). Branch row and its referenced `addresses` row are updated in one transaction. Coordinates follow the shared validator above; `contact_number` and `postal_code` follow the same supplied-value shape rules as POST (7-15 digits / exactly 4 digits); an explicit `latitude: null, longitude: null` pair unpins the branch (it then drops out of Haversine candidacy). Editing a branch address never rewrites existing parcels' `planned_route` snapshots. **`400`** on validation failure; **`404`** if no active branch with that id.

**Response (`200 OK`):** the updated branch in the `GET` row shape.

`DELETE /api/branches/:id` - roles: `logistics_coordinator`, `platform_admin`. Soft delete (`is_active = false`); parcel history is preserved. **`409`** if the branch's unassigned pool still holds live (non-terminal) parcels - reassign them first. On success it also unassigns (`assigned_branch_id = NULL`) any couriers pointing at the branch. Returns **`204`** (or `404` if not found/already inactive).

### 3.8 Couriers (`/api/couriers`)

`GET /api/couriers` is a paginated list; its legacy array example below is a
single item shape only. Pagination/filter details are in the controlling contract.

Couriers are **created only via `POST /api/admin/users` with `kind = "courier"`** (§4) - that path mints the login and the linked `couriers` row (with optional logistics fields) in one transaction. There is no `POST /api/couriers`.

`GET /api/couriers` - any authenticated logistics reader. Active couriers.

```json
[
  { "courier_id": 1, "full_name": "Cory Dela Cruz", "phone_number": "+639170000004",
    "vehicle_type": "Motorcycle", "assigned_branch_id": 1 }
]
```

`PATCH /api/couriers/:id` - roles: `logistics_coordinator`, `platform_admin`. Edits an existing courier's logistics fields. `full_name` is **not** editable (it mirrors the linked user account).

**Request Body (all optional, partial update):**

```json
{ "phone_number": "+639170000010", "vehicle_type": "Van", "assigned_branch_id": 2 }
```

Omitted keys are left unchanged. An explicit `"assigned_branch_id": null` unassigns the courier from any branch. A non-null `assigned_branch_id` that does not reference an **active** branch returns **`400`**.

**Response (`200 OK`):** the updated courier in the `GET` shape. **`404`** if no active courier with that id.

`DELETE /api/couriers/:id` - roles: `logistics_coordinator`, `platform_admin`. Soft delete (`is_active = false`); tracking history is preserved. The `:id` must be a positive 32-bit integer or the request is rejected with **`400`**. The courier's active-load count (same latest-tracking-log definition as `GET /api/couriers`) is checked in the same transaction: while the courier still holds active (non-terminal) parcels the delete is refused with **`409`** ("Cannot delete courier: N active parcel(s); reassign them first."). Returns **`204`** (or `404` if not found/already inactive).

## 4. Admin Domain (`/api/admin`)

Every route is mounted behind `requireAuth` + `requireGlobalRole("platform_admin")` - non-admins get `403`, unauthenticated get `401`.

### 4.1 `GET /api/admin/users`

This is a paginated list; the legacy array below illustrates an individual item
only. Use the controlling pagination contract for the response envelope.

All users with aggregated business memberships, newest first.

Optional filter: `is_active=true|false` on the account status. Missing means no filter; a repeated `is_active` or a value other than `true`/`false` returns `400`.

```json
[
  { "user_id": 7, "full_name": "Jane Dela Cruz", "email": "jane@linko.test",
    "global_role": null, "is_active": true, "created_at": "2026-07-17T00:00:00.000Z",
    "memberships": [ { "business_id": 1, "business_name": "Cebu Fresh Wholesale", "role": "courier" } ],
    "courier_profile": null }
]
```

Each row also carries a nullable `courier_profile` sourced from the user's
`couriers` row (active row preferred, else the most recent one): `{ courier_id,
is_active, phone_number, vehicle_type, assigned_branch_id }`, or `null` when the
user has no couriers row. Admin UIs use it to flag active courier-role users
whose profile is missing or soft-deleted ("Missing courier profile") and to
prefill remediation. The admin operations `activeCouriers` count keeps counting
`couriers.is_active = true` rows, so a flagged user is absent from both the
couriers list and that count until remediated.

### 4.2 `POST /api/admin/users`

Create a privileged user. `kind` ∈ `logistics_coordinator | courier | platform_admin` (buyers/wholesalers self-register).

`business_id` handling depends on `kind`:

- **`logistics_coordinator`** - **required**; inserts a membership row on that business. Missing/invalid → `400`. Admin UIs should offer only `business_type = 'logistics'` businesses (filter client-side; §4.4 intentionally returns all businesses).
- **`courier`** - **ignored if sent.** Couriers are staff of the canonical `LINKO Logistics` org, which the server resolves by name (migration 022); the membership always lands there. If that business is missing → `500`.
- **`platform_admin`** - takes no business; no membership row.

**Request Body:**

```json
{ "full_name": "Jane Dela Cruz", "email": "jane@linko.test", "password": "min8chars",
  "kind": "courier",
  "phone_number": "+639170000010", "vehicle_type": "Motorcycle", "assigned_branch_id": 1 }
```

The last three fields are **courier-only** and all optional; they populate the linked `couriers` row (ignored for other kinds). `assigned_branch_id` must reference an active branch or the whole create rolls back with **`400`**. `409` on duplicate email; `400` on missing/invalid fields or a password under 8 characters.

**Response (`201 Created`):** the created user (`user_id`, `full_name`, `email`, `global_role`, `is_active`, `created_at`, `memberships: []`).

### 4.3 `PATCH /api/admin/users/:id`

Body `{ "is_active": boolean }`. Deactivating (`false`) also deletes the user's live sessions so the lockout is immediate. **Response (`200 OK`):** the updated user. `404` if not found.

`400` when an admin targets their own account ("Platform admins cannot
deactivate their own account."), and - defense-in-depth - when the target is a
`platform_admin` who is (or would be) the last active platform administrator
("Cannot deactivate the last active platform administrator."). The update and
the session deletion run in one transaction with the target row locked, and
concurrent deactivations are serialized by a transaction-scoped advisory lock
so two racing admins can never disable the final active account.

### 4.3b `POST /api/admin/users/:id/courier-profile`

Remediates a user flagged with a missing courier profile (see §4.1). Body:
`{ "phone_number": string (required, trimmed non-empty, at most 20 characters),
"vehicle_type": string (required, trimmed non-empty, at most 30 characters),
"assigned_branch_id"?: number }` - when
supplied/non-null the branch must reference an active branch, else **`400`**.

The target must be an active user holding the `courier` business role, else
**`400`** ("Courier profiles can only be saved for active users with the
courier role."). One transaction, target user row locked:

- an **active** couriers row already exists → **`409`** ("This user already has
  an active courier profile.");
- an **inactive** (soft-deleted) row exists → it is updated with the supplied
  phone/vehicle/branch and `is_active` is set back to `true` (the remediation
  path for seeded soft-deleted profiles);
- **no row** exists → one is inserted from the user's `full_name` with the
  supplied fields, `is_active = true`.

Business memberships and login credentials are never touched (courier
memberships already live on the canonical `LINKO Logistics` business,
migration 022), and the `uq_couriers_user_active` partial unique index stays
the writer-side guard against duplicate active profiles (a lost race surfaces
as `409`). **Response (`200 OK`):** the saved profile in the same shape as the
§4.1 `courier_profile` object: `{ courier_id, is_active, phone_number,
vehicle_type, assigned_branch_id }`.

### 4.4 `GET /api/admin/businesses`

This is a paginated list; the legacy array below illustrates an individual item
only. Use the controlling pagination contract for the response envelope.

All businesses with a summary of their member users, newest first. Drilldown
filters: `type` (a known business type), `is_verified=true|false`, and
`from`/`to` (YYYY-MM-DD; compared against the Manila calendar day of
`businesses.created_at`, matching the analytics `newInPeriod` window). Every
filter must occur once; `from` must not be later than `to`; the count and
page queries always apply identical conditions.

```json
[
  { "business_id": 1, "business_name": "Cebu Fresh Wholesale", "business_type": "wholesaler",
    "is_verified": true, "created_at": "2026-07-17T00:00:00.000Z",
    "members": [ { "user_id": 3, "full_name": "Owner", "email": "wholesaler@linko.test", "role": "wholesaler" } ] }
]
```

### 4.5 `PATCH /api/admin/businesses/:id`

Body `{ "is_verified": boolean }`. **Response (`200 OK`):** the updated business. `404` if not found.

### 4.6 `GET /api/admin/analytics`

Platform-wide aggregates for the admin analytics panel (issue #78); see the
controlling "Platform analytics (admin)" contract above for the payload and
semantics. No active-business membership is required: platform admins hold no
memberships, so no `X-Active-Business` scoping applies.

---

## 5. Business Location Settings & Session Location State (Sprint 13)

The canonical logistics location of a business is the `addresses` row referenced by `businesses.logistics_address_id` - a buyer's delivery location / a wholesaler's pickup location (design record: `docs/LOCATION_ROUTING.md`). Registration points it at the placeholder address it creates; this Settings surface is the one place that repairs/edits it. Coordinates cross the wire as JSON **numbers** (or `null`), always named `latitude`/`longitude`.

### 5.1 `GET /api/settings/location`

Auth: `requireAuth`; the **active business** (resolved via the `X-Active-Business` header and membership ownership: `400` when a multi-business caller omits the header, `403` when selecting a non-member business) must hold a `buyer` or `wholesaler` role - logistics-only and courier-only callers get `403`. Platform admins have no global bypass: they edit a location only through their own buyer/wholesaler membership.

**Response (`200 OK`):**

```json
{
  "business_id": 2,
  "business_type": "wholesaler",
  "address_id": 3,
  "province": "Cebu",
  "city_municipality": "Cebu City",
  "barangay": "Banilad",
  "street_address": "88 Gov. Cuenco Ave",
  "postal_code": "6000",
  "latitude": 10.3444,
  "longitude": 123.9137,
  "has_coordinates": true
}
```

When the business has no canonical address yet (`logistics_address_id` NULL), the response is still `200` with `address_id` and every address/coordinate field `null` and `has_coordinates: false` - the Settings form renders empty and the first PUT creates the row.

### 5.2 `PUT /api/settings/location`

Same authorization as GET.

**Request Body:**

```json
{
  "province": "Cebu",
  "city_municipality": "Cebu City",
  "barangay": "Banilad",
  "street_address": "88 Gov. Cuenco Ave",
  "postal_code": "6000",
  "latitude": 10.3444,
  "longitude": 123.9137
}
```

Behavior: updates the address row referenced by `logistics_address_id`; if the pointer or row is absent, inserts a complete `addresses` row for the business and sets the pointer (create-or-update), all in one transaction.

Validation (`400` with a specific message on failure):

- All five text fields required non-empty strings.
- Coordinates use the shared validator: both present or both `null` (one-sided pair rejected); finite numbers or numeric strings (empty string is **not** 0); latitude ∈ [-90, 90], longitude ∈ [-180, 180]; exact (0,0) rejected.
- An explicit `latitude: null, longitude: null` pair is a valid **unpin** - `has_coordinates` returns to `false` and the §2c.3/§2c.4/§3.3 pin gates re-engage. Existing parcels, snapshots, and frozen fees are unaffected.

**Response (`200 OK`):** the §5.1 GET shape with the saved values.

### 5.3 Session membership shape (`/api/auth/me`, login, register)

Each membership object in the session payload (`GET /api/auth/me`, `POST /api/auth/login`, and the `memberships` array of `POST /api/auth/register` - all three share one shape) gains `has_coordinates`:

```json
{
  "business_id": 2,
  "business_name": "Cebu Fresh Wholesale",
  "business_type": "wholesaler",
  "role": "wholesaler",
  "has_coordinates": true
}
```

`has_coordinates` is `true` iff the business's canonical logistics address exists **and** has both coordinates. Freshly registered businesses are `false` (they have no address and a NULL `logistics_address_id` until a location is saved). The frontend `groupMemberships` helper must carry `business_type` and `has_coordinates` onto each grouped business entry; the AppLayout banner shows for an active buyer/wholesaler business with `has_coordinates: false`, and a Settings save calls `refreshAuth()` to clear it.

## Add a business

`POST /api/businesses` requires a signed-in non-admin user and does not require
`X-Active-Business`. It creates a business for the session user without changing
the session cookie or existing businesses. There is no limit on business count
or on businesses of the same type.

```json
{ "business_name": "New Wholesale", "business_type": "wholesaler" }
```

Both fields are required strings, trimmed as in registration. `business_type`
must be `buyer` or `wholesaler`. Creation of the business, user-business link,
and membership is atomic. No address is created; the address book starts empty.

201 response (the same shape as an entry in session `memberships`):

```json
{
  "business_id": 42,
  "business_name": "New Wholesale",
  "business_type": "wholesaler",
  "role": "wholesaler",
  "has_coordinates": false
}
```

Errors: `400` invalid/missing fields; `401` unauthenticated; `403` platform admin.
Refetch `GET /api/auth/me` to obtain all memberships, then select the new business.
Business-scoped requests require `X-Active-Business` once the user has multiple businesses.
