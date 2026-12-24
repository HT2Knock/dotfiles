import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
    ManualOrderSkuPicker,
    type ManualOrderSku,
} from "@/components/oms-order-fulfillment/ManualOrderSkuPicker"
import { SkuSearchPicker } from "@/components/oms-order-fulfillment/SkuSearchPicker"
import { buildManualOrderTemplate } from "@/components/oms-order-fulfillment/manualOrderTemplate"
import type { SkuSearchResult } from "@/types/omsOrderFulfillment"

const mockUseManualOrderSkus = jest.fn()
jest.mock("@/hooks/useOmsOrderFulfillment", () => ({
    ...jest.requireActual("@/hooks/useOmsOrderFulfillment"),
    useOmsManualOrderSkus: (shopId: string | null, query: string, enabled: boolean) =>
        mockUseManualOrderSkus(shopId, query, enabled),
}))

const mockSearchSku = jest.fn()
jest.mock("@/services/omsOrderFulfillmentService", () => ({
    omsOrderFulfillmentService: {
        searchSku: (orderIds: number[], q: string) => mockSearchSku(orderIds, q),
        searchManualOrderSkus: jest.fn(),
    },
}))

const sku = (overrides: Partial<ManualOrderSku> = {}): ManualOrderSku => ({
    name: "Water Bank Cream",
    marketplaceSkuCode: "VN-SKU-1",
    hasListing: true,
    skuCode: "SKU-1",
    barcode: "880",
    isBundle: false,
    allocatedQty: 10,
    occupiedQty: 4,
    availableQty: 6,
    ...overrides,
})

const noListing = sku({
    name: "L1 Only Serum",
    marketplaceSkuCode: "70840-MY",
    hasListing: false,
    skuCode: "SKU-70840",
    barcode: "",
    allocatedQty: 0,
    occupiedQty: 0,
    availableQty: 0,
})

const CNP: SkuSearchResult = {
    name: "L1 only product",
    marketplaceSkuCode: "VN-L1-1",
    skuCode: "CNP-001",
    barcode: "8809571000018",
    isBundle: false,
    level: "sku",
}

beforeEach(() => {
    jest.clearAllMocks()
})

describe("eval C12 manual order UI", () => {
    it("does not show a No listing badge on manual-only products in the manual order picker", async () => {
        mockUseManualOrderSkus.mockReturnValue({ data: [noListing], isFetching: false })
        render(<ManualOrderSkuPicker shopId="101" value={null} onChange={jest.fn()} />)
        await userEvent.click(screen.getByRole("button", { name: /Select SKU/ }))

        expect(await screen.findByText("L1 Only Serum")).toBeInTheDocument()
        expect(screen.queryByText("No listing")).toBeNull()
        expect(screen.queryByText("0 available")).toBeNull()
    })

    it("keeps the No listing badge in the shared SKU search picker", async () => {
        mockSearchSku.mockResolvedValue([CNP])
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        render(
            <QueryClientProvider client={queryClient}>
                <SkuSearchPicker
                    label="Replacement SKU"
                    source={{ type: "remote", orderIds: [42] }}
                    value={null}
                    onChange={jest.fn()}
                />
            </QueryClientProvider>,
        )
        fireEvent.change(screen.getByPlaceholderText(/search by product name/i), {
            target: { value: "l1" },
        })
        expect(await screen.findByText("L1 only product")).toBeInTheDocument()
        expect(screen.getByText("No listing")).toBeInTheDocument()
    })

    it("keeps the template Guide concise and still lists the accepted codes", async () => {
        const XLSX = await import("xlsx")
        const book = XLSX.read(await buildManualOrderTemplate(), { type: "array" })
        expect(book.Sheets["Guide"]).toBeTruthy()
        const guide = XLSX.utils.sheet_to_csv(book.Sheets["Guide"])

        expect(guide).toMatch(/Marketplace SKU/i)
        expect(guide).toMatch(/Seller SKU/i)
        expect(guide).toMatch(/Warehouse SKU Code/i)
        expect(guide).toMatch(/Barcode EAN/i)
        expect(guide).not.toMatch(/manual-only store with no listings/i)
        expect(guide).not.toMatch(/sellable L1 Assortment code/i)
        expect(guide).not.toMatch(/Required for replacement orders/i)
        expect(guide).not.toMatch(/One row per product/i)
        expect(guide).not.toMatch(/Repeat the order columns/i)
    })
})
