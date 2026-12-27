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
};
