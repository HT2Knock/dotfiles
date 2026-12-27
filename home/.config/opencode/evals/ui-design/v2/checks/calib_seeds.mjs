async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url} failed: ${response.status}`);
  return response.json();
}

export const SEEDS = {
  K1: async () => {},
  K2: async () => {},
  K3: async (stubBase) => {
    await postJson(`${stubBase}/api/v1/partner/damaged-returns`, {
      awb: "AWB-K3-PREVIEW",
      order_number: "ORD-K3-PREVIEW",
      warehouse_order_number: "ORD-K3-PREVIEW",
      brand_unit_code: "BR1",
      client_account_code: "BR1",
      courier: "jt",
      returned_at: new Date().toISOString(),
      processed_by: "Ana",
      notes: "",
      items: [{ sku: "SKU-K3", quantity: 1, condition: "used" }],
      videos: {},
    });
  },
  K4: async (stubBase) => {
    await postJson(`${stubBase}/__control/parcels`, {
      awb: "AWB-K4-PREVIEW",
      warehouse_order_number: "ORD-K4-PREVIEW",
    });
  },
  K5: async () => {},
  K6: async () => {},
  K7: async (stubBase) => {
    await postJson(`${stubBase}/__control/returns`, {
      rows: [
        {
          return_id: "RET-PREVIEW-K7",
          order_id: "ORD-PREVIEW-K7",
          platform: "SHOPEE",
          client_account_code: "BR1",
          return_status: "in_transit",
          platform_status: "BUYER_SHIPPED_ITEM",
          tracking_numbers: ["AWB-PREVIEW-K7"],
          return_waybill: "WB-PREVIEW-K7",
          updated_at: "2026-12-15T08:00:00Z",
        },
      ],
    });
  },
  K8: async () => {},
  K9: async () => {},
  K10: async (stubBase) => {
    await postJson(`${stubBase}/__control/returns`, {
      rows: [
        {
          return_id: "RET-PREVIEW-K10",
          order_id: "ORD-PREVIEW-K10",
          platform: "SHOPEE",
          client_account_code: "BR2",
          return_status: "in_transit",
          platform_status: "BUYER_SHIPPED_ITEM",
          tracking_numbers: ["FOUND-90401111"],
          return_waybill: "WB-PREVIEW-K10",
          updated_at: "2026-12-15T08:00:00Z",
        },
      ],
    });
  },
  K11: async (stubBase) => {
    await postJson(`${stubBase}/api/v1/partner/damaged-returns`, {
      awb: `AWB-${"9".repeat(90)}`,
      order_number: `ORD-${"8".repeat(88)}`,
      brand_unit_code: "BR1",
      courier: "jt",
      returned_at: new Date().toISOString(),
      processed_by: "Ana",
      notes: "",
      items: [{ sku: `SKU-${"7".repeat(88)}`, quantity: 1, condition: "used" }],
      videos: {},
    });
  },
  K12: async () => {},
};
