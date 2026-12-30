# Project rules

Read spec.md, plan.md and tasks.md before any work. spec.md is the source of truth.

## Workflow
- Implement ONLY the task I name. Never start other tasks.
- Write the tests listed in "Done when". Run them and report the real results.
- If the spec is unclear or wrong, STOP and tell me. Do not guess and do not edit spec.md.
- Do not add features, dependencies or files outside the task's scope.

## Security and privacy
- Never send real WhatsApp messages. Only the mock provider exists in the MVP.
- Never log full phone numbers (mask them).
- All permission checks run on the server.
- No secrets in the repo. Use .env (git-ignored) and keep .env.example updated.

## Code
- TypeScript strict mode. Business rules live in src/domain, not in page components.
- Times are stored in UTC and displayed in the clinic time zone.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
