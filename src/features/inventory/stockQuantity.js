export const MAX_STOCK_QUANTITY = 2_147_483_647;
export const STOCK_QUANTITY_ERROR = "Enter a whole number from 0 to 2,147,483,647.";

export function parseStockQuantity(value) {
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  const quantity = Number(text);
  return quantity <= MAX_STOCK_QUANTITY ? quantity : null;
}
