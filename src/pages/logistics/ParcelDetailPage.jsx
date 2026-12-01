import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AppLayout from "../../layouts/AppLayout";
import TrackingTimeline from "../../features/logistics/TrackingTimeline";
import Button from "../../components/ui/Button";
import SupportModal from "../../components/ui/SupportModal";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { ParcelRouteMap } from "../../components/ui/MapPicker";
import { peso, shortDate } from "../../lib/format";
import {
  returnTriggeredFromHistory,
  isReturning,
  isTerminalStatus,
  ONE_TAP_REMARKS,
  FAIL_REASONS,
} from "../../lib/statusWorkflow";
import { useAuth } from "../../auth/AuthProvider";
import { ACTION_ACCESS, ROUTE_ACCESS } from "../../auth/roleAccess";
import { apiGet, apiSend } from "../../lib/api";
import { LogisticsNotice } from "./LogisticsStates";
import { courierActionCue, nextStatusesForRole, trackingActionLabel } from "./workflowHints";
import { courierSelection, dispatchCourierError } from "./parcelAssignment";
import { ParcelDetailSkeleton } from "../../components/ui/pageSkeletons";
import "./logistics.css";

/* Parcel detail + tracking timeline, backed by GET /api/parcels/:id.
   Demonstrates the ERD's core design decision live: current status is the
   latest tracking_logs row, not a column on parcels. */

const addressLine = (a) =>
  [a.street_address, a.barangay, a.city_municipality, a.province, a.postal_code]
    .filter(Boolean)
    .join(", ");

