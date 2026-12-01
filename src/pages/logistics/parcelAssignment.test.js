import assert from "node:assert/strict";
import test from "node:test";

import {
  courierSelection,
  dispatchCourierError,
  dispatchCourierRequired,
} from "./parcelAssignment.js";

test("only the dispatch legs require a coordinator-selected courier", () => {
  assert.equal(dispatchCourierRequired("Out for Delivery"), true);
  assert.equal(dispatchCourierRequired("Out for Return"), true);
  for (const status of [
    "Order Created",
    "Picked Up",
    "Arrived at Branch",
    "Departed Branch",
    "Delivery Failed",
    "Delivered",
    "Returned",
    "Cancelled",
    "",
    undefined,
  ]) {
    assert.equal(dispatchCourierRequired(status), false, status);
  }
});

test("courierSelection keeps the current assignment and never invents one", () => {
  assert.equal(courierSelection({ latest_courier_id: 7 }), "7");
  // Unassigned parcels stay blank - "No courier" - even when the API
  // suggests a least-loaded courier for the branch pool.
  assert.equal(
    courierSelection({ latest_courier_id: null, suggested_courier_id: 5 }),
    "",
  );
  assert.equal(courierSelection({}), "");
  assert.equal(courierSelection(null), "");
});

test("suggested_courier_id is advisory and never auto-selected", () => {
  const suggestedOnly = { latest_courier_id: null, suggested_courier_id: 42 };
  assert.equal(courierSelection(suggestedOnly), "");
  // An explicit current assignment always wins over a suggestion.
  assert.equal(
    courierSelection({ latest_courier_id: 9, suggested_courier_id: 42 }),
    "9",
  );
});

test("dispatchCourierError blocks blank picks on dispatch legs only", () => {
  assert.equal(
    dispatchCourierError("Out for Delivery", ""),
    "Select a courier before saving Out for Delivery.",
  );
  assert.equal(
    dispatchCourierError("Out for Return", ""),
    "Select a courier before saving Out for Return.",
  );
  // Whitespace-only picks count as blank.
  assert.equal(
    dispatchCourierError("Out for Delivery", "   "),
    "Select a courier before saving Out for Delivery.",
  );
  assert.equal(dispatchCourierError("Out for Delivery", "5"), null);
  // Non-dispatch statuses may still save an explicit unassignment.
  assert.equal(dispatchCourierError("Arrived at Branch", ""), null);
  assert.equal(dispatchCourierError(undefined, ""), null);
});
