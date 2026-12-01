const dialogs = new Map();
let currentMarker;
let currentIndex;
let popping = false;
// History entries outlive a page load, so prefix the counter with a per-load
// token to keep ids from colliding with markers left by an earlier load.
// A counter also avoids crypto.randomUUID, which is missing on insecure origins.
const loadToken = Date.now().toString(36);
let dialogCount = 0;

export function nextDialogId() {
  dialogCount += 1;
  return `${loadToken}-${dialogCount}`;
}

function readHistory(state = window.history.state) {
  currentMarker = state?.linkoDialog;
  currentIndex = state?.idx;
}

function pushDialog(dialog) {
  const state = window.history.state;
  const marker = { id: dialog.id, parent: state?.linkoDialog?.id, url: dialog.url };
  // BrowserRouter uses idx to calculate the delta of a POP navigation.
  window.history.pushState({ ...state, idx: (state?.idx ?? 0) + 1, linkoDialog: marker }, "");
  readHistory();
  dialog.pushed = true;
}

function syncHistory(skipClosedEntry = true) {
  if (popping) return;
  readHistory();
  const marker = window.history.state?.linkoDialog;
  if (skipClosedEntry && marker?.url === window.location.href && !dialogs.has(marker.id)) {
    popping = true;
    window.history.back();
    return;
  }

  for (const dialog of dialogs.values()) {
    if (!dialog.pushed && dialog.url === window.location.href) pushDialog(dialog);
  }
}

function handlePopState(event) {
  const previous = currentMarker;
  const previousIndex = currentIndex;
  readHistory(event.state);
  popping = false;
  const wentBack = currentIndex < previousIndex;

  if (wentBack && previous?.url === window.location.href && previous.parent === currentMarker?.id) {
    const dialog = dialogs.get(previous.id);
    // A guarded close can keep the form open and show another dialog.
    if (dialog?.close() === false) pushDialog(dialog);
  }
  // Back can encounter an abandoned dialog after a link pushes a new route.
  // Forward must be free to traverse that entry without snapping back.
  syncHistory(wentBack);
}

export function registerDialogHistory(close) {
  window.addEventListener("popstate", handlePopState);
  const id = nextDialogId();
  dialogs.set(id, { id, close, url: window.location.href, pushed: false });
  // Coalesce Strict Mode effect replay and multiple dialogs closing together.
  queueMicrotask(syncHistory);
  return () => {
    dialogs.delete(id);
    queueMicrotask(syncHistory);
  };
}
