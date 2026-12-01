// Day-count rendering for service tiers (issue #88): singular "1 day",
// plural otherwise. Non-positive or malformed input falls back to the legacy
// "{value} days" shape instead of inventing data.
export function formatEstimatedDays(days) {
  const count = Number(days);
  if (!Number.isInteger(count) || count < 1) {
    return `${days} days`;
  }
  return `${count} ${count === 1 ? "day" : "days"}`;
}
