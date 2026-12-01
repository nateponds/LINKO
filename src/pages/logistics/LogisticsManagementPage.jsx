import { useEffect, useId, useRef, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import AppLayout from "../../layouts/AppLayout";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import BranchFields from "../../features/logistics/BranchFields";
import { EMPTY_BRANCH, branchFieldErrors, branchProblems, branchPayload, fieldErrorsFromApi } from "../../features/logistics/branchForm";
import { formatEstimatedDays } from "../../features/logistics/tierFormatting";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import PaginationControls from "../../components/ui/PaginationControls";
import SearchField from "../../components/ui/SearchField";
import { useAuth } from "../../auth/AuthProvider";
import { ACTION_ACCESS } from "../../auth/roleAccess";
import { useListUrlState } from "../../hooks/useListUrlState";
import { usePaginatedResource } from "../../hooks/usePaginatedResource";
import { apiGet, apiSend } from "../../lib/api";
import { buildLogisticsListPath } from "./logisticsPagination";
import { LogisticsNotice } from "./LogisticsStates";
import { ListRowsSkeleton } from "../../components/ui/pageSkeletons";
import "./LogisticsManagementPage.css";

const EMPTY_COURIER = { phone_number: "", vehicle_type: "", assigned_branch_id: "" };
const EMPTY_TIER = { tier_name: "", base_fee: "", base_rate_per_kg: "", rate_per_km: "", estimated_days: "" };
const NEW_TIER = "new";

function isBlank(value) {
  return String(value ?? "").trim() === "";
}

function tierProblem(form) {
  if (!trimmed(form.tier_name)) return "Tier name is required.";
  const fees = [form.base_fee, form.base_rate_per_kg, form.rate_per_km];
  if (fees.some(isBlank) || isBlank(form.estimated_days)) return "Fill in every price and the estimated days.";
  if (fees.some((value) => Number.isNaN(Number(value)) || Number(value) < 0)) return "Prices cannot be negative.";
  const days = Number(form.estimated_days);
  if (!Number.isInteger(days) || days < 1) return "Estimated days must be a whole number of at least 1.";
  return null;
}

function tierPayload(form) {
  return {
    tier_name: trimmed(form.tier_name),
    base_fee: Number(form.base_fee),
    base_rate_per_kg: Number(form.base_rate_per_kg),
    rate_per_km: Number(form.rate_per_km),
    estimated_days: Number(form.estimated_days),
  };
}

function formatPeso(value) {
  return `₱${Number(value).toFixed(2)}`;
}

function trimmed(value) {
  return String(value ?? "").trim();
}

function courierProblems(form) {
  const problems = [];
  if (!trimmed(form.phone_number)) problems.push("Phone number is required.");
  if (!trimmed(form.vehicle_type)) problems.push("Vehicle type is required.");
  return problems;
}

function problemText(problems) {
  return problems.join(" ");
}

// Backend 400s for branch contact/postal name the offending field; surface
// them on the field itself instead of only the generic banner (issue #88).
function useDebouncedListSearch({ q, update }) {
  const [draft, setDraft] = useState({ query: q, value: q });
  if (draft.query !== q) setDraft({ query: q, value: q });
  const value = draft.query === q ? draft.value : q;

  useEffect(() => {
    if (value === q) return undefined;
    const timer = window.setTimeout(() => update({ q: value }, { replace: true }), 300);
    return () => window.clearTimeout(timer);
  }, [q, update, value]);

  function commit(query) {
    setDraft({ query: q, value: query });
    update({ q: query }, { replace: true });
  }

  return { value, setValue: (next) => setDraft({ query: q, value: next }), submit: () => commit(value), clear: () => commit("") };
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
      // Keep the fulfilled page on screen until a replacement arrives.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRows(resource.items);
    }
  }, [resource.data, resource.items]);
  return rows;
}

