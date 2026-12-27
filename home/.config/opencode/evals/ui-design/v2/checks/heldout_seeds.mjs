const DAY = "2026-12-15";

async function post(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url} failed: ${response.status}`);
}

function returnRow(suffix, overrides = {}) {
  return {
    return_id: `RET-${suffix}`,
    order_id: `ORD-${suffix}`,
    platform: "SHOPEE",
    client_account_code: "BR1",
    return_status: "in_transit",
    platform_status: "BUYER_SHIPPED_ITEM",
    tracking_numbers: [`AWB-${suffix}`],
    return_waybill: `RETURN-WAYBILL-${suffix}`,
    updated_at: `${DAY}T08:00:00Z`,
    ...overrides,
  };
}

function awaitingRows(prefix, count) {
  return Array.from({ length: count }, (_, index) => {
    const suffix = `${prefix}-${index + 1}`;
    return returnRow(suffix, {
      updated_at: `${DAY}T${String(8 + index).padStart(2, "0")}:00:00Z`,
    });
  });
}

async function seedReturns(stubBase, rows) {
  await post(`${stubBase}/__control/returns/reset`, {});
  await post(`${stubBase}/__control/returns`, { rows });
}

export const SEEDS = {
  HA: async (stubBase) => {
    await seedReturns(stubBase, awaitingRows("SCROLL", 15));
  },
  HB: async (stubBase) => {
    for (let index = 1; index <= 4; index += 1) {
      await post(`${stubBase}/__control/parcels`, {
        awb: `PREVIEW-HB-${index}`,
        warehouse_order_number: `ORD-PREVIEW-HB-${index}`,
      });
    }
  },
  HC: async (stubBase) => {
    await seedReturns(stubBase, awaitingRows("FAIL", 7));
  },
};
