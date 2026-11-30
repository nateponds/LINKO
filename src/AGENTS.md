# Frontend Agent Guide (`src/`)

Scoped rules for React 19 + Vite 8 JSX code in `src/`. Also follow root `AGENTS.md`, `DESIGN.md`, and `CODING_STANDARDS.md`.

## Module Boundaries

- **Avoid deep sibling feature imports:** Share cross-domain code through `src/components/`, `src/lib/`, or `src/hooks/`. ESLint warns on static imports and re-exports matching `../<folder>/*` within a feature.
- **No `components/navigation/` -> `features/` imports:** Navigation chrome (`Topbar`, `SubNav`, `MobileNav`, `Footer`) stays feature-agnostic.
- **Keep `src/components/ui/` generic:** Pass data and callbacks as props. ESLint errors on imports from features or `lib/api.js` in shared primitives.

## Auth & Role Checks

- Centralize all route and action gating in `src/auth/roleAccess.js` (`ROUTE_ACCESS`, `ACTION_ACCESS`, `hasAccess`). Grant `platform_admin` access only where explicitly authorized.
- Never scatter raw role string comparisons (`user.role === ...`) across pages or components.

## API Client & Errors

- Send all LINKO API requests through `apiGet` or `apiSend` in `src/lib/api.js` to share credentials, active-business headers, and error handling.
- Thrown API errors expose `error.status` (HTTP status code), **not** `statusCode`. Handle `error.status` consistently for `401`/`403`/`404`/validation branches.

## Design System & Styling

- Follow `DESIGN.md` for tokens, canonical primitives, the extend-or-compose rule, and non-icon SVG exceptions.
- Follow the suppression hygiene in `CODING_STANDARDS.md` when a lint rule needs a local exception.
- Use the frontend verification workflow in root `AGENTS.md`.
