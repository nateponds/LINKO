import { useId, useState } from "react";
import Button from "../../components/ui/Button";
import { courierProfilePayload, courierProfileProblems } from "./courierProfile.js";

// Inline remediation form for a user flagged with a missing courier profile
// (issue #86). Prefills from the soft-deleted couriers row when one exists so
// the admin only confirms the details before reactivating it.
export default function CourierProfileSetup({
  profile,
  branches,
  saving = false,
  errors = {},
  onSave,
}) {
  const idPrefix = useId();
  const [form, setForm] = useState({
    phone_number: profile?.phone_number ?? "",
    vehicle_type: profile?.vehicle_type ?? "",
    assigned_branch_id: profile?.assigned_branch_id ?? "",
  });
  const [problems, setProblems] = useState({});
  const fieldErrors = { ...problems, ...errors };

  const update = (field) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [field]: value }));
    setProblems((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextProblems = courierProfileProblems(form);
    setProblems(nextProblems);
    if (Object.keys(nextProblems).length > 0) return;
    onSave(courierProfilePayload(form));
  };

  const errorId = (field) => `${idPrefix}-${field}-error`;

  return (
    <form className="admin-profile-form" onSubmit={handleSubmit}>
      <p className="admin-profile-form-note">
        This user holds the courier role but has no active courier profile, so
        they are missing from Logistics Management. Save their details to
        reactivate it.
      </p>
      <div className="admin-profile-fields">
        <label className="admin-profile-field">
          <span>Phone number</span>
          <input
            value={form.phone_number}
            onChange={update("phone_number")}
            aria-invalid={fieldErrors.phone_number ? true : undefined}
            aria-describedby={fieldErrors.phone_number ? errorId("phone_number") : undefined}
          />
          {fieldErrors.phone_number ? (
            <p className="logistics-form-error" id={errorId("phone_number")}>
              {fieldErrors.phone_number}
            </p>
          ) : null}
        </label>
        <label className="admin-profile-field">
          <span>Vehicle type</span>
          <input
            value={form.vehicle_type}
            onChange={update("vehicle_type")}
            aria-invalid={fieldErrors.vehicle_type ? true : undefined}
            aria-describedby={fieldErrors.vehicle_type ? errorId("vehicle_type") : undefined}
          />
          {fieldErrors.vehicle_type ? (
            <p className="logistics-form-error" id={errorId("vehicle_type")}>
              {fieldErrors.vehicle_type}
            </p>
          ) : null}
        </label>
        <label className="admin-profile-field">
          <span>Branch</span>
          <select
            value={String(form.assigned_branch_id ?? "")}
            onChange={update("assigned_branch_id")}
            aria-invalid={fieldErrors.assigned_branch_id ? true : undefined}
            aria-describedby={
              fieldErrors.assigned_branch_id ? errorId("assigned_branch_id") : undefined
            }
          >
            <option value="">No branch</option>
            {(Array.isArray(branches) ? branches : []).map((branch) => (
              <option key={branch.branch_id} value={String(branch.branch_id)}>
                {branch.branch_name}
              </option>
            ))}
          </select>
          {fieldErrors.assigned_branch_id ? (
            <p className="logistics-form-error" id={errorId("assigned_branch_id")}>
              {fieldErrors.assigned_branch_id}
            </p>
          ) : null}
        </label>
      </div>
      <Button type="submit" size="sm" disabled={saving}>
        {saving ? "Saving…" : "Save courier profile"}
      </Button>
    </form>
  );
}
