import AlertBanner from "../components/ui/AlertBanner";
import Badge from "../components/ui/Badge";
import ExpandableTableRow from "../components/ui/ExpandableTableRow";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../layouts/AppLayout";
import Button from "../components/ui/Button";
import DecisionStrip from "../components/DecisionStrip";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import PaginationControls from "../components/ui/PaginationControls";
import SearchField from "../components/ui/SearchField";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useListUrlState } from "../hooks/useListUrlState";
import { usePaginatedResource } from "../hooks/usePaginatedResource";
import { apiGet, apiSend } from "../lib/api";
import { shortDate } from "../lib/format";
import { formatRoleLabel } from "../auth/roleAccess";
import { buildAdminListPath } from "./adminPagination";
// Explicit .jsx keeps this import from resolving to adminAnalytics.js
// (the pure module) on case-insensitive filesystems.
import AdminAnalytics from "../features/admin/AdminAnalytics.jsx";
import {
  BUSINESS_FILTER_KEYS,
  BUSINESS_TYPE_OPTIONS,
  businessFilterChips,
  canToggleBusinessVerification,
  readBusinessFilters,
} from "../features/admin/adminAnalytics";
import { userRoleSummary } from "../features/admin/userRoleSummary";
import {
  courierProfileErrorsFromApi,
  missingCourierProfile,
} from "../features/admin/courierProfile";
import CourierProfileSetup from "../features/admin/CourierProfileSetup.jsx";
import { useAuth } from "../auth/AuthProvider";
import { TableSkeleton } from "../components/ui/pageSkeletons";
import "./AdminDashboardPage.css";

const USER_KINDS = [
  { value: "logistics_coordinator", label: "Logistics Coordinator" },
  { value: "courier", label: "Courier" },
  { value: "platform_admin", label: "Platform Admin" },
];

const EMPTY_FORM = {
  full_name: "", email: "", password: "", kind: "logistics_coordinator",
  business_id: "", phone_number: "", vehicle_type: "", assigned_branch_id: "",
};

// Presets for the parcel-outcomes period selector (issue #79 AC-1). "all"
// sends no date params and is the default so seeded data reconciles.
const OUTCOME_PERIODS = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

function outcomePeriodRange(preset) {
  if (preset === "all") return {};
  const to = new Date();
  let from;
  if (preset === "today") {
    from = new Date();
    from.setHours(0, 0, 0, 0);
  } else {
    from = new Date(to.getTime() - (preset === "7d" ? 7 : 30) * 24 * 60 * 60 * 1000);
  }
  return { from: from.toISOString(), to: to.toISOString() };
}

function membershipSummary(memberships) {
  if (!Array.isArray(memberships) || memberships.length === 0) return "-";
  return memberships.map((membership) => `${membership.business_name ?? "Business"} (${formatRoleLabel(membership.role)})`).join(", ");
}

function memberSummary(members) {
  if (!Array.isArray(members) || members.length === 0) return "-";
  return members.map((member) => `${member.full_name ?? member.email ?? "Member"} (${formatRoleLabel(member.role)})`).join(", ");
}

function EmptyList({ query, hasFilters, label, onClear, onClearFilters }) {
  if (query) {
    return (
      <div className="page-empty">
        <p>No {label} match your search.</p>
        <Button variant="outline" size="sm" onClick={onClear}>Clear search</Button>
      </div>
    );
  }
  if (hasFilters) {
    return (
      <div className="page-empty">
        <p>No {label} match the selected filters.</p>
        <Button variant="outline" size="sm" onClick={onClearFilters}>Clear filters</Button>
      </div>
    );
  }
  return (
    <div className="page-empty">
      <p>No {label} yet.</p>
    </div>
  );
}

function useDebouncedListSearch({ q, setQuery }) {
  const [value, setValue] = useState(q);
  const debouncedValue = useDebouncedValue(value, 300);

  useEffect(() => {
    // URL navigation (reload/back/forward) is the source of truth.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(q);
  }, [q]);

  useEffect(() => {
    if (debouncedValue !== q) setQuery(debouncedValue);
  }, [debouncedValue, q, setQuery]);

  return { value, setValue, submit: () => setQuery(value), clear: () => { setValue(""); setQuery(""); } };
}

function useClampListPage({ page, setPage }, pagination) {
  useEffect(() => {
    if (!pagination) return;
    const totalPages = pagination.total_pages ?? 0;
    const target = totalPages > 0 ? Math.min(page, totalPages) : 1;
    if (target !== page) setPage(target);
  }, [page, pagination, setPage]);
}

