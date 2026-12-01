// Callers own their own `open` state; there is no context or portal here.
// ponytail: no `busy`/in-flight prop - every caller closes the dialog
// synchronously in onConfirm, so it unmounts before a second click can land.
// Add one only if a caller needs to keep the dialog open across an await.
import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useDialogFocus } from "./useDialogFocus";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import "./Modal.css";

// Keep in sync with the .confirm-dialog slide-out duration in settings.css.
const EXIT_MS = 200;

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  dismissOnly = false,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const cancelButtonRef = useRef(null);
  // Stay mounted for one animation after `open` flips false, so the dialog
  // can slide back out instead of vanishing. `closing` drives the exit class.
  const [closing, setClosing] = useState(false);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) return undefined;
    return lockBodyScroll();
  }, [open]);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }

    if (!wasOpen.current) return;   // never opened; nothing to animate out
    wasOpen.current = false;
    setClosing(true);
    const timer = setTimeout(() => setClosing(false), EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  useDialogFocus({
    open,
    dialogRef,
    initialFocusRef: cancelButtonRef,
    onEscape: onCancel,
    closeOnBack: true,
  });

  if (!open && !closing) return null;

  // `open` wins over a stale `closing` so reopening mid-exit snaps back to
  // the entrance animation rather than finishing the slide-out.
  const isClosing = closing && !open;

  return (
    <div
      className={`ui-modal-backdrop confirm-dialog-backdrop${isClosing ? " is-closing" : ""}`}
      onClick={(e) => {
        if (isClosing) return;
        if (e.target === e.currentTarget) onCancel?.();
      }}
    >
      <div
        className={`ui-modal confirm-dialog${isClosing ? " is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex="-1"
        ref={dialogRef}
      >
        <div className="ui-modal__body confirm-dialog-body">
          <span className="confirm-dialog-icon">
            <AlertTriangle size={40} strokeWidth={2.5} />
          </span>
          <h3 id={titleId}>{title}</h3>
          <p>{message}</p>
          <div className="confirm-dialog-actions">
            {dismissOnly ? null : (
              <button
                type="button"
                className="settings-btn settings-btn-outline"
                ref={cancelButtonRef}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
            )}
            <button
              type="button"
              className={`settings-btn ${dismissOnly ? "settings-btn-outline" : "settings-btn-danger"}`}
              ref={dismissOnly ? cancelButtonRef : undefined}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
