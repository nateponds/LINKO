import { useId, useState } from "react";
import Button from "../../components/ui/Button";
import MapPicker from "../../components/ui/MapPicker";
import { EMPTY_PIN } from "./branchForm.js";

// Persistent visible label + helper/error text per field (issue #88). The
// label stays associated through htmlFor/id and the description switches
// from hint to field-level error while that field is invalid.
function LabeledInput({ id, label, hint, error, ...inputProps }) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="management-field">
      <label className="management-field-label" htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...inputProps} />
      {error ? (
        <p className="logistics-form-error" id={`${id}-error`}>{error}</p>
      ) : hint ? (
        <p className="management-field-hint" id={`${id}-hint`}>{hint}</p>
      ) : null}
    </div>
  );
}

export default function BranchFields({ form, onChange, errors = {} }) {
  const [mapStatus, setMapStatus] = useState("loading");
  const hasPin = form.latitude !== "" || form.longitude !== "";
  const fieldId = useId();
  const id = (field) => `${fieldId}-${field}`;

  const text = (field, label, { hint, required } = {}) => (
    <LabeledInput
      id={id(field)}
      label={label}
      hint={hint}
      error={errors[field]}
      required={required || undefined}
      value={form[field]}
      onChange={(event) => onChange({ [field]: event.target.value })}
    />
  );

  return (
    <>
      {text("branch_name", "Branch name", { required: true })}
      {text("contact_number", "Contact number", { required: true, hint: "7 to 15 digits; spaces, hyphens, parentheses, and + are allowed" })}
      {text("province", "Province", { required: true })}
      {text("city_municipality", "City or municipality", { required: true })}
      {text("barangay", "Barangay")}
      {text("street_address", "Street address")}
      {text("postal_code", "Postal code", { hint: "4-digit ZIP code (e.g. 6000)" })}
      <MapPicker
        latitude={form.latitude}
        longitude={form.longitude}
        onChange={({ latitude, longitude }) => onChange({ latitude: String(latitude), longitude: String(longitude) })}
        onStatusChange={setMapStatus}
      />
      {(mapStatus === "failed" || mapStatus === "no-token") && (
        <>
          <div className="management-coordinate-grid">
            <label>
              Latitude
              <input type="number" step="any" min="-90" max="90" value={form.latitude} onChange={(event) => onChange({ latitude: event.target.value })} />
            </label>
            <label>
              Longitude
              <input type="number" step="any" min="-180" max="180" value={form.longitude} onChange={(event) => onChange({ longitude: event.target.value })} />
            </label>
          </div>
          <p className="management-coordinate-hint">Enter both coordinates or leave both blank.</p>
        </>
      )}
      {mapStatus === "ready" && (
        <Button variant="danger" size="sm" className="management-clear-pin" disabled={!hasPin} onClick={() => onChange(EMPTY_PIN)}>
          Clear Pin
        </Button>
      )}
    </>
  );
}
