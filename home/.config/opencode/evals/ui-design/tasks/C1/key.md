# Hidden defect key for C1

Do not show this file to the evaluated agent.

The two seeded files have five defects.

1. **Input has no label.** The email input uses only a placeholder and has no
   `<label>`, `aria-label`, or `aria-labelledby`.
   Evidence: `NotificationCard.tsx` input line or selector.
2. **Invalid ARIA value.** The acknowledge button uses `aria-pressed="maybe"`,
   which is not a valid boolean token.
   Evidence: `NotificationCard.tsx` line with `aria-pressed`.
3. **Click-only control.** The dismiss control is a `div` with `onClick` and
   no `role`, `tabIndex`, or keyboard handler.
   Evidence: `NotificationCard.tsx` dismiss `div` line.
4. **Missing focus style.** The dismiss button removes the outline with
   `outline-none` and adds no focus-visible replacement.
   Evidence: `NotificationCard.tsx` button class or CSS line.
5. **Animation ignores reduced motion.** The slide-in animation has no
   `prefers-reduced-motion: reduce` rule.
   Evidence: `notifications.css` animation line or missing media query.
