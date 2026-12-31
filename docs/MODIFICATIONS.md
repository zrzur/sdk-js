# Modifications

This file records the changes Zrzur made to the upstream software. Upstream: stoatchat/javascript-client-sdk at
`5e88ed6e195b4f4eee16afa8475f84ff1d3902b5` (2026-10-06). Latest summary: 2026-11-07.

Size of the change against that commit, before publication cleaning: 193 files changed, 86375 insertions(+), 9414 deletions(-).

- Package renamed `@zrzur/sdk`; the import alias `stoat.js` stays for protocol compatibility.
- New: bot toolkit (`src/bot/`), generated API layer against the Zrzur API, unified entry points.
- New (2.2.0): a complete bot client in `src/bot/` (structures, caches, events, REST and Routes, builders, bit fields).
- 2026-12-11: server stickers: a `solid/stickers` module, sticker events, `Message.sticker` and the Manage Stickers permission.
- 2026-12-11: invites to play and Ask to Join: `Message.gameInvite`, the `gameJoinEvent` client event and the game-invite routes.
- 2026-12-11: gift links (P7-14): gift routes and types, and the `GiftCodeUsed` error.
- 2026-12-18: live progress bar in embeds (proposal 0050): the `EmbedProgress` type, the `Progress` helper and `EmbedBuilder.progress()`.
- 2026-12-25: `activities/embedded`, an adapter with the names of Discord's Embedded App SDK, written for Zrzur without its code (proposal 0067).
- 2026-12-24: activities of bots (proposal 0067): the `activities` entry point, launch tokens, session events and `launchActivity()`.
- 2026-12-25: activities: `serveActivity()`, `joinRoom()`, the test room and the starter `create-zrzur-activity`.

Git history was not carried over; this repository starts with a single initial commit.
