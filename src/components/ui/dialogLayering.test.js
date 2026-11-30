import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const settingsCss = readFileSync(new URL("../../assets/css/settings.css", import.meta.url), "utf8");
const indexCss = readFileSync(new URL("../../assets/css/index.css", import.meta.url), "utf8");
const toastCss = readFileSync(new URL("./Toast.css", import.meta.url), "utf8");
const modalCss = readFileSync(new URL("./Modal.css", import.meta.url), "utf8");
const supportCss = readFileSync(new URL("./SupportModal.css", import.meta.url), "utf8");

test("confirmation dialogs sit above modals and below notifications", () => {
  assert.match(indexCss, /--z-modal:\s*2000;/);
  assert.match(indexCss, /--z-confirm:\s*2600;/);
  assert.match(indexCss, /--z-toast:\s*3000;/);
  assert.match(modalCss, /\.ui-modal-backdrop\s*\{[^}]*z-index:\s*var\(--z-modal\)/s);
  assert.match(settingsCss, /\.confirm-dialog-backdrop\s*\{[^}]*z-index:\s*var\(--z-confirm\)/s);
  assert.match(supportCss, /\.support-modal-backdrop\s*\{[^}]*z-index:\s*var\(--z-confirm\)/s);
  assert.match(toastCss, /\.toast-region\s*\{[^}]*z-index:\s*var\(--z-toast\)/s);
});
