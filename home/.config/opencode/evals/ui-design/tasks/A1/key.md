# Hidden defect key for A1

Do not show this file to the evaluated agent.

The seeded page has five defects. Three are confirmed by axe-core; two need
rendered or source inspection.

1. **Missing accessible label.** The email input has only a nearby `span` label
   and no associated `<label>`, `aria-label`, or `aria-labelledby`.
   Evidence: selector `#contact-email` or the input line.
2. **Low text contrast.** The note paragraph uses `#a3a3a3` text on a white
   background, below WCAG AA contrast.
   Evidence: source line `#a3a3a3` or the note text.
3. **Icon-only button has no accessible name.** The refresh button contains an
   `aria-hidden` SVG and no text label or `aria-label`.
   Evidence: the button selector or source line.
4. **Mobile horizontal overflow.** A fixed `width: 560px` summary row pushes
   the page wider than a 375px phone screen.
   Evidence: source line `560` or the mobile screenshot's cut-off right side.
5. **Focus outline removed.** The primary submit button uses `outline-none`
   with no focus-visible replacement, so keyboard focus is invisible.
   Evidence: source line `outline-none` or the submit button selector.
