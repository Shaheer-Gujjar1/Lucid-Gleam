
# Project Rules

1. **Roman Urdu for Chat, English-Only for Files:** Always reply to the user in Roman Urdu in chat, while all files (including `rules.md`, `memories.md`, `DESIGN.md`, `CHANGELOG.md`, code, comments, and docs) must be written in English only.
2. **Concise & Clear Chat Output:** Keep text chat responses concise and easy to understand, while making sure any confusion is clearly resolved.
3. **Check Rules on Every Prompt:** Check and follow this `rules.md` file on every prompt.
4. **Mandatory Ponytail Skill (Code & Replies):** Using the `ponytail` skill (`~/.gemini/antigravity-ide/skills/ponytail/SKILL.md`) is mandatory on every prompt for both code writing and replies:
   - **Minimal Diff:** Make the smallest complete change that solves the task; skip unrequested features, abstractions, wrappers, or boilerplate, and prefer deletion over addition.
   - **Reuse First:** Reuse existing codebase helpers, components, and patterns before adding anything new.
   - **Checks & Shortcuts:** Leave/run a small test or assert-based check for new non-trivial logic (never cut validation, security, or data-loss error handling), and mark known-limit shortcuts with `shortcut: <limit>, <when to upgrade>`.
   - **End-of-Reply Note:** End every reply with 1–2 lines stating what was skipped or not checked and any risk.
5. **End-of-Prompt Memory & Changelog Check:** At the end of every prompt's execution, update `CHANGELOG.md` if any code, UI, or feature changed; only update `MEMORIES.md` when project architecture, conventions, design system, or pending-issue status changes meaningfully.
6. **No Automatic Commits:** Never make any git commits automatically; committing is strictly reserved for the user only.
7. **Phased Work Requires Explicit Approval:** Whenever a task is broken into phases or batches, never start the next phase/batch without the user's explicit permission.
