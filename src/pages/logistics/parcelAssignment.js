// Parcel assignment form rules shared by ParcelDetailPage. Kept pure so the
// dispatch-validation behavior stays unit-testable without component tests.

// Dispatch scans put a courier on the street: the coordinator/admin must
// explicitly pick one before saving. Both statuses are edges of the same
// transition map the backend enforces (routes/logistics shared map).
export const DISPATCH_COURIER_STATUSES = ["Out for Delivery", "Out for Return"];

export function dispatchCourierRequired(status) {
  return DISPATCH_COURIER_STATUSES.includes(status);
}

// Submit-gate for the assignment form: dispatch statuses need a nonblank
// courier pick; every other status may stay "No courier" (an explicit
// unassignment). Returns the inline error message or null when valid.
export function dispatchCourierError(status, courier) {
  if (!dispatchCourierRequired(status) || String(courier ?? "").trim()) {
    return null;
  }
  return `Select a courier before saving ${status}.`;
}

// The form preselects the current assignment only, read from the latest
// tracking log (tracking_logs is the source of truth). An unassigned parcel
// stays blank ("No courier"); suggested_courier_id is an advisory branch-pool
// hint rendered as a separate note and is never auto-selected.
export function courierSelection(parcel) {
  if (parcel?.latest_courier_id) return String(parcel.latest_courier_id);
  return "";
}
