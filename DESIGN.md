# LINKO Design System (`DESIGN.md`)

Conventions for using visual tokens, layering, and canonical UI components in `src/`. The stylesheets define token values.

> **Legacy Reference Notice:** The top-level `designs/` directory is **legacy reference only**. Never copy markup, inline styles, or CSS rules from `designs/` into `src/`.

## 1. Core Tokens (`src/assets/css/index.css`)

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--color-primary` | `#315bc5` | Primary brand actions, links, active accents |
| `--color-primary-dark` | `#203c78` | Primary hover states, deep headings |
| `--color-primary-soft` | `#edf2fc` | Soft primary tint, active pills, subtle highlights |
| `--color-accent` | `#98d868` | Focus rings (`outline: 3px solid var(--color-accent)`), highlight accents |
| `--color-accent-dark` | `#5b9f35` | Darker green accent |
| `--color-surface` | `#e5e9ef` | Page canvas background, subtle dividers |
| `--color-card` | `#f5f7fa` | Elevated card/panel surfaces |
| `--color-text` | `#1d2c43` | Default body and heading text |
| `--color-muted` | `#637087` | Secondary labels, captions, helper text |
| `--dm-sans` | `"DM Sans", sans-serif` | Base UI typeface |
| `--layout-max-width` | `1360px` | Max content container width |
| `--layout-gutter` | `clamp(16px, 3vw, 40px)` | Responsive horizontal page gutter |

Mobile navigation clearance uses `--mobile-nav-height` in the responsive rules in `src/assets/css/shell.css`.

### Discovery Category Accents (`SupplierDiscoveryPage.css`)

- `--color-sunset: #f2843c` (`--color-sunset-dark: #c96420`)
- `--color-plum: #7c5cbf` (`--color-plum-dark: #5a3f96`)

## 2. Promoted Semantic Tokens, Radii, Shadows & Z-Index

Use these semantic tokens across all new and refactored stylesheets instead of hardcoding hex values or arbitrary numbers:

### Semantic Surfaces & Status
- **Neutrals** use `--color-surface-white`, `--color-border`, and `--color-hairline`.
- **Danger** uses `--color-danger` and `--color-danger-soft`.
- **Warning** uses `--color-warning`, `--color-warning-soft`, and `--color-warning-border`.
- **Success** uses `--color-success` and `--color-success-soft`.

### Charts

Use `--color-chart-series-1` through `--color-chart-series-5` for categorical series, `--color-chart-axis` for axes and tick labels, and `--color-chart-grid` for gridlines. Reference the tokens with `var(...)` in CSS or chart stroke and fill props. Keep series assignments stable across views of the same metric and use labels, markers, or line patterns to distinguish series alongside color.

Use an explicit `minHeight` with a percentage `height` on Recharts `ResponsiveContainer`, or set a fixed numeric `height`, to prevent 0px collapse in stacked mobile layouts or beside empty sibling panels.

### Radius Scale
- `--radius-sm` for inputs, compact tags, and small controls
- `--radius-md` for buttons, dropdown items, and alert banners
- `--radius-lg` for cards, tables, and panels
- `--radius-xl` for modals, drawers, and elevated overlays
- `--radius-pill` for pills, badges, and circular icon buttons

### Shadows
- `--shadow-sm` — subtle card resting elevation
- `--shadow-md` — interactive cards, popovers, dropdowns
- `--shadow-modal` — modal dialogs and floating panels

### Z-Index Ladder

| Layer | Token | Usage |
| :--- | :--- | :--- |
| Sticky | `--z-sticky` | Sticky headers and local overlays |
| Mobile navigation | `--z-mobile-nav` | Bottom navigation |
| App chrome | `--z-header`, `--z-dropdown` | Header and dropdown overlays |
| Modals | `--z-modal` | Standard modal dialogs |
| Confirm overlays | `--z-confirm` | `ConfirmDialog` stacked above standard modals |
| Notifications | `--z-toast`, `--z-critical` | Toasts and critical global alerts |

## 3. Canonical Component Inventory

Reuse the components below. For one-off or role-specific layouts, compose shared primitives inside the feature. Extend a shared primitive only when a variant is reused across multiple features or roles.

