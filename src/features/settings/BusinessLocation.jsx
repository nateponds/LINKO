import { Skeleton, SkeletonStatus } from "../../components/ui/Skeleton";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { apiGet, apiSend } from "../../lib/api";
import AlertBanner from "../../components/ui/AlertBanner";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import LocationModal from "./LocationModal";
import { addressBookCopy, formatAddress } from "./addressCopy";
import { CheckCircle2, AlertCircle, MapPin } from "lucide-react";

function deleteBlockReason(address, count) {
  if (count <= 1) return "Add another address before deleting the last one";
  if (address.is_default) return "Set another address as the default before deleting this one";
  return null;
}

export default function BusinessLocation() {
  const { activeBusiness, activeBusinessId, refreshAuth } = useAuth();
  const copy = addressBookCopy(activeBusiness);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [editor, setEditor] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const loadAddresses = useCallback(async () => {
    const data = await apiGet("/api/settings/addresses");
    setAddresses(Array.isArray(data.addresses) ? data.addresses : []);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await apiGet("/api/settings/addresses", { signal });
        if (signal.aborted) return;
        setAddresses(Array.isArray(data.addresses) ? data.addresses : []);
      } catch (err) {
        if (!signal.aborted && err.name !== "AbortError") {
          setAddresses([]);
          setLoadError(true);
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [activeBusinessId, loadAttempt]);

  async function afterChange(message) {
    setNotice(message);
    setActionError(null);
    await refreshAuth();
    await loadAddresses();
  }

  async function makeDefault(address) {
    setActionError(null);
    try {
      await apiSend(`/api/settings/addresses/${address.address_id}/default`, { method: "POST" });
      await afterChange(`${address.label} is now the default ${copy.noun}.`);
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function removeAddress(address) {
    setActionError(null);
    try {
      await apiSend(`/api/settings/addresses/${address.address_id}`, { method: "DELETE" });
      await afterChange(`${address.label} removed.`);
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <div className="settings-section">
      <div className="settings-section-header">
        <h1>{copy.heading}</h1>
        <p>{copy.intro}</p>
      </div>

      {notice && <AlertBanner variant="success" className="address-book-notice">{notice}</AlertBanner>}
      {actionError && <AlertBanner variant="error" className="address-book-notice">{actionError}</AlertBanner>}

      <div className="settings-card">
        <div className="settings-card-body">
          {loading ? (
            <SkeletonStatus label="Loading addresses" className="skeleton-stack">
              <Skeleton width="40%" height="1em" />
              <Skeleton width="70%" height="1em" />
            </SkeletonStatus>
          ) : loadError ? (
            <AlertBanner
              variant="error"
              action={<Button variant="outline" size="sm" onClick={() => setLoadAttempt((previous) => previous + 1)}>Try again</Button>}
            >
              Could not load addresses.
            </AlertBanner>
          ) : addresses.length === 0 ? (
            <p className="location-context">No addresses yet. Add one to pin this business.</p>
          ) : (
            <ul className="address-list">
              {addresses.map((address) => {
                const blocked = deleteBlockReason(address, addresses.length);
                const line = formatAddress(address);
                return (
                  <li key={address.address_id} className="address-row">
                    <div className="address-row-main">
                      <div className="address-row-title">
                        <MapPin size={16} />
                        <strong>{address.label}</strong>
                        {address.is_default && <Badge variant="success">Default</Badge>}
                        {address.has_coordinates ? (
                          <Badge variant="success">
                            <CheckCircle2 size={14} /> Pinned
                          </Badge>
                        ) : (
                          <Badge variant="warning">
                            <AlertCircle size={14} /> Not pinned
                          </Badge>
                        )}
                      </div>
                      <p className="location-context">{line || "No street details yet"}</p>
                      {blocked && (
                        <p className="location-context" id={`address-delete-reason-${address.address_id}`}>
                          {blocked}
                        </p>
                      )}
                    </div>
                    <div className="address-row-actions">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setNotice(null);
                          setEditor({ mode: "edit", address });
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={address.is_default}
                        onClick={() => { void makeDefault(address); }}
                      >
                        Set default
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={Boolean(blocked)}
                        title={blocked ?? "Delete this address"}
                        aria-describedby={blocked ? `address-delete-reason-${address.address_id}` : undefined}
                        onClick={() => setConfirm({
                          title: `Delete ${address.label}?`,
                          message: "This removes the address from the book. The default pin is unchanged.",
                          confirmLabel: "Delete address",
                          onConfirm: () => { void removeAddress(address); },
                        })}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="location-actions">
            <Button
              variant="primary"
              onClick={() => {
                setNotice(null);
                setEditor({ mode: "add", address: null });
              }}
            >
              {copy.add}
            </Button>
          </div>
        </div>
      </div>

      {editor && (
        <LocationModal
          key={editor.address?.address_id ?? "new"}
          open
          address={editor.address}
          onClose={() => setEditor(null)}
          onSaved={async (saved) => {
            setEditor(null);
            await afterChange(
              editor.mode === "add"
                ? `${saved.label} added.`
                : `${saved.label} updated.`,
            );
          }}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={() => { confirm?.onConfirm?.(); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
