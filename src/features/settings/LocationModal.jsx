import { useEffect, useState, useRef, useCallback } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { apiSend } from "../../lib/api";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import MapPicker from "../../components/ui/MapPicker";
import { addressBookCopy } from "./addressCopy";
import { X, AlertTriangle } from "lucide-react";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import { useDialogFocus } from "../../components/ui/useDialogFocus";

const TEXT_FIELDS = [
  { key: "label", label: "Label" },
  { key: "province", label: "Province" },
  { key: "city_municipality", label: "City / Municipality" },
  { key: "barangay", label: "Barangay" },
  { key: "street_address", label: "Street Address" },
  { key: "postal_code", label: "Postal Code" },
];

function toForm(data) {
  const form = {};
  for (const { key } of TEXT_FIELDS) form[key] = data?.[key] ?? "";
  form.latitude = String(data?.latitude ?? "");
  form.longitude = String(data?.longitude ?? "");
  return form;
}

const formsEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const INITIAL_MAP_STATUS = import.meta.env.VITE_MAPBOX_TOKEN ? "loading" : "no-token";

export default function LocationModal({ open, onClose, onSaved, address = null }) {
  const { activeBusiness, refreshAuth } = useAuth();
  const copy = addressBookCopy(activeBusiness);
  const modalNoun = copy.modalTitle.toLowerCase();
  const isEdit = Boolean(address?.address_id);
  
  const [form, setForm] = useState(() => toForm(address));
  const [savedForm, setSavedForm] = useState(() => toForm(address));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  
  const [mapStatus, setMapStatus] = useState(INITIAL_MAP_STATUS);
  const [confirmClose, setConfirmClose] = useState(false);

  const modalRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    return lockBodyScroll();
  }, [open]);

  const dirty = !formsEqual(form, savedForm);

  const requestClose = useCallback(() => {
    if (dirty) {
      setConfirmClose(true);
    } else {
      onClose();
    }
  }, [dirty, onClose]);

  useDialogFocus({
    open,
    dialogRef: modalRef,
    initialFocusRef: closeButtonRef,
    onEscape: requestClose,
  });

  const update = (key) => (e) => {
    setForm((current) => ({ ...current, [key]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaveError(null);

    const lat = form.latitude.trim();
    const lng = form.longitude.trim();
    if ((lat === "") !== (lng === "")) {
      setSaveError("Provide both latitude and longitude, or neither");
      return;
    }

    setSaving(true);
    try {
      const body = {
        label: form.label,
        province: form.province,
        city_municipality: form.city_municipality,
        barangay: form.barangay,
        street_address: form.street_address,
        postal_code: form.postal_code,
        latitude: lat === "" ? null : Number(lat),
        longitude: lng === "" ? null : Number(lng),
      };
      const saved = await apiSend(
        isEdit ? `/api/settings/addresses/${address.address_id}` : "/api/settings/addresses",
        { method: isEdit ? "PUT" : "POST", body },
      );
      const next = toForm(saved);
      setForm(next);
      setSavedForm(next);
      await refreshAuth();
      onSaved(saved);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleClearPin = () => {
    setForm(current => ({ ...current, latitude: "", longitude: "" }));
  };

  if (!open) return null;

  return (
    <div className="settings-modal-backdrop" onClick={(e) => {
      if (e.target === e.currentTarget) requestClose();
    }}>
      <div 
        className="settings-modal-dialog" 
        role="dialog" 
        aria-modal="true" 
        aria-labelledby="location-modal-title"
        aria-describedby="location-modal-description"
        ref={modalRef}
        tabIndex="-1"
      >
        <div className="settings-modal-header">
          <div className="settings-modal-title-group">
            <h2 id="location-modal-title" className="settings-modal-title">
              {isEdit ? `Edit ${modalNoun}` : `Add ${modalNoun}`}
            </h2>
            <p id="location-modal-description" className="settings-modal-subtitle">
              {copy.modalTitle} for {activeBusiness?.business_name}
            </p>
          </div>
          <button
            type="button"
            className="settings-modal-close"
            ref={closeButtonRef}
            onClick={requestClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>

        {confirmClose ? (
          <div className="settings-modal-body settings-modal-confirm">
            <AlertTriangle size={48} color="#f59f00" />
            <h3>Discard unsaved changes?</h3>
            <p>You have made changes to your location that haven't been saved.</p>
            <div className="settings-modal-confirm-actions">
              <Button variant="outline" size="sm" onClick={() => {
                setMapStatus(INITIAL_MAP_STATUS);
                setConfirmClose(false);
              }}>
                Keep editing
              </Button>
              <Button variant="danger" size="sm" onClick={() => {
                setConfirmClose(false);
                onClose();
              }}>
                Discard changes
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="settings-modal-form logistics-form-card modal-form-override">
            <div className="settings-modal-layout">
              <div className="settings-modal-fields">
                {TEXT_FIELDS.map(({ key, label }) => (
                  <div key={key} className="settings-field-group">
                    <label htmlFor={`field-${key}`}>{label}</label>
                    <input
                      id={`field-${key}`}
                      type="text"
                      placeholder={label}
                      required
                      value={form[key]}
                      onChange={update(key)}
                    />
                  </div>
                ))}
              </div>
              
              <div className="settings-modal-map">
                <div className="settings-field-group">
                  <label>Map Pin</label>
                  <div className="map-picker-container">
                    <MapPicker
                      latitude={form.latitude}
                      longitude={form.longitude}
                      onChange={({ latitude, longitude }) => {
                        setForm((current) => ({
                          ...current,
                          latitude: String(latitude),
                          longitude: String(longitude),
                        }));
                      }}
                      onStatusChange={setMapStatus}
                    />
                  </div>
                </div>

                {(mapStatus === "failed" || mapStatus === "no-token") && (
                  <>
                    <div className="settings-modal-coords">
                      <div className="settings-field-group">
                        <label htmlFor="field-latitude">Latitude</label>
                        <input id="field-latitude" type="number" step="any" min="-90" max="90" placeholder="Latitude"
                          value={form.latitude} onChange={update("latitude")} />
                      </div>
                      <div className="settings-field-group">
                        <label htmlFor="field-longitude">Longitude</label>
                        <input id="field-longitude" type="number" step="any" min="-180" max="180" placeholder="Longitude"
                          value={form.longitude} onChange={update("longitude")} />
                      </div>
                    </div>
                    <p className="settings-modal-hint">
                      Enter both coordinates or leave both blank. Clearing both
                      unpins the business.
                    </p>
                  </>
                )}
              </div>
            </div>

            {saveError && <AlertBanner variant="error" className="settings-modal-notice">{saveError}</AlertBanner>}
            
            <div className="settings-modal-footer">
              <div className="settings-modal-footer-start">
                {mapStatus === "ready" && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={handleClearPin}
                    disabled={form.latitude === "" && form.longitude === ""}
                  >
                    Clear Pin
                  </Button>
                )}
              </div>
              <div className="settings-modal-footer-end">
                <Button variant="outline" size="sm" onClick={requestClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={saving || !dirty}>
                  {saving ? "Saving…" : "Save address"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
