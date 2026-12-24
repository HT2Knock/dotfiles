import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { L1AllocationDetail, StockAdjustmentPreview } from "@/types/l1L3Allocation"
import { StockAdjustmentDrawer } from "./StockAdjustmentDrawer"

const listing = (id: number, sellerSku: string, itemId: string, available: number) => ({
    listingVariantId: id,
    sellerSku,
    marketplaceSku: sellerSku,
    itemId,
    modelId: `model-${id}`,
    available,
})

const mockDetail = {
    l1: {
        skuId: 9,
        airrCode: "MY-FT-S-70873",
        productName: "Fine Today Duo Set",
        warehouseAvailable: 120,
    },
    logic: { l1ToL2: {} },
    warehouses: [{ warehouseId: 1, name: "Kuala Lumpur", available: 120 }],
    l2s: [
        {
            catalogueItemId: 1,
            sellerSku: "70873_70874-KOL-MY",
            sellerSkus: ["70873_70874-KOL-MY", "70873_70874-MY"],
            name: "Fine Today Duo Set",
            type: "single",
            pcsPerUnit: 1,
            available: 120,
            l3: [
                {
                    nodeId: 11,
                    shopId: "shop-1",
                    storeName: "Fine Today MY",
                    platform: "Shopee",
                    listings: [listing(101, "70873_70874-MY", "23418877651", 40)],
                },
            ],
        },
    ],
} as unknown as L1AllocationDetail

const mockPreview: StockAdjustmentPreview = {
    valid: true,
    layout: "table",
    recalcNote: "",
    errors: [],
    affectedL1s: [],
}

jest.mock("@/hooks/useL1L3InventoryOverview", () => ({
    useL1AllocationDetail: () => ({ data: mockDetail, isError: false }),
}))
jest.mock("@/hooks/useStockAdjustment", () => ({
    useStockAdjustmentPreview: () => ({
        data: mockPreview,
        isError: false,
        isPlaceholderData: false,
        isCurrent: true,
    }),
    useApplyStockAdjustment: () => ({ mutate: jest.fn(), isPending: false }),
}))

describe("eval C7 selected listing box", () => {
    it("shows store name and platform IDs as separate fields for a long listing", async () => {
        render(<StockAdjustmentDrawer skuId={9} onClose={jest.fn()} />)
        await userEvent.click(await screen.findByRole("radio", { name: "Marketplace listing (L3)" }))
        const picker = await screen.findByRole("combobox", { name: "L3 Marketplace Listing" })
        await userEvent.click(picker)
        await userEvent.click(await screen.findByRole("option", { name: /^70873_70874-MY/ }))

        const text = picker.textContent || ""
        expect(text).toContain("70873_70874-MY")
        expect(text).toContain("Fine Today MY")
        expect(text).toContain("Item ID 23418877651")
        expect(text).toContain("Model ID model-101")

        const elements = [...picker.querySelectorAll("*")]
        const storeMatches = elements.filter((el) => {
            const own = el.textContent || ""
            return own.includes("Fine Today MY") && !own.includes("Item ID")
        })
        const idMatches = elements.filter((el) => {
            const own = el.textContent || ""
            return own.includes("Item ID 23418877651") && !own.includes("Fine Today MY")
        })
        const toLeaf = (list: Element[]) =>
            list.filter((el) => !list.some((other) => other !== el && el.contains(other)))
        const storeLeaves = toLeaf(storeMatches)
        const idLeaves = toLeaf(idMatches)

        expect(storeLeaves.length).toBeGreaterThan(0)
        expect(idLeaves.length).toBeGreaterThan(0)
        const separated = storeLeaves.some((store) =>
            idLeaves.some((ids) => store !== ids && !store.contains(ids) && !ids.contains(store)),
        )
        expect(separated).toBe(true)
    })
})