| Component | Location | Responsibility |
| :--- | :--- | :--- |
| `Button` | `src/components/ui/Button.jsx` | Standard variants (`primary`, `secondary`, `outline`, `danger`) and sizes (`sm`, `md`) |
| `Modal` | `src/components/ui/Modal.jsx` | Accessible dialog shell wired with `useDialogFocus` |
| `AlertBanner` | `src/components/ui/AlertBanner.jsx` | Inline status feedback (`info`, `success`, `warning`, `error`) |
| `Badge` | `src/components/ui/Badge.jsx` | Status pills and compact metadata labels |
| `ConfirmDialog` | `src/components/ui/ConfirmDialog.jsx` | Destructive or high-impact confirmation dialog |
| `PaginationControls` | `src/components/ui/PaginationControls.jsx` | Shared paginated list footer controls |
| `SearchField` | `src/components/ui/SearchField.jsx` | Search form: stacked visible label above an input with Clear (shown when there is a value) and Search buttons; no icon. Pass `compact` for single-row page heads and toolbars (label becomes screen-reader-only; sets a default width that scoped page CSS may override). Use `className` only for outer layout/width, not container styling |
| Marketplace typeahead (`MarketplaceSearch`) | `src/features/search/MarketplaceSearch.jsx` | Header search for products and suppliers with keyboard-accessible suggestions and a labeled Search button aligned with the input |
| `ExpandableTableRow` | `src/components/ui/ExpandableTableRow.jsx` | Accessible collapsible detail rows for operational tables |
| `Skeleton` / `SkeletonStatus` and page skeletons | `src/components/ui/Skeleton.jsx`, `src/components/ui/pageSkeletons.jsx` | Loading placeholders respecting reduced-motion preferences |
| `Toast` | `src/components/ui/Toast.jsx` | Transient global notifications |
| `DecisionStrip` | `src/components/DecisionStrip.jsx` | Compact inline action/decision bar |
| `MapPicker` / `ParcelRouteMap` | `src/components/ui/MapPicker.jsx` | Mapbox location picker and multi-stop parcel route map |
| `ProductCard` / `MarketplaceProductCard` | `src/features/products/ProductCard.jsx`, `MarketplaceProductCard.jsx` | Shared product card; the marketplace variant adds the Add-to-cart → `− [qty] +` cart control and own-product guard |
| `ProductDetailModal` | `src/components/ui/ProductDetailModal.jsx` | Prop-driven `?product_id=` product modal with its own stylesheet; callers own URL history (no `closeOnBack`) |
| `QuantityStepper` | `src/components/ui/QuantityStepper.jsx` | `− [qty] +` control with a typed draft committed on blur/Enter and optional remove-at-minimum |
| `Drawer` | `src/components/ui/Drawer.jsx` | Slide-over panel for ephemeral overlays (filters, cart) wired with `useDialogFocus` (`closeOnBack`) and body scroll lock |
| `TrackingTimeline` | `src/features/logistics/TrackingTimeline.jsx` | Chronological parcel scan and status timeline |
| `SupportModal` | `src/components/ui/SupportModal.jsx` | Help and support contact modal |
| `AuthVisualPanel` | `src/components/ui/AuthVisualPanel.jsx` | Shared visual side panel for auth screens |
| `useDialogFocus` | `src/components/ui/useDialogFocus.js` | Focus trap, Escape handling, and focus restoration for dialogs |

## 4. Styling & Icon Rules

- **Icons** use `lucide-react`. ESLint errors on `react-icons` imports and hand-written JSX `<svg>` outside the non-icon allowlist.
- **Non-icon SVGs** such as brand marks, illustrations, or custom charts may use inline SVG when the artwork needs DOM integration. Keep the SVG in a dedicated component and add its exact file path with a purpose comment in `eslint.config.js`. The allowlist currently covers the parcel illustration in `AuthVisualPanel.jsx`. Use the suppression guidance in `CODING_STANDARDS.md` for other lint exceptions.
- **Static styling** belongs in external CSS using tokens. Reserve inline `style` for runtime values such as computed coordinates or progress widths. ESLint warns on literal hex colors in JSX style objects, with the existing `Skeleton.jsx` exception.
- **Accessibility:** Preserve `:focus-visible` outlines (`var(--color-accent)`), semantic buttons/links, and `useDialogFocus` on all custom dialogs.

## 5. Default Sign-In Destination

When there is no explicit redirect, platform admins land on `/admin` and users with an active wholesaler business land on `/dashboard`. Other marketplace members land on `/`. Sessions without marketplace access use their existing role destination or profile settings.