export default function ParcelDetailPage() {
  const { parcelId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [reloadToken, setReloadToken] = useState(0);
  const [loadState, setLoadState] = useState({ key: null, parcel: null, notFound: false, error: null, branches: [], couriers: [] });
  const { hasAnyRole } = useAuth();
  const [supportOpen, setSupportOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);

  // Update form state
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState(null);
  const [formStatus, setFormStatus] = useState("");
  const [formBranch, setFormBranch] = useState("");
  const [formCourier, setFormCourier] = useState("");
  const [formRemarks, setFormRemarks] = useState("");
  const statusSelectRef = useRef(null);
  const canUpdateAssignment = hasAnyRole(ACTION_ACCESS.assignParcel);

  const loadKey = `${parcelId}:${reloadToken}`;

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const [parcelData, branchData, courierData] = await Promise.all([
          apiGet(`/api/parcels/${parcelId}`, { signal: controller.signal }).catch((e) => {
            if (e.status === 404) return null;
            throw e;
          }),
          apiGet("/api/branches/options", { signal: controller.signal }).catch((e) => {
            if (e?.name !== "AbortError") console.error("Failed to load branch options:", e);
            return [];
          }),
          apiGet("/api/couriers/options", { signal: controller.signal }).catch((e) => {
            if (e?.name !== "AbortError") console.error("Failed to load courier options:", e);
            return [];
          }),
        ]);
        if (cancelled) return;
        setLoadState({
          key: loadKey,
          parcel: parcelData,
          notFound: !parcelData,
          error: null,
          branches: Array.isArray(branchData) ? branchData : [],
          couriers: Array.isArray(courierData) ? courierData : [],
        });
        if (parcelData) {
          setFormBranch(parcelData.latest_branch_id ? String(parcelData.latest_branch_id) : "");
          setFormCourier(courierSelection(parcelData));
        }
      } catch (err) {
        if (cancelled || err?.name === "AbortError") return;
        setLoadState((previous) => ({
          ...previous,
          key: loadKey,
          parcel: null,
          notFound: false,
          error: err.message,
        }));
      }
    }

    load();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [loadKey, parcelId]);

  const loading = loadState.key !== loadKey;
  const parcel = loading ? null : loadState.parcel;
  const notFound = !loading && loadState.notFound;
  const error = !loading && loadState.error;
  const branches = loadState.branches;
  const couriers = loadState.couriers;

  // The complete options endpoint is intentionally unpaged and exposes the
  // allowed assignees directly; branch compatibility is enforced server-side.
  const filteredCouriers = couriers;
  // Return leg is derived from the rendered history - retry cap or a hard-fail
  // reason opens it. Mirrors the backend's return_triggered list field.
  const returnTriggered = returnTriggeredFromHistory(parcel?.tracking_history);
  const statusOptions = nextStatusesForRole(
    parcel?.current_status,
    returnTriggered,
    canUpdateAssignment,
  );
  const canLogParcelStatus = hasAnyRole(ACTION_ACCESS.logParcelStatus);
  const canLogTrackingUpdate = canLogParcelStatus && statusOptions.length > 0;
  const selectedStatus = statusOptions.includes(formStatus)
    ? formStatus
    : statusOptions.includes(parcel?.current_status)
      ? parcel.current_status
      : statusOptions[0] ?? "";
  // Return-leg red cue: return triggered and not yet back at the sender.
  const returning = isReturning(parcel?.current_status, returnTriggered);
  const outForReturn = parcel?.current_status === "Out for Return";
  const lastScan = parcel?.tracking_history?.at(-1);
  const branchLabel = parcel?.latest_branch_id ? (lastScan?.branch_name ?? "-") : "Unassigned";
  const courierLabel = parcel?.latest_courier_id
    ? (lastScan?.courier_name ?? "-")
    : "Unassigned";

  function goBack() {
    if (location.key === "default") {
      const courierList = !canUpdateAssignment && hasAnyRole(ROUTE_ACCESS["/courier"]);
      navigate(courierList ? "/courier" : "/logistics", { replace: true });
    } else {
      navigate(-1);
    }
  }

  // Validate first so an invalid update never opens a confirmation dialog.
  function handleTrackingSubmit() {
    if (updating) return;
    if (!statusOptions.includes(selectedStatus)) {
      setUpdateError(`${selectedStatus || "That status"} is not a legal next step from ${parcel?.current_status ?? "the current status"}.`);
      return;
    }
    if (selectedStatus === "Cancelled" && !formRemarks.trim()) {
      setUpdateError("A cancellation reason is required.");
      return;
    }
    if (selectedStatus === "Delivery Failed" && !FAIL_REASONS.includes(formRemarks)) {
      setUpdateError("A failure reason is required.");
      return;
    }
    // Dispatch legs move the parcel with a courier on the street: block the
    // save before any confirmation dialog. Courier callers are exempt - their
    // identity is stamped server-side, so the form courier stays blank.
    if (canUpdateAssignment) {
      const courierError = dispatchCourierError(selectedStatus, formCourier);
      if (courierError) {
        setUpdateError(courierError);
        return;
      }
    }
    const receiver = parcel?.receiver?.business_name ?? "the receiver";
    if (selectedStatus === "Delivered" || selectedStatus === "Returned") {
      const returned = selectedStatus === "Returned";
      const sender = parcel?.sender?.business_name ?? "the sender";
      setConfirm({
        title: returned ? "Confirm return to sender?" : "Mark as delivered?",
        message: returned
          ? `Confirm parcel #${parcelId} has been handed back to ${sender}? This closes the return and cannot be undone.`
          : `Mark parcel #${parcelId} to ${receiver} as Delivered? This closes the delivery and cannot be undone.`,
        confirmLabel: returned ? "Confirm returned" : "Mark delivered",
        onConfirm: () => { void submitTrackingUpdate(); },
      });
      return;
    }
    if (selectedStatus === "Cancelled") {
      setConfirm({
        title: "Cancel parcel?",
        message: `Cancel parcel #${parcelId} to ${receiver} with reason "${formRemarks.trim()}"? This cannot be undone.`,
        confirmLabel: "Cancel parcel",
        onConfirm: () => { void submitTrackingUpdate(); },
      });
      return;
    }
    if (selectedStatus === "Delivery Failed") {
      setConfirm({
        title: `${trackingActionLabel(selectedStatus)}?`,
        message: `Record parcel #${parcelId} to ${receiver} as Delivery Failed with reason "${formRemarks}"? This cannot be undone.`,
        confirmLabel: trackingActionLabel(selectedStatus),
        onConfirm: () => { void submitTrackingUpdate(); },
      });
      return;
    }
    void submitTrackingUpdate();
  }

  async function submitTrackingUpdate() {
    setUpdating(true);
    setUpdateError(null);
    try {
      const body = { status_update: selectedStatus };
      if (canUpdateAssignment) {
        // Coordinator/admin override: manual remark + explicit assignment.
        if (formRemarks) body.remarks = formRemarks;
        if (formBranch) body.branch_id = Number(formBranch);
        if (formCourier) body.courier_id = Number(formCourier);
      } else {
        // Courier: fixed remark per status; Delivery Failed carries the picked
        // reason; terminal scans and branch checkpoints send nothing (backend
        // auto-generates the POD / branch-name remark).
        const remark =
          selectedStatus === "Delivery Failed" ? formRemarks : ONE_TAP_REMARKS[selectedStatus];
        if (remark) body.remarks = remark;
      }

      await apiSend(`/api/parcels/${parcelId}/tracking`, { body });
      const data = await apiGet(`/api/parcels/${parcelId}`);
      setLoadState((previous) => ({ ...previous, parcel: data, notFound: false, error: null }));
      setFormStatus("");
      setFormBranch(data.latest_branch_id ? String(data.latest_branch_id) : "");
      setFormCourier(courierSelection(data));
      setFormRemarks("");
    } catch(err) {
      setUpdateError(err.message);
    } finally {
      setUpdating(false);
    }
  }

  function jumpToNextScan() {
    const select = statusSelectRef.current;
    select.focus({ preventScroll: true });
    select.scrollIntoView({ block: "center" });
  }

  function keepScanControlVisible(event) {
    const control = event.target;
    if (!control.matches(":focus-visible")) return;

    // Recheck after the browser's focus scroll, accounting for the fixed nav.
    requestAnimationFrame(() => {
      if (document.activeElement === control) {
        control.scrollIntoView({ block: "nearest" });
      }
    });
  }

  return (
    <AppLayout>
      <div className="logistics-page parcel-detail">
        <div className="parcel-subbar">
          <button type="button" className="back-btn" onClick={goBack}>
            <ArrowLeft size={15} /> Back
          </button>
          <div className="parcel-subbar-right">
            <span className="tracking-label">Parcel No.</span>
            <span className="tracking-number">#{parcelId}</span>
          </div>
        </div>

        {loading ? (
          <ParcelDetailSkeleton />
        ) : notFound ? (
          <LogisticsNotice message="We couldn't find a parcel with that number." />
        ) : error ? (
          <LogisticsNotice
            message={`Could not load parcel #${parcelId}.`}
            error={error}
            onRetry={() => setReloadToken((token) => token + 1)}
          />
        ) : (
          <div className="parcel-wrap">
            {canLogTrackingUpdate && (
              <Button className="parcel-scan-jump" onClick={jumpToNextScan}>
                Log next scan
              </Button>
            )}
            {/* LEFT: parties, package, payment */}
            <aside className="parcel-cards">
              <div className="parcel-card route-card">
                <span className="card-heading">{outForReturn ? "Return destination · Sender" : "Origin · Sender"}</span>
                <span className="field-value"><strong>{parcel.sender.business_name}</strong></span>
                <span className="field-value muted">{parcel.sender.contact_number}</span>
                <span className="field-label">{outForReturn ? "Return address" : "Origin"}</span>
                <span className="field-value">{addressLine(parcel.origin_address)}</span>
              </div>

              <div className="parcel-card route-card">
                <span className="card-heading">{outForReturn ? "Outbound destination · Receiver" : "Destination · Receiver"}</span>
                <span className="field-value"><strong>{parcel.receiver.business_name}</strong></span>
                <span className="field-value muted">{parcel.receiver.contact_number}</span>
                <span className="field-label">{outForReturn ? "Outbound address" : "Destination"}</span>
                <span className="field-value">{addressLine(parcel.destination_address)}</span>
              </div>

              <div className="parcel-card">
                <span className="card-heading">Package</span>
                <div className="fact-grid">
                  <span className="field-label">Service Tier</span>
                  <span className="field-value">{parcel.tier.tier_name} ({parcel.tier.estimated_days}d)</span>
                  <span className="field-label">Weight</span>
                  <span className="field-value">{parcel.weight_kg == null ? "-" : `${parcel.weight_kg} kg`}</span>
                  <span className="field-label">Dimensions</span>
                  <span className="field-value">{parcel.dimensions ?? "-"}</span>
                  <span className="field-label">Distance</span>
                  <span className="field-value">
                    {parcel.total_distance_km != null ? `${parcel.total_distance_km} km` : "-"}
                  </span>
                  <span className="field-label">Estimated delivery</span>
                  <span className="field-value">{shortDate(parcel.estimated_delivery_date)}</span>
                </div>
              </div>

              <div className="parcel-card">
                <span className="card-heading">Payment</span>
                <div className="fact-grid">
                  {/* Sent only to the sender and receiver; hidden from operators. */}
                  {parcel.declared_value !== undefined && (
                    <>
                      <span className="field-label">Declared Value</span>
                      <span className="field-value">{peso(parcel.declared_value)}</span>
                    </>
                  )}
                  {parcel.payment?.amount_to_collect !== undefined ? (
                    <>
                      {/* Operator view: only the cash to collect. */}
                      <span className="field-label">Amount to Collect</span>
                      <span className="field-value"><strong>{peso(parcel.payment.amount_to_collect)}</strong></span>
                    </>
                  ) : (
                    <>
                      <span className="field-label">Shipping Fee</span>
                      <span className="field-value">{peso(parcel.shipping_fee)}</span>
                      <span className="field-label">Total ({parcel.payment?.method ?? "-"})</span>
                      <span className="field-value"><strong>{peso(parcel.payment?.amount)}</strong></span>
                    </>
                  )}
                  <span className="field-label">Payment Status</span>
                  <span className="field-value">{parcel.payment?.payment_status ?? "-"}</span>
                </div>
              </div>
            </aside>

            {/* RIGHT: status + timeline */}
            <section className={`parcel-status-panel${returning ? " is-returning" : ""}`}>
              <div className="parcel-status-head">
                <span className="status-eyebrow">
                  {returning ? "Returning to sender - this parcel is" : "This parcel is"}
                </span>
                <h1 className="status-title">{parcel.current_status ?? "Unknown"}</h1>
              </div>

              <div className="parcel-route-summary">
                <div>
                  <span className="field-label">{outForReturn ? "Return destination · Sender" : "Origin"}</span>
                  <strong>{parcel.sender.business_name}</strong>
                  <span>{addressLine(parcel.origin_address) || (outForReturn ? "No return address" : "No origin address")}</span>
                </div>
                {!outForReturn && (
                  <div>
                    <span className="field-label">Destination</span>
                    <strong>{parcel.receiver.business_name}</strong>
                    <span>{addressLine(parcel.destination_address) || "No destination address"}</span>
                  </div>
                )}
                {canUpdateAssignment && (
                  <div>
                    <span className="field-label">Current assignment</span>
                    <strong>{branchLabel}</strong>
                    <span>{courierLabel}</span>
                  </div>
                )}
              </div>

              <ParcelRouteMap
                key={`${parcel.parcel_id}-${parcel.planned_route?.length ? "planned" : "empty"}`}
                stops={parcel.planned_route}
                heading={outForReturn ? "Original outbound route" : undefined}
              />

              {canLogParcelStatus && (
                <div className="update-status-form" onFocus={keepScanControlVisible}>
                  <h3>{canUpdateAssignment ? "Assign and log the next status" : "Log the next status"}</h3>
                  {canLogTrackingUpdate ? (
                    <>
                      <div className="update-status-grid">
                        <label>
                          <span>Available updates</span>
                          <select
                            ref={statusSelectRef}
                            value={selectedStatus}
                            onChange={e => { setFormStatus(e.target.value); setUpdateError(null); }}
                          >
                            {statusOptions.map((status) => (
                              <option key={status} value={status}>{canUpdateAssignment ? status : trackingActionLabel(status, parcel.current_status)}</option>
                            ))}
                          </select>
                        </label>

                        {canUpdateAssignment && (
                          <>
                            <label>
                              <span>Branch</span>
                              <select
                                value={formBranch}
                                onChange={e => setFormBranch(e.target.value)}
                              >
                                <option value="">{parcel.latest_branch_id ? "Keep current branch" : "No branch"}</option>
                                {branches.map(b => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
                              </select>
                            </label>

                            <label>
                              <span>Courier</span>
                              <select
                                value={formCourier}
                                onChange={e => { setFormCourier(e.target.value); setUpdateError(null); }}
                              >
                                <option value="">No courier</option>
                                {filteredCouriers.map(c => (
                                  <option key={c.courier_id} value={c.courier_id}>
                                    {c.full_name}{c.active_parcel_count == null ? "" : ` · ${c.active_parcel_count} active`}
                                  </option>
                                ))}
                              </select>
                              {!parcel.latest_courier_id && parcel.suggested_courier_id && formCourier === String(parcel.suggested_courier_id) ? (
                                <span className="form-note">Suggested least-loaded courier at this branch.</span>
                              ) : null}
                            </label>
                          </>
                        )}
                      </div>

                      {/* Delivery Failed always uses the canned reason picker,
                          every role - hard reasons drive the return-leg gate, so
                          free text is never allowed here. Couriers never free-type
                          (handoff 2026-07-16 §5): the status carries a fixed remark,
                          terminal scans an auto-generated POD. Only the
                          coordinator/admin override keeps a manual remarks box for
                          the other statuses. */}
                      {selectedStatus === "Delivery Failed" ? (
                        <label className="update-remarks">
                          <span>Reason</span>
                          <select value={formRemarks} onChange={e => setFormRemarks(e.target.value)}>
                            <option value="">-- Select reason --</option>
                            {FAIL_REASONS.map((reason) => (
                              <option key={reason} value={reason}>{reason}</option>
                            ))}
                          </select>
                        </label>
                      ) : canUpdateAssignment ? (
                        <label className="update-remarks">
                          <span>{selectedStatus === "Cancelled" ? "Cancellation reason" : "Remarks"}</span>
                          <input
                            type="text"
                            value={formRemarks}
                            onChange={e => setFormRemarks(e.target.value)}
                            required={selectedStatus === "Cancelled"}
                            placeholder={
                              selectedStatus === "Cancelled"
                                ? "Required - why this parcel is being cancelled"
                                : selectedStatus === "Delivered" || selectedStatus === "Returned"
                                  ? "Optional - proof of delivery is auto-generated"
                                  : "Optional delivery notes"
                            }
                          />
                        </label>
                      ) : null}

                      {updateError && <p className="form-error" role="alert">{updateError}</p>}
                      <button
                        onClick={handleTrackingSubmit}
                        disabled={updating || !selectedStatus}
                        className="update-submit"
                      >
                        {updating ? "Saving…" : canUpdateAssignment ? "Log event" : trackingActionLabel(selectedStatus, parcel.current_status)}
                      </button>
                    </>
                  ) : (
                    <p className="form-note">
                      {isTerminalStatus(parcel.current_status)
                        ? courierActionCue(parcel.current_status, returnTriggered)
                        : "No status updates are available. If this parcel is unfinished, ask a logistics coordinator to review it."}
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                className="support-link-btn"
                onClick={() => setSupportOpen(true)}
              >
                Need help? Contact customer service
              </button>

              <TrackingTimeline parcel={parcel} />
            </section>
          </div>
        )}

        <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />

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
