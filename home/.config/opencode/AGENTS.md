# Working rules

- Write all English in Simplified Technical English (STE), in responses and
  code.
- Do not use metaphors, idioms, or dramatic words such as "blast radius" or
  "foot gun".
- Write self-explanatory code. Put a non-obvious reason in an ADR, not a
  comment. The `no-comments` skill removes comment slop.
- Write a script for long research or analysis instead of many one-off commands.
- Treat questions about the codebase as read-only unless the user asks for
  changes.
- State assumptions and trade-offs. Ask when the answer changes the work.
- Auto-compaction is off. Write a handoff note at each task milestone and
  before the context limit, then start a fresh session from the note. Do not
  continue a session after the model rejects its context as too long.
- Prove work on the real artifact: run the feature, read the value, inspect the
  diff. A passing compile is not proof.
- Do reversible work without waiting for the human. Ask before an irreversible
  action.
- When the user corrects the same mistake twice, fix the cause at the highest
  level: architecture, types, a check whose error names the fix, then a test.
  Write the rule down last. Prove the check fails on the old mistake.
- Keep this file small. Put app rules in the app's `AGENTS.md`; move a large
  rule set into a skill.
