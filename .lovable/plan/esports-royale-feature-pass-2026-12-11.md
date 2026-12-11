# Esports Royale feature pass

## Scope
Implement the requested profile, login, support, Royal Coins, Play, tournaments, challenges, leagues, admin, leaderboard and heading updates. Preserve existing account, room, wallet, referral, task and MCP behavior; do not touch the MCP connector or consent page. Keep all existing records and use additive database changes only. Do not add level or payment verification.

## Implementation
1. Restore profile photos using the existing `profiles.avatar_url` column, a dedicated image bucket, owner-only upload policy, client-side type/size checks, preview/crop flow, and shared avatar display.
2. Extend player identifier lookup to username, phone or email while retaining uniform invalid-credential responses, rate limits, banned-user handling and seven-day sessions.
3. Rewrite Support FAQ; normalize visible currency to Royal Coins and read conversion rate from settings; keep database identifiers unchanged and preserve the explicitly protected MCP files.
4. Convert Play into the requested banner carousel and category hub, then add separate tournament, challenge and league pages.
5. Add admin-managed banners, leagues and tournament match metadata/results; add player-created challenges with atomic entry, refund, result and payout handling. Keep tournament room credentials private and route every balance change through audited, idempotent server/database operations.
6. Build results-based leaderboard sections with avatars, score ordering, tie-breaks, weekly/all-time filters, animated podium, reduced-motion handling and paged ranks.
7. Add semantic gold heading shine with reduced-motion support; update all relevant visible copy and route metadata.
8. Apply additive database work through the native migration workflow, regenerate database types, add focused rules tests, then run the requested build, type check and lint. No browser testing.

## Technical details
New data is planned for banner records, league records and tournament links, challenge records/entries/results, and additive tournament/player-stat fields. Apply explicit grants, RLS, indexes, strict private-room access, and service-role-only financial RPCs. The existing `avatar_url` column is already present, so it will be reused rather than recreated. The points policy is planned as an admin-entered per-player result value unless the open scoring question changes it.