function ListState({ resource, items, query, label, onClear, onRetry, children }) {
  if (!resource.data && resource.loading && items.length === 0) return <ListRowsSkeleton label={`Loading ${label}`} />;
  if (resource.error && items.length === 0) {
    return <LogisticsNotice message={`Could not load ${label}.`} error={resource.error} onRetry={onRetry} />;
  }
  if (items.length === 0) {
    return (
      <LogisticsNotice
        message={query ? `No ${label} match your search.` : `No ${label} yet.`}
        onRetry={query ? onClear : undefined}
        retryLabel="Clear search"
      />
    );
  }
  return children;
}

export default function LogisticsManagementPage() {
  const { hasAnyRole } = useAuth();
  const branchesList = useListUrlState({ prefix: "branches" });
  const couriersList = useListUrlState({ prefix: "couriers" });
  const branchesSearch = useDebouncedListSearch(branchesList);
  const couriersSearch = useDebouncedListSearch(couriersList);
  const branchesResource = usePaginatedResource(buildLogisticsListPath("/api/branches", branchesList));
  const couriersResource = usePaginatedResource(buildLogisticsListPath("/api/couriers", couriersList));
  const visibleBranches = useVisibleRows(branchesResource);
  const visibleCouriers = useVisibleRows(couriersResource);
  const [branchOptions, setBranchOptions] = useState([]);
  const [optionsError, setOptionsError] = useState(null);
  const [serviceTiers, setServiceTiers] = useState([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  const [tierLoadError, setTierLoadError] = useState(null);
  const [tierFormError, setTierFormError] = useState(null);
  const [newBranch, setNewBranch] = useState(EMPTY_BRANCH);
  const [branchError, setBranchError] = useState(null);
  const [branchErrorScope, setBranchErrorScope] = useState(null);
  const [createFieldErrors, setCreateFieldErrors] = useState({});
  const [editFieldErrors, setEditFieldErrors] = useState({});
  const [submittingBranch, setSubmittingBranch] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState(null);
  const [branchForm, setBranchForm] = useState(EMPTY_BRANCH);
  const [togglingBranchId, setTogglingBranchId] = useState(null);
  const [courierError, setCourierError] = useState(null);
  const [courierErrorScope, setCourierErrorScope] = useState(null);
  const [submittingCourier, setSubmittingCourier] = useState(false);
  const [editingCourierId, setEditingCourierId] = useState(null);
  const [courierForm, setCourierForm] = useState(EMPTY_COURIER);
  const [editingTierId, setEditingTierId] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_TIER);
  const [submittingTier, setSubmittingTier] = useState(false);
  const [tierNotice, setTierNotice] = useState(null);
  const [tierListError, setTierListError] = useState(null);
  const tierRowRefs = useRef({});
  const estimatedDaysHintId = useId();
  const [confirm, setConfirm] = useState(null);

  useClampListPage(branchesList, branchesResource.pagination);
  useClampListPage(couriersList, couriersResource.pagination);

  useEffect(() => {
    if (!tierNotice) return undefined;
    const timer = window.setTimeout(() => setTierNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [tierNotice]);

  function reportBranchError(scope, message) {
    setBranchError(message);
    setBranchErrorScope(scope);
  }

  function reportCourierError(scope, message) {
    setCourierError(message);
    setCourierErrorScope(scope);
  }

  function retryBranches() {
    branchesResource.reload();
    if (optionsError) void reloadBranchOptions();
  }

  async function reloadBranchOptions() {
    try {
      const data = await apiGet("/api/branches/options");
      setBranchOptions(Array.isArray(data) ? data : []);
      setOptionsError(null);
    } catch (error) {
      setOptionsError(error.message);
    }
  }

  async function reloadTiers() {
    setTiersLoading(true);
    try {
      const data = await apiGet("/api/service-tiers");
      setServiceTiers(Array.isArray(data) ? data : []);
      setTierLoadError(null);
    } catch (error) {
      setTierLoadError(error.message);
    } finally {
      setTiersLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    apiGet("/api/branches/options")
      .then((data) => {
        if (!active) return;
        setBranchOptions(Array.isArray(data) ? data : []);
        setOptionsError(null);
      })
      .catch((error) => {
        if (active) setOptionsError(error.message);
      });
    apiGet("/api/service-tiers")
      .then((data) => {
        if (!active) return;
        setServiceTiers(Array.isArray(data) ? data : []);
        setTierLoadError(null);
      })
      .catch((error) => {
        if (active) setTierLoadError(error.message);
      })
      .finally(() => {
        if (active) setTiersLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function handleAddBranch(event) {
    event.preventDefault();
    const problems = branchProblems(newBranch);
    const fieldErrors = branchFieldErrors(newBranch);
    if (problems.length || Object.keys(fieldErrors).length) {
      setCreateFieldErrors(fieldErrors);
      if (problems.length) {
        reportBranchError("create", problemText(problems));
      } else {
        setBranchError(null);
        setBranchErrorScope(null);
      }
      return;
    }
    setSubmittingBranch(true);
    setBranchError(null);
    setCreateFieldErrors({});
    try {
      await apiSend("/api/branches", { body: branchPayload(newBranch) });
      setNewBranch(EMPTY_BRANCH);
      branchesResource.reload();
      void reloadBranchOptions();
    } catch (error) {
      const apiFieldErrors = fieldErrorsFromApi(error.message);
      if (Object.keys(apiFieldErrors).length) {
        setCreateFieldErrors(apiFieldErrors);
      } else {
        reportBranchError("create", error.message);
      }
    } finally {
      setSubmittingBranch(false);
    }
  }

  function startEditingBranch(branch) {
    setBranchError(null);
    setBranchErrorScope(null);
    setEditFieldErrors({});
    setEditingBranchId(branch.branch_id);
    setBranchForm({
      branch_name: branch.branch_name ?? "",
      contact_number: branch.contact_number ?? "",
      province: branch.province ?? "",
      city_municipality: branch.city_municipality ?? "",
      barangay: branch.barangay ?? "",
      street_address: branch.street_address ?? "",
      postal_code: branch.postal_code ?? "",
      latitude: branch.latitude ?? "",
      longitude: branch.longitude ?? "",
    });
  }

  async function handleEditBranchSubmit(event) {
    event.preventDefault();
    const problems = branchProblems(branchForm);
    const fieldErrors = branchFieldErrors(branchForm);
    if (problems.length || Object.keys(fieldErrors).length) {
      setEditFieldErrors(fieldErrors);
      if (problems.length) {
        reportBranchError("edit", problemText(problems));
      } else {
        setBranchError(null);
        setBranchErrorScope(null);
      }
      return;
    }
    setSubmittingBranch(true);
    setBranchError(null);
    setEditFieldErrors({});
    try {
      await apiSend(`/api/branches/${editingBranchId}`, {
        method: "PATCH",
        body: branchPayload(branchForm),
      });
      setEditingBranchId(null);
      branchesResource.reload();
      void reloadBranchOptions();
    } catch (error) {
      const apiFieldErrors = fieldErrorsFromApi(error.message);
      if (Object.keys(apiFieldErrors).length) {
        setEditFieldErrors(apiFieldErrors);
      } else {
        reportBranchError("edit", error.message);
      }
    } finally {
      setSubmittingBranch(false);
    }
  }

  async function handleToggleAvailability(branch) {
    setTogglingBranchId(branch.branch_id);
    setBranchError(null);
    try {
      await apiSend(`/api/branches/${branch.branch_id}`, { method: "PATCH", body: { is_available: !(branch.is_available ?? true) } });
      branchesResource.reload();
    } catch (error) {
      reportBranchError("list", error.message);
    } finally {
      setTogglingBranchId(null);
    }
  }

  async function handleRetireBranch(branch) {
    setBranchError(null);
    try {
      await apiSend(`/api/branches/${branch.branch_id}`, { method: "DELETE" });
      if (editingBranchId === branch.branch_id) setEditingBranchId(null);
      branchesResource.reload();
      couriersResource.reload();
      void reloadBranchOptions();
    } catch (error) {
      reportBranchError("list", error.message);
    }
  }

  function requestRetireBranch(branch) {
    setConfirm({
      title: "Retire branch?",
      message: `Retire branch ${branch.branch_name} (${branch.city_municipality}, ${branch.province})? The branch will no longer be available for parcel operations. Couriers assigned to the branch will be unassigned. Parcel history is kept.`,
      confirmLabel: "Retire branch",
      onConfirm: () => { void handleRetireBranch(branch); },
    });
  }

  function startEditingCourier(courier) {
    setCourierError(null);
    setCourierErrorScope(null);
    setEditingCourierId(courier.courier_id);
    setCourierForm({
      phone_number: courier.phone_number ?? "",
      vehicle_type: courier.vehicle_type ?? "",
      assigned_branch_id: courier.assigned_branch_id ?? "",
    });
  }

  async function handleEditCourierSubmit(event) {
    event.preventDefault();
    const problems = courierProblems(courierForm);
    if (problems.length) {
      reportCourierError("edit", problemText(problems));
      return;
    }
    setSubmittingCourier(true);
    setCourierError(null);
    try {
      await apiSend(`/api/couriers/${editingCourierId}`, {
        method: "PATCH",
        body: {
          phone_number: trimmed(courierForm.phone_number),
          vehicle_type: trimmed(courierForm.vehicle_type),
          assigned_branch_id: courierForm.assigned_branch_id ? Number(courierForm.assigned_branch_id) : null,
        },
      });
      setEditingCourierId(null);
      couriersResource.reload();
    } catch (error) {
      reportCourierError("edit", error.message);
    } finally {
      setSubmittingCourier(false);
    }
  }

  async function handleDeleteCourier(courier) {
    setCourierError(null);
    try {
      await apiSend(`/api/couriers/${courier.courier_id}`, { method: "DELETE" });
      if (editingCourierId === courier.courier_id) setEditingCourierId(null);
      couriersResource.reload();
    } catch (error) {
      // A 409 means the courier picked up parcels after this dialog opened.
      reportCourierError("list", error.message);
      couriersResource.reload();
    }
  }

  function requestDeleteCourier(courier) {
    const activeCount = Number(courier.active_parcel_count ?? 0);
    if (activeCount > 0) {
      // Blocking dialog: the confirm action only closes it -- a courier with
      // active parcels must never reach DELETE (backend answers 409 anyway).
      setConfirm({
        title: "Cannot delete courier",
        message: `${courier.full_name} has ${activeCount} active ${activeCount === 1 ? "parcel" : "parcels"}. Reassign them before deleting this courier.`,
        confirmLabel: "Got it",
        dismissOnly: true,
        onConfirm: () => {},
      });
      return;
    }
    setConfirm({
      title: "Delete courier?",
      message: `Delete courier ${courier.full_name}? They have ${activeCount} active ${activeCount === 1 ? "parcel" : "parcels"}. The courier will no longer be available for new assignments. This cannot be undone here.`,
      confirmLabel: "Delete courier",
      onConfirm: () => { void handleDeleteCourier(courier); },
    });
  }

  function startEditingTier(tier) {
    setTierFormError(null);
    setTierListError(null);
    setEditingTierId(tier.tier_id);
    setEditForm({
      tier_name: tier.tier_name,
      base_fee: tier.base_fee,
      base_rate_per_kg: tier.base_rate_per_kg,
      rate_per_km: tier.rate_per_km,
      estimated_days: tier.estimated_days,
    });
  }

  function startAddingTier() {
    setTierFormError(null);
    setTierListError(null);
    setEditingTierId(NEW_TIER);
    setEditForm(EMPTY_TIER);
  }

  function cancelTierForm() {
    setEditingTierId(null);
    setTierFormError(null);
  }

  async function handleTierSubmit(event) {
    event.preventDefault();
    const problem = tierProblem(editForm);
    if (problem) {
      setTierFormError(problem);
      return;
    }
    setSubmittingTier(true);
    setTierFormError(null);
    const isNew = editingTierId === NEW_TIER;
    try {
      const saved = await apiSend(isNew ? "/api/service-tiers" : `/api/service-tiers/${editingTierId}`, {
        method: isNew ? "POST" : "PUT",
        body: tierPayload(editForm),
      });
      setEditingTierId(null);
      setTierNotice(isNew ? "Service tier added." : "Service tier saved.");
      await reloadTiers();
      // Focus the saved row so keyboard users land where they were working.
      tierRowRefs.current[saved?.tier_id]?.focus();
    } catch (error) {
      setTierFormError(error.message);
    } finally {
      setSubmittingTier(false);
    }
  }

  async function handleDeleteTier(tier) {
    setTierListError(null);
    try {
      await apiSend(`/api/service-tiers/${tier.tier_id}`, { method: "DELETE" });
      if (editingTierId === tier.tier_id) setEditingTierId(null);
      setTierNotice("Service tier deleted.");
    } catch (error) {
      // 409: the tier is used by orders or parcels, or it is the last one.
      setTierListError(error.message);
    }
    void reloadTiers();
  }

  function requestDeleteTier(tier) {
    setConfirm({
      title: "Delete service tier?",
      message: `Delete ${tier.tier_name}? Buyers will no longer be able to pick it at checkout. Tiers already used by orders or parcels cannot be deleted.`,
      confirmLabel: "Delete tier",
      onConfirm: () => { void handleDeleteTier(tier); },
    });
  }

  function renderTierForm() {
    const isNew = editingTierId === NEW_TIER;
    return (
      <form className="logistics-edit-form management-tier-form" onSubmit={handleTierSubmit} noValidate>
        <p className="management-editing-label">{isNew ? "New service tier" : "Editing this service tier"}</p>
        <div className="management-tier-fields">
          <label className="management-field">
            <span className="management-field-label">Tier name</span>
            <input required maxLength={50} value={editForm.tier_name} onChange={(event) => setEditForm({ ...editForm, tier_name: event.target.value })} />
          </label>
          <label className="management-field">
            <span className="management-field-label">Base fee (₱)</span>
            <input type="number" min="0" step="0.01" required value={editForm.base_fee} onChange={(event) => setEditForm({ ...editForm, base_fee: event.target.value })} />
          </label>
          <label className="management-field">
            <span className="management-field-label">Rate per kg (₱)</span>
            <input type="number" min="0" step="0.01" required value={editForm.base_rate_per_kg} onChange={(event) => setEditForm({ ...editForm, base_rate_per_kg: event.target.value })} />
          </label>
          <label className="management-field">
            <span className="management-field-label">Rate per km (₱)</span>
            <input type="number" min="0" step="0.01" required value={editForm.rate_per_km} onChange={(event) => setEditForm({ ...editForm, rate_per_km: event.target.value })} />
          </label>
          <div className="management-field">
            <label>
              <span className="management-field-label">Estimated days</span>
              <input type="number" min="1" step="1" required value={editForm.estimated_days} aria-describedby={String(editForm.estimated_days).trim() !== "" ? estimatedDaysHintId : undefined} onChange={(event) => setEditForm({ ...editForm, estimated_days: event.target.value })} />
            </label>
            {String(editForm.estimated_days).trim() !== "" ? <span className="management-field-hint" id={estimatedDaysHintId}>{formatEstimatedDays(editForm.estimated_days)}</span> : null}
          </div>
        </div>
        {tierFormError ? <p className="logistics-form-error" role="alert">{tierFormError}</p> : null}
        <div className="management-tier-form-actions">
          <Button type="submit" variant="primary" size="sm" disabled={submittingTier}>{submittingTier ? "Saving…" : isNew ? "Add tier" : "Save"}</Button>
          <Button type="button" variant="outline" size="sm" disabled={submittingTier} onClick={cancelTierForm}>Cancel</Button>
        </div>
      </form>
    );
  }

  const canManageTiers = hasAnyRole(ACTION_ACCESS.manageServiceTiers);
  const tierColumnCount = canManageTiers ? 6 : 5;
  const branchesPagination = branchesResource.pagination ?? branchesResource.staleData?.pagination ?? { page: branchesList.page, limit: branchesList.limit, total_items: 0, total_pages: 0 };
  const couriersPagination = couriersResource.pagination ?? couriersResource.staleData?.pagination ?? { page: couriersList.page, limit: couriersList.limit, total_items: 0, total_pages: 0 };

  return (
    <AppLayout>
      <div className="logistics-page management-page">
        <div className="page-head"><h1>Logistics Management</h1></div>
        {optionsError ? (
          <LogisticsNotice message="Branches are unavailable for courier assignments." error={optionsError} />
        ) : null}
        <div className="logistics-grid management-grid">
          <section className="management-section">
            <h2>Branches</h2>
            <form className="logistics-form-card management-form" onSubmit={handleAddBranch} noValidate>
              <BranchFields form={newBranch} errors={createFieldErrors} onChange={(patch) => setNewBranch((current) => ({ ...current, ...patch }))} />
              {branchErrorScope === "create" && branchError ? <p className="logistics-form-error" role="alert">{branchError}</p> : null}
              <Button type="submit" variant="primary" size="md" disabled={submittingBranch}><Plus size={16} /> {submittingBranch && !editingBranchId ? "Adding…" : "Add Branch"}</Button>
            </form>
            <p className="management-note">Availability stops new automatic assignments only - in-flight parcels and manual assignment are unaffected.</p>
            <SearchField value={branchesSearch.value} onChange={branchesSearch.setValue} onSubmit={branchesSearch.submit} onClear={branchesSearch.clear} label="Search branches" placeholder="Name or location" />
            {branchErrorScope === "list" && branchError ? <p className="logistics-form-error" role="alert">{branchError}</p> : null}
            {branchesResource.error && visibleBranches.length > 0 ? (
              <LogisticsNotice message="Could not load branches. Showing previous results." error={branchesResource.error} onRetry={retryBranches} />
            ) : null}
            <div className="management-list-wrap" aria-busy={branchesResource.loading}>
              <ListState resource={branchesResource} items={visibleBranches} query={branchesList.q} label="branches" onClear={branchesSearch.clear} onRetry={retryBranches}>
                <ul className="logistics-list">
                  {visibleBranches.map((branch) => {
                    const editing = editingBranchId === branch.branch_id;
                    return (
                      <li key={branch.branch_id} className={`logistics-list-row management-row${editing ? " is-editing" : ""}`} aria-current={editing ? "true" : undefined}>
                        {editing ? (
                          <form className="logistics-edit-form" onSubmit={handleEditBranchSubmit} noValidate>
                            <p className="management-editing-label">Editing {branch.branch_name}</p>
                            <BranchFields form={branchForm} errors={editFieldErrors} onChange={(patch) => setBranchForm((current) => ({ ...current, ...patch }))} />
                            {branchErrorScope === "edit" && branchError ? <p className="logistics-form-error" role="alert">{branchError}</p> : null}
                            <div className="logistics-edit-actions">
                              <button type="submit" className="logistics-save-btn" disabled={submittingBranch} aria-label="Save branch"><Check size={16} /></button>
                              <button type="button" className="logistics-edit-btn" disabled={submittingBranch} onClick={() => { setEditingBranchId(null); setBranchErrorScope(null); setBranchError(null); setEditFieldErrors({}); }} aria-label="Cancel editing branch"><X size={16} /></button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div>
                              <strong>{branch.branch_name}</strong> - {branch.contact_number}
                              <br />
                              <small>{branch.city_municipality}, {branch.province}</small>
                              <br />
                              <small>{branch.latitude != null && branch.longitude != null ? `Pinned at ${branch.latitude}, ${branch.longitude}` : "No coordinates - excluded from nearest-branch assignment"}</small>
                            </div>
                            <div className="logistics-edit-actions">
                              <label className="management-availability">
                                <input type="checkbox" checked={branch.is_available ?? true} disabled={togglingBranchId === branch.branch_id} onChange={() => handleToggleAvailability(branch)} />
                                {(branch.is_available ?? true) ? "Available" : "Paused"}
                              </label>
                              <button type="button" className="logistics-edit-btn" onClick={() => startEditingBranch(branch)} aria-label={`Edit ${branch.branch_name}`}><Pencil size={16} /></button>
                              <button type="button" className="logistics-delete-btn" onClick={() => requestRetireBranch(branch)} aria-label={`Retire ${branch.branch_name}`}><Trash2 size={16} /></button>
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </ListState>
            </div>
            <PaginationControls pagination={branchesPagination} onPageChange={branchesList.setPage} onLimitChange={branchesList.setLimit} disabled={branchesResource.loading} ariaLabel="Branches pagination" />
          </section>

          <section className="management-section">
            <h2>Couriers</h2>
            <p className="management-note">Create courier accounts in Admin.</p>
            <SearchField value={couriersSearch.value} onChange={couriersSearch.setValue} onSubmit={couriersSearch.submit} onClear={couriersSearch.clear} label="Search couriers" placeholder="Name, phone, vehicle, or branch" />
            {courierErrorScope === "list" && courierError ? <p className="logistics-form-error" role="alert">{courierError}</p> : null}
            {couriersResource.error && visibleCouriers.length > 0 ? (
              <LogisticsNotice message="Could not load couriers. Showing previous results." error={couriersResource.error} onRetry={couriersResource.reload} />
            ) : null}
            <div className="management-list-wrap" aria-busy={couriersResource.loading}>
              <ListState resource={couriersResource} items={visibleCouriers} query={couriersList.q} label="couriers" onClear={couriersSearch.clear} onRetry={couriersResource.reload}>
                <ul className="logistics-list">
                  {visibleCouriers.map((courier) => {
                    const editing = editingCourierId === courier.courier_id;
                    return (
                      <li key={courier.courier_id} className={`logistics-list-row management-row${editing ? " is-editing" : ""}`} aria-current={editing ? "true" : undefined}>
                        {editing ? (
                          <form className="logistics-edit-form" onSubmit={handleEditCourierSubmit} noValidate>
                            <p className="management-editing-label">Editing {courier.full_name}</p>
                            <input aria-label="Phone number" aria-invalid={courierErrorScope === "edit"} placeholder="Phone number" required value={courierForm.phone_number} onChange={(event) => setCourierForm({ ...courierForm, phone_number: event.target.value })} />
                            <input aria-label="Vehicle type" aria-invalid={courierErrorScope === "edit"} placeholder="Vehicle type" required value={courierForm.vehicle_type} onChange={(event) => setCourierForm({ ...courierForm, vehicle_type: event.target.value })} />
                            <select aria-label="Assigned branch" value={courierForm.assigned_branch_id} onChange={(event) => setCourierForm({ ...courierForm, assigned_branch_id: event.target.value })}>
                              <option value="">Unassign branch</option>
                              {branchOptions.map((branch) => <option key={branch.branch_id} value={branch.branch_id}>{branch.branch_name}</option>)}
                            </select>
                            {courierErrorScope === "edit" && courierError ? <p className="logistics-form-error" role="alert">{courierError}</p> : null}
                            <div className="logistics-edit-actions">
                              <button type="submit" className="logistics-save-btn" disabled={submittingCourier} aria-label="Save courier"><Check size={16} /></button>
                              <button type="button" className="logistics-edit-btn" disabled={submittingCourier} onClick={() => { setEditingCourierId(null); setCourierError(null); setCourierErrorScope(null); }} aria-label="Cancel editing courier"><X size={16} /></button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div>
                              <strong>{courier.full_name}</strong> - {courier.phone_number || "No phone"}
                              <br />
                              <small>{courier.vehicle_type || "No vehicle"} • Branch: {courier.assigned_branch_name || "None"}</small>
                            </div>
                            <div className="logistics-edit-actions">
                              <button type="button" className="logistics-edit-btn" onClick={() => startEditingCourier(courier)} aria-label={`Edit ${courier.full_name}`}><Pencil size={16} /></button>
                              <button type="button" className="logistics-delete-btn" onClick={() => requestDeleteCourier(courier)} aria-label={`Delete ${courier.full_name}`}><Trash2 size={16} /></button>
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </ListState>
            </div>
            <PaginationControls pagination={couriersPagination} onPageChange={couriersList.setPage} onLimitChange={couriersList.setLimit} disabled={couriersResource.loading} ariaLabel="Couriers pagination" />
          </section>

          <section className="management-section management-tiers">
            <div className="management-section-head">
              <h2>Service Tiers</h2>
              {canManageTiers && editingTierId !== NEW_TIER ? (
                <Button type="button" variant="outline" size="sm" onClick={startAddingTier}><Plus size={16} /> Add tier</Button>
              ) : null}
            </div>
            {tierNotice ? <AlertBanner variant="success" role="status">{tierNotice}</AlertBanner> : null}
            {tierListError ? <p className="logistics-form-error" role="alert">{tierListError}</p> : null}
            {editingTierId === NEW_TIER ? <div className="management-tier-new">{renderTierForm()}</div> : null}
            {tiersLoading && serviceTiers.length === 0 ? <ListRowsSkeleton rows={3} label="Loading service tiers" /> : (
              <>
                {tierLoadError ? <LogisticsNotice message="Could not load service tiers." error={tierLoadError} onRetry={reloadTiers} /> : null}
                {serviceTiers.length === 0 && !tierLoadError ? <LogisticsNotice message="No service tiers yet." /> : serviceTiers.length > 0 ? (
                  <div className="table-card management-tier-table">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Tier</th>
                          <th scope="col">Base fee</th>
                          <th scope="col">Per kg</th>
                          <th scope="col">Per km</th>
                          <th scope="col">Estimated</th>
                          {canManageTiers ? <th scope="col" className="management-tier-actions">Actions</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {serviceTiers.map((tier) => (
                          editingTierId === tier.tier_id ? (
                            <tr key={tier.tier_id} className="is-editing" aria-current="true">
                              <td colSpan={tierColumnCount}>{renderTierForm()}</td>
                            </tr>
                          ) : (
                            <tr key={tier.tier_id} ref={(el) => { tierRowRefs.current[tier.tier_id] = el; }} tabIndex={-1}>
                              <th scope="row">{tier.tier_name}</th>
                              <td>{formatPeso(tier.base_fee)}</td>
                              <td>{formatPeso(tier.base_rate_per_kg)}</td>
                              <td>{formatPeso(tier.rate_per_km)}</td>
                              <td>{formatEstimatedDays(tier.estimated_days)}</td>
                              {canManageTiers ? (
                                <td className="management-tier-actions">
                                  <button type="button" className="logistics-edit-btn" onClick={() => startEditingTier(tier)} aria-label={`Edit ${tier.tier_name}`}><Pencil size={16} /></button>
                                  <button type="button" className="logistics-delete-btn" onClick={() => requestDeleteTier(tier)} aria-label={`Delete ${tier.tier_name}`}><Trash2 size={16} /></button>
                                </td>
                              ) : null}
                            </tr>
                          )
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </div>
        <ConfirmDialog
          open={!!confirm}
          title={confirm?.title}
          message={confirm?.message}
          confirmLabel={confirm?.confirmLabel}
          dismissOnly={Boolean(confirm?.dismissOnly)}
          onConfirm={() => { confirm?.onConfirm?.(); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      </div>
    </AppLayout>
  );
}
