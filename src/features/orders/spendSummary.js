// Pure display helpers for the buyer spending summary strip (issue #92).
// Kept free of React and API imports so they stay trivially unit-testable.

export const SPEND_PERIOD_OPTIONS = [
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

export function spendPeriodLabel(period) {
  return (
    SPEND_PERIOD_OPTIONS.find((option) => option.value === period)?.label
    ?? SPEND_PERIOD_OPTIONS[0].label
  );
}

export function spendSummaryNote(period) {
  return `${spendPeriodLabel(period)} · excludes Cancelled and Returned`;
}

export function spendTopWholesaler(summary) {
  return summary?.top_wholesaler?.business_name ?? "No eligible orders";
}