function useVisibleRows(resource) {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    if (resource.data) {
      // Preserve the last fulfilled page while a new page is requested.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRows(resource.items);
    }
  }, [resource.data, resource.items]);

  return rows;
}

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const usersList = useListUrlState({ prefix: "users" });
  const businessesList = useListUrlState({ prefix: "businesses" });
  const location = useLocation();
  // Analytics drilldown deep links land here as unprefixed filter params.
  const businessFilters = useMemo(() => readBusinessFilters(location.search), [location.search]);
  const businessChips = businessFilterChips(businessFilters);
  // Users Active/Inactive filter (issue #85). useListUrlState doesn't surface
  // filters, so read the unprefixed is_active param explicitly; unknown values
  // mean no filter. buildAdminListPath carries it to the API, setFilters writes
  // it back to the URL, and updateListUrlState resets the page on change.
  const usersActiveFilter = useMemo(() => {
    const value = new URLSearchParams(location.search).get("is_active");
    return value === "true" || value === "false" ? value : undefined;
  }, [location.search]);
  const usersSearch = useDebouncedListSearch(usersList);
  const businessesSearch = useDebouncedListSearch(businessesList);
  const usersResource = usePaginatedResource(buildAdminListPath("/api/admin/users", {
    ...usersList,
    filters: { is_active: usersActiveFilter },
  }));
  const businessesResource = usePaginatedResource(buildAdminListPath("/api/admin/businesses", { ...businessesList, filters: businessFilters }));
  const [businessOptions, setBusinessOptions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [optionsError, setOptionsError] = useState(null);
  const [mutatingId, setMutatingId] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [lookupId, setLookupId] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [confirm, setConfirm] = useState(null);
  const { user } = useAuth();
  // Missing-courier-profile remediation (issue #86): scoped per target row so
  // two expanded setup forms never show each other's field errors.
  const [profileSaving, setProfileSaving] = useState(null);
  const [profileTarget, setProfileTarget] = useState(null);
  const [profileErrors, setProfileErrors] = useState({});
  const [profileNotice, setProfileNotice] = useState("");
  const [outcomePeriod, setOutcomePeriod] = useState("all");
  const [outcomeState, setOutcomeState] = useState({ data: null, error: null, key: null });
  const [stuck, setStuck] = useState({ count: null, error: null, loading: true });
  // A period change starts a new request; the previous period's data is held
  // back (loading) until its own response arrives, so numbers never mix.
  const outcomes = {
    data: outcomeState.key === outcomePeriod ? outcomeState.data : null,
    error: outcomeState.key === outcomePeriod ? outcomeState.error : null,
    loading: outcomeState.key !== outcomePeriod,
  };

  const visibleUsers = useVisibleRows(usersResource);
  const visibleBusinesses = useVisibleRows(businessesResource);

  useClampListPage(usersList, usersResource.pagination);
  useClampListPage(businessesList, businessesResource.pagination);

  // Period-scoped outcomes (return rate / Delivery Failed) for AC-1. The
  // period is recomputed per request so "Today" stays live.
  useEffect(() => {
    const controller = new AbortController();
    const key = outcomePeriod;
    const params = new URLSearchParams(outcomePeriodRange(outcomePeriod));
    const qs = params.toString();
    apiGet(`/api/admin/parcel-outcomes${qs ? `?${qs}` : ""}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setOutcomeState({ data, error: null, key });
      })
      .catch((error) => {
        if (!controller.signal.aborted && error?.name !== "AbortError") {
          setOutcomeState({ data: null, error, key });
        }
      });
    return () => controller.abort();
  }, [outcomePeriod]);

  // Stuck count reads the same server filter the deep link opens, so the
  // flag and the filtered list can never diverge (AC-2/AC-3).
  useEffect(() => {
    const controller = new AbortController();
    apiGet("/api/parcels?stuck=true&limit=10", { signal: controller.signal })
      .then((data) => setStuck({ count: data?.pagination?.total_items ?? 0, error: null, loading: false }))
      .catch((error) => {
        if (error?.name !== "AbortError") setStuck({ count: null, error, loading: false });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiGet("/api/admin/businesses/options?type=logistics", { signal: controller.signal }),
      apiGet("/api/branches/options", { signal: controller.signal }),
    ]).then(([businessData, branchData]) => {
      setBusinessOptions(Array.isArray(businessData) ? businessData : []);
      setBranches(Array.isArray(branchData) ? branchData : []);
      setOptionsError(null);
    }).catch((error) => {
      if (error?.name !== "AbortError") setOptionsError(error.message);
    });
    return () => controller.abort();
  }, []);

  function submitLookup(event) {
    event.preventDefault();
    const parcelId = lookupId.trim().toUpperCase();
    if (!parcelId) {
      setLookupError("Enter a parcel ID.");
      return;
    }
    setLookupError("");
    navigate(`/logistics/${encodeURIComponent(parcelId)}`);
  }

  function requestToggleUserActive(entry) {
    const nextActive = !entry.is_active;
    if (nextActive) { void toggleUserActive(entry.user_id, true); return; }
    setConfirm({
      title: "Deactivate user?",
      message: `Deactivate ${entry.full_name ?? entry.email}? They will lose access to LINKO until an admin reactivates the account.`,
      confirmLabel: "Deactivate user",
      onConfirm: () => { void toggleUserActive(entry.user_id, false); },
    });
  }

  function requestToggleBusinessVerified(business) {
    const nextVerified = !business.is_verified;
    if (nextVerified) { void toggleBusinessVerified(business.business_id, true); return; }
    setConfirm({
      title: "Remove verification?",
      message: `Unverify ${business.business_name}? The business loses its verified badge until an admin verifies it again.`,
      confirmLabel: "Unverify business",
      onConfirm: () => { void toggleBusinessVerified(business.business_id, false); },
    });
  }

  async function toggleUserActive(userId, nextActive) {
    setMutatingId(`user-${userId}`);
    setMutationError(null);
    try {
      await apiSend(`/api/admin/users/${userId}`, { method: "PATCH", body: { is_active: nextActive } });
      usersResource.reload();
    } catch (error) { setMutationError({ section: "users", message: error.message }); } finally { setMutatingId(null); }
  }

  // The saved notice mirrors the tier-save pattern: a brief status banner that
  // dismisses itself so it never reads as a persistent state change.
  useEffect(() => {
    if (!profileNotice) return undefined;
    const timer = window.setTimeout(() => setProfileNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [profileNotice]);

  async function saveCourierProfile(userId, payload) {
    setProfileSaving(userId);
    setProfileTarget(userId);
    setProfileErrors({});
    setMutationError(null);
    try {
      await apiSend(`/api/admin/users/${userId}/courier-profile`, { method: "POST", body: payload });
      setProfileTarget(null);
      setProfileErrors({});
      setProfileNotice("Courier profile saved. The courier now appears in Logistics Management.");
      usersResource.reload();
    } catch (error) {
      const fieldErrors = courierProfileErrorsFromApi(error.message);
      setProfileErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) {
        setMutationError({ section: "users", message: error.message });
      }
    } finally {
      setProfileSaving(null);
    }
  }

  async function toggleBusinessVerified(businessId, nextVerified) {
    setMutatingId(`business-${businessId}`);
    setMutationError(null);
    try {
      await apiSend(`/api/admin/businesses/${businessId}`, { method: "PATCH", body: { is_verified: nextVerified } });
      businessesResource.reload();
    } catch (error) { setMutationError({ section: "businesses", message: error.message }); } finally { setMutatingId(null); }
  }

  function clearBusinessFilter(filterKeys) {
    businessesList.setFilters(Object.fromEntries(filterKeys.map((key) => [key, ""])));
  }

  function clearBusinessFilters() {
    clearBusinessFilter(BUSINESS_FILTER_KEYS);
  }

  function updateForm(field, value) { setForm((current) => ({ ...current, [field]: value })); }

  async function submitCreate(event) {
    event.preventDefault(); setFormError(null);
    const fullName = form.full_name.trim(); const email = form.email.trim();
    if (!fullName || !email || !form.password) { setFormError("Full name, email, and password are required."); return; }
    if (form.kind === "logistics_coordinator" && !form.business_id) { setFormError("Select a business for this role."); return; }
    const body = { full_name: fullName, email, password: form.password, kind: form.kind };
    if (form.kind === "logistics_coordinator") body.business_id = Number(form.business_id);
    if (form.kind === "courier") {
      if (form.phone_number.trim()) body.phone_number = form.phone_number.trim();
      if (form.vehicle_type.trim()) body.vehicle_type = form.vehicle_type.trim();
      if (form.assigned_branch_id) body.assigned_branch_id = Number(form.assigned_branch_id);
    }
    setCreating(true);
    try { await apiSend("/api/admin/users", { method: "POST", body }); setForm(EMPTY_FORM); usersResource.reload(); }
    catch (error) { setFormError(error.message); } finally { setCreating(false); }
  }

  const usersPagination = usersResource.pagination ?? usersResource.staleData?.pagination ?? { page: usersList.page, limit: usersList.limit, total_items: 0, total_pages: 0 };
  const businessesPagination = businessesResource.pagination ?? businessesResource.staleData?.pagination ?? { page: businessesList.page, limit: businessesList.limit, total_items: 0, total_pages: 0 };

  let returnRateLabel = "Return rate (%)";
  if (outcomes.loading) {
    returnRateLabel += " — loading";
  } else if (outcomes.data?.total === 0) {
    returnRateLabel += " — no parcels booked in this period";
  } else if (outcomes.data?.total > 0) {
    returnRateLabel += ` — ${outcomes.data.returned} of ${outcomes.data.total} parcels returned`;
  }

  return (
    <AppLayout>
      <div className="admin-page">
        <div className="page-head"><h1>Admin</h1></div>
        <AdminAnalytics />
        <section className="admin-section">
          <div className="admin-section-head admin-outcomes-head">
            <h2>Parcel outcomes</h2>
            <label className="admin-period-select">
              <span>Period</span>
              <select value={outcomePeriod} onChange={(event) => setOutcomePeriod(event.target.value)}>
                {OUTCOME_PERIODS.map((period) => (
                  <option key={period.value} value={period.value}>{period.label}</option>
                ))}
              </select>
            </label>
          </div>
          <DecisionStrip
            label="Parcel outcomes"
            loading={outcomes.loading || stuck.loading}
            error={outcomes.error ?? stuck.error}
            errorLabel="Could not load parcel outcomes."
            items={[
              {
                key: "returnRate",
                to: "/logistics?status=Returned",
                value: outcomes.data && outcomes.data.total > 0
                  ? Math.round((outcomes.data.returned / outcomes.data.total) * 100)
                  : 0,
                label: returnRateLabel,
              },
              {
                key: "deliveryFailed",
                to: "/logistics?status=Delivery%20Failed",
                value: outcomes.data?.deliveryFailed,
                label: "Delivery Failed parcels",
              },
              {
                key: "stuck",
                to: "/logistics?stuck=true",
                value: stuck.count,
                label: "Stuck parcels (no scan 2+ days)",
              },
            ]}
          />
        </section>
        {optionsError ? <div className="page-empty admin-error">Could not load form options: {optionsError}</div> : null}
        <section className="admin-section">
          <div className="admin-section-head"><h2>Customer Service Tools</h2></div>
          <div className="cs-tools-grid">
            <form className="admin-create-form" onSubmit={submitLookup} noValidate>
              <h3 className="cs-tool-title">Find a parcel</h3>
              <div className="admin-form-grid">
                <label>
                  <span>Parcel ID</span>
                  <input type="text" value={lookupId} onChange={(event) => { setLookupId(event.target.value); setLookupError(""); }} placeholder="LKO-00000001" required />
                </label>
              </div>
              <div className="admin-form-actions">
                {lookupError && <AlertBanner variant="error">{lookupError}</AlertBanner>}
                <Button type="submit" variant="primary">Open parcel</Button>
              </div>
            </form>
            <div className="cs-tool-card">
              <h3 className="cs-tool-title">Parcel and logistics shortcuts</h3>
              <p className="cs-tool-text">Open a parcel to update its courier assignment.</p>
              <div className="cs-tool-links">
                <Link to="/logistics">Parcel list</Link>
                <Link to="/logistics/management">Logistics management</Link>
              </div>
            </div>
          </div>
        </section>
        <section className="admin-section">
          <div className="admin-section-head"><h2>Users</h2></div>
          {mutationError?.section === "users" && <AlertBanner variant="error">{mutationError.message}</AlertBanner>}
          {usersResource.error && <AlertBanner variant="error">Could not load users.</AlertBanner>}
          {profileNotice && <AlertBanner variant="success" role="status">{profileNotice}</AlertBanner>}
          <div className="admin-list-toolbar">
            <SearchField value={usersSearch.value} onChange={usersSearch.setValue} onSubmit={usersSearch.submit} onClear={usersSearch.clear} label="Search users" placeholder="Name, email, business, or role" />
            <label className="admin-filter-select">
              <span>Status</span>
              <select value={usersActiveFilter ?? ""} onChange={(event) => usersList.setFilters({ is_active: event.target.value })}>
                <option value="">All statuses</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </label>
          </div>
          <details className="admin-create-user">
            <summary>Create user</summary>
            <form className="admin-create-form" onSubmit={submitCreate}><div className="admin-form-grid">
            <label><span>Full name</span><input type="text" value={form.full_name} onChange={(event) => updateForm("full_name", event.target.value)} placeholder="Jane Dela Cruz" /></label><label><span>Email</span><input type="email" value={form.email} onChange={(event) => updateForm("email", event.target.value)} placeholder="user@linko.test" /></label><label><span>Password</span><input type="password" value={form.password} onChange={(event) => updateForm("password", event.target.value)} placeholder="Temporary password" /></label><label><span>Role</span><select value={form.kind} onChange={(event) => updateForm("kind", event.target.value)}>{USER_KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select></label>
            {form.kind === "logistics_coordinator" ? <label><span>Business</span><select value={form.business_id} onChange={(event) => updateForm("business_id", event.target.value)}><option value="">Select a business…</option>{businessOptions.map((business) => <option key={business.business_id} value={business.business_id}>{business.business_name}</option>)}</select></label> : null}
            {form.kind === "courier" ? <><label><span>Phone</span><input type="text" value={form.phone_number} onChange={(event) => updateForm("phone_number", event.target.value)} placeholder="+639170000000" /></label><label><span>Vehicle</span><input type="text" value={form.vehicle_type} onChange={(event) => updateForm("vehicle_type", event.target.value)} placeholder="Motorcycle" /></label><label><span>Branch</span><select value={form.assigned_branch_id} onChange={(event) => updateForm("assigned_branch_id", event.target.value)}><option value="">No branch</option>{branches.map((branch) => <option key={branch.branch_id} value={branch.branch_id}>{branch.branch_name}</option>)}</select></label></> : null}
            </div><div className="admin-form-actions">{formError && <AlertBanner variant="error">{formError}</AlertBanner>}<Button type="submit" variant="primary" disabled={creating}>{creating ? "Creating…" : "Create user"}</Button></div></form>
          </details>
          <div className="table-card" aria-busy={usersResource.loading}>
            {!usersResource.data && usersResource.loading && visibleUsers.length === 0 ? (
              <TableSkeleton columns={4} rows={6} label="Loading users" />
            ) : visibleUsers.length === 0 ? (
              !usersResource.error && (
                <EmptyList
                  query={usersList.q}
                  hasFilters={Boolean(usersActiveFilter)}
                  label="users"
                  onClear={usersSearch.clear}
                  onClearFilters={() => usersList.setFilters({ is_active: "" })}
                />
              )
            ) : (
              <table className="data-table admin-compact-table">
                <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col" className="table-status">Status</th><th scope="col">Actions</th></tr></thead>
                <tbody>{visibleUsers.map((entry) => {
                  const busy = mutatingId === `user-${entry.user_id}`;
                  return (
                    <ExpandableTableRow
                      key={entry.user_id}
                      label={entry.full_name ?? entry.email}
                      cells={[
                        { key: "user", content: <>{entry.full_name ?? entry.email}<small>{entry.email}</small></> },
                        { key: "role", content: userRoleSummary(entry) },
                        { key: "status", content: <><Badge className={`status ${entry.is_active ? "notified" : "cancelled"}`}>{entry.is_active ? "Active" : "Inactive"}</Badge>{missingCourierProfile(entry) ? <Badge variant="warning">Missing courier profile</Badge> : null}</> },
                        { key: "actions", content: entry.user_id === user?.user_id ? <Button variant="outline" size="sm" disabled title="You cannot deactivate your own account.">Current account</Button> : <Button variant="outline" size="sm" disabled={busy} onClick={() => requestToggleUserActive(entry)}>{busy ? "Updating…" : entry.is_active ? "Deactivate" : "Reactivate"}</Button> },
                      ]}
                    >
                      <dl>
                        <div><dt>Memberships</dt><dd>{membershipSummary(entry.memberships)}</dd></div>
                        <div><dt>Created</dt><dd>{shortDate(entry.created_at)}</dd></div>
                      </dl>
                      {missingCourierProfile(entry) ? (
                        <CourierProfileSetup
                          profile={entry.courier_profile}
                          branches={branches}
                          saving={profileSaving === entry.user_id}
                          errors={profileTarget === entry.user_id ? profileErrors : {}}
                          onSave={(payload) => { void saveCourierProfile(entry.user_id, payload); }}
                        />
                      ) : null}
                    </ExpandableTableRow>
                  );
                })}</tbody>
              </table>
            )}
          </div>
          <PaginationControls pagination={usersPagination} onPageChange={usersList.setPage} onLimitChange={usersList.setLimit} disabled={usersResource.loading} ariaLabel="Users pagination" />
        </section>
        <section className="admin-section">
          <div className="admin-section-head"><h2>Businesses</h2></div>
          {mutationError?.section === "businesses" && <AlertBanner variant="error">{mutationError.message}</AlertBanner>}
          {businessesResource.error && <AlertBanner variant="error">Could not load businesses.</AlertBanner>}
          <div className="admin-list-toolbar">
            <SearchField value={businessesSearch.value} onChange={businessesSearch.setValue} onSubmit={businessesSearch.submit} onClear={businessesSearch.clear} label="Search businesses" placeholder="Name, type, or member" />
            <label className="admin-filter-select">
              <span>Type</span>
              <select value={businessFilters.type ?? ""} onChange={(event) => businessesList.setFilters({ type: event.target.value })}>
                <option value="">All types</option>
                {BUSINESS_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="admin-filter-select">
              <span>Verification</span>
              <select value={businessFilters.is_verified ?? ""} onChange={(event) => businessesList.setFilters({ is_verified: event.target.value })}>
                <option value="">All</option>
                <option value="true">Verified</option>
                <option value="false">Unverified</option>
              </select>
            </label>
          </div>
          {businessChips.length > 0 ? (
            <div className="admin-filter-chips">
              <span className="admin-filter-chips-label">Active business filters</span>
              {businessChips.map((chip) => (
                <span key={chip.key} className="admin-filter-chip">
                  {chip.label}
                  <Button variant="ghost" size="sm" aria-label={`Remove filter ${chip.label}`} onClick={() => clearBusinessFilter(chip.clears)}>×</Button>
                </span>
              ))}
              <Button variant="outline" size="sm" onClick={clearBusinessFilters}>Clear filters</Button>
            </div>
          ) : null}
          <div className="table-card" aria-busy={businessesResource.loading}>
            {!businessesResource.data && businessesResource.loading && visibleBusinesses.length === 0 ? (
              <TableSkeleton columns={4} rows={6} label="Loading businesses" />
            ) : visibleBusinesses.length === 0 ? (
              !businessesResource.error && (
                <EmptyList
                  query={businessesList.q}
                  hasFilters={businessChips.length > 0}
                  label="businesses"
                  onClear={businessesSearch.clear}
                  onClearFilters={clearBusinessFilters}
                />
              )
            ) : (
              <table className="data-table admin-compact-table">
                <thead><tr><th scope="col">Business</th><th scope="col">Type</th><th scope="col" className="table-status">Status</th><th scope="col">Actions</th></tr></thead>
                <tbody>{visibleBusinesses.map((business) => {
                  const busy = mutatingId === `business-${business.business_id}`;
                  return (
                    <ExpandableTableRow
                      key={business.business_id}
                      label={business.business_name}
                      cells={[
                        { key: "business", content: business.business_name },
                        { key: "type", content: business.business_type ?? "-" },
                        { key: "status", content: <Badge className={`status ${business.is_verified ? "notified" : "waiting"}`}>{business.is_verified ? "Verified" : "Unverified"}</Badge> },
                        { key: "actions", content: canToggleBusinessVerification(business) ? (
                          <Button variant="outline" size="sm" disabled={busy} onClick={() => requestToggleBusinessVerified(business)}>{busy ? "Updating…" : business.is_verified ? "Unverify" : "Verify"}</Button>
                        ) : "-" },
                      ]}
                    >
                      <dl>
                        <div><dt>Members</dt><dd>{memberSummary(business.members)}</dd></div>
                        <div><dt>Created</dt><dd>{shortDate(business.created_at)}</dd></div>
                      </dl>
                    </ExpandableTableRow>
                  );
                })}</tbody>
              </table>
            )}
          </div>
          <PaginationControls pagination={businessesPagination} onPageChange={businessesList.setPage} onLimitChange={businessesList.setLimit} disabled={businessesResource.loading} ariaLabel="Businesses pagination" />
        </section>
        <ConfirmDialog
          open={!!confirm}
          title={confirm?.title}
          message={confirm?.message}
          confirmLabel={confirm?.confirmLabel}
          onConfirm={() => { confirm?.onConfirm?.(); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      </div>
    </AppLayout>
  );
}
