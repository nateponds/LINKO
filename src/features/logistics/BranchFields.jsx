import { useState } from "react";
import Button from "../../components/ui/Button";
import MapPicker from "../../components/ui/MapPicker";
import { EMPTY_PIN } from "./branchForm.js";

export default function BranchFields({ form, onChange, invalid }) {
  const [mapStatus, setMapStatus] = useState("loading");
  const hasPin = form.latitude !== "" || form.longitude !== "";

  return (
    <>
      <input aria-label="Branch name" aria-invalid={invalid} placeholder="Branch name" required value={form.branch_name} onChange={(event) => onChange({ branch_name: event.target.value })} />
      <input aria-label="Contact number" aria-invalid={invalid} placeholder="Contact number" required value={form.contact_number} onChange={(event) => onChange({ contact_number: event.target.value })} />
      <input aria-label="Province" aria-invalid={invalid} placeholder="Province" required value={form.province} onChange={(event) => onChange({ province: event.target.value })} />
      <input aria-label="City or municipality" aria-invalid={invalid} placeholder="City or municipality" required value={form.city_municipality} onChange={(event) => onChange({ city_municipality: event.target.value })} />
      <input aria-label="Barangay" placeholder="Barangay" value={form.barangay} onChange={(event) => onChange({ barangay: event.target.value })} />
      <input aria-label="Street address" placeholder="Street address" value={form.street_address} onChange={(event) => onChange({ street_address: event.target.value })} />
      <input aria-label="Postal code" placeholder="Postal code" value={form.postal_code} onChange={(event) => onChange({ postal_code: event.target.value })} />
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
