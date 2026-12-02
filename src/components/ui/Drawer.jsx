import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { useDialogFocus } from "./useDialogFocus";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import "./Drawer.css";

// Slide-over panel for ephemeral overlays (filters, cart). Not URL-driven, so
// browser Back closes it like Modal does.
export default function Drawer({
  open,
  title,
  onClose,
  side = "right",
  children,
  footer,
  className = "",
  initialFocusRef,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    return lockBodyScroll();
  }, [open]);

  useDialogFocus({
    open,
    dialogRef,
    initialFocusRef: initialFocusRef ?? closeButtonRef,
    onEscape: onClose,
    closeOnBack: true,
  });

  if (!open) return null;

  return (
    <div
      className={`ui-drawer-backdrop ui-drawer-backdrop--${side}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        className={`ui-drawer ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex="-1"
        ref={dialogRef}
      >
        <div className="ui-drawer__header">
          <h2 id={titleId} className="ui-drawer__title">{title}</h2>
          <button
            type="button"
            className="ui-drawer__close"
            onClick={onClose}
            aria-label="Close"
            ref={closeButtonRef}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="ui-drawer__body">{children}</div>
        {footer && <div className="ui-drawer__footer">{footer}</div>}
      </div>
    </div>
  );
}
