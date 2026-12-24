import { fireEvent, render, screen } from "@testing-library/react"
import { OrderEmptyState } from "@/components/order/OrderEmptyState"
import { MODES } from "@/types/order"

describe("eval C9 OrderEmptyState status region", () => {
    it("keeps the Clear filters button outside the status message", () => {
        const onClearFilters = jest.fn()
        render(<OrderEmptyState mode={MODES.STANDARD} onClearFilters={onClearFilters} />)

        const status = screen.getByRole("status")
        const button = screen.getByRole("button", { name: /clear filters/i })

        expect(status).toHaveTextContent("No orders found.")
        expect(status.contains(button)).toBe(false)
        fireEvent.click(button)
        expect(onClearFilters).toHaveBeenCalledTimes(1)
    })

    it("does not show Clear filters without an active filter", () => {
        render(<OrderEmptyState mode={MODES.STANDARD} />)
        expect(screen.queryByRole("button", { name: /clear filters/i })).toBeNull()
    })
})
