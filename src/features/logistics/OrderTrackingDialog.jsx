import { useEffect, useState } from "react";
import { TrackingSkeleton } from "../../components/ui/pageSkeletons";
import Modal from "../../components/ui/Modal";
import { apiGet } from "../../lib/api";
import { statusClass } from "../../lib/format";
import TrackingTimeline from "./TrackingTimeline";

export default function OrderTrackingDialog({ order, onClose, onSupport, returnFocusRef }) {
  const { order_id: orderId, parcel_id: parcelId } = order;
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiGet(`/api/parcels/${encodeURIComponent(parcelId)}`, { signal }).then(
      (parcel) => { if (!signal.aborted) setResult({ parcel }); },
      (error) => { if (!signal.aborted) setResult({ error }); },
    );
    return () => controller.abort();
  }, [parcelId]);

  const parcel = result?.parcel;
  return (
    <Modal
      open
      title={`Track order #${orderId}`}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
      size="sm"
      footer={<button type="button" className="support-link-btn" onClick={onSupport}>Need help? Contact customer service</button>}
    >
      {!result ? (
        <TrackingSkeleton />
      ) : result.error ? (
        <p className="form-error" role="alert">Could not load tracking: {result.error.message}</p>
      ) : parcel ? (
        <>
          <p className="track-parcel-meta">
            Parcel #{parcel.parcel_id} ·{" "}
            <span className={`status ${statusClass(parcel.current_status)}`}>{parcel.current_status ?? "-"}</span>
          </p>
          <TrackingTimeline parcel={parcel} />
        </>
      ) : (
        <p className="form-note">No tracking available.</p>
      )}
    </Modal>
  );
}
