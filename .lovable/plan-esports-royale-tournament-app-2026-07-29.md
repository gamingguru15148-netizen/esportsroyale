# Esports Royale — Tournament App

A mobile-first tournament platform with a user app and a separate admin panel, backed by Lovable Cloud (database, auth, file storage).

## Look and feel

- Navy blue background, electric cyan primary, icy blue accents, glowing card edges and neon-ish buttons.
- Custom coin icon: an "R" monogram wearing a crown, used everywhere a coin balance appears.
- Bottom tab bar for the six user sections; dark, dense, game-console feel.

## Accounts and login

- Sign up with username, email, password. Login uses username + password + a math captcha (e.g. "4 + 7 = ?"), refreshed on each failed attempt.
- Admin panel has its own login page at `/admin/login` and its own dashboard at `/admin`. Only accounts holding the admin role can get in; everyone else is bounced.

## User sections

**Play** — List of tournaments published by admin (title, game, entry fee in coins, prize pool, slots, start time). Join deducts the entry fee. Below, match history with exact dates/times, result and coins won.

**Leaderboard** — Two ranked lists built from real data: Top Players (by wins/coins earned from matches) and Top Referrers (by successful referrals). Admin sets the reward amounts per rank position, shown next to each rank.

**Refer** — Each user gets a unique referral code and a shareable link with copy/share buttons. When a referred user completes their *first approved deposit*, both users get 5 coins automatically. Screen shows referral list and status (pending / rewarded).

**Tasks** — Admin-created tasks (title, description, reward coins, optional link). User marks a task complete and submits proof; admin approves, coins credited. Completed tasks are shown separately.

**Wallet** — Balance card with the coin logo, plus Add and Withdraw.
- Add: shows the admin's UPI QR image with a live 5-minute countdown, then the user submits the UTR number. Deposit sits as pending until an admin approves.
- Withdraw: user enters amount (minimum 30) and UPI ID; balance is held and the request goes to admin for approval.
- History tab lists all deposits, withdrawals, entry fees, winnings, task and referral rewards with precise dates/times and status.

**Profile** — Avatar (uploadable, stored in Cloud storage), username, change password, customer support (contact details set by admin), terms & conditions page, logout.

## Admin panel

Dashboard with counts and pending queues, plus management for:
- Tournaments: create/edit/delete, set results and credit winners.
- Tasks: create/edit/delete, approve or reject submissions.
- Deposits: view UTR + amount, approve (credits coins, triggers referral bonus if it's the user's first) or reject.
- Withdrawals: approve (deducts) or reject (refunds).
- Users: search, view balance, adjust coins, ban.
- Settings: UPI QR image upload, UPI ID, support contact, terms text, leaderboard reward table.

## Technical notes

- Data model: `profiles`, `user_roles` (separate table, `has_role` security-definer function — never a role column on profiles), `tournaments`, `tournament_entries`, `match_history`, `tasks`, `task_submissions`, `referrals`, `wallet_transactions`, `deposits`, `withdrawals`, `app_settings`, `leaderboard_rewards`.
- Username login is resolved to the account email server-side, then authenticated; RLS on every table scoped to `auth.uid()`, with admin policies via `has_role`.
- All balance changes go through server functions inside database transactions/functions so coins can't be manipulated from the client. Minimum withdraw (30) and referral bonus (5 + 5) enforced server-side as well as in the UI.
- Captcha is generated and verified client-side only as a bot speed bump, matching the "simple maths" requirement.
- Storage buckets: `avatars` (public) and `payment-qr` (public, admin-writable only).
- Routes: user app under an authenticated layout, admin under an admin-gated layout; each page gets its own SEO metadata.

## Notes

- Real money movement is manual: the app records deposits/withdrawals and admin settles them via UPI outside the app. No payment gateway is integrated.
- Coins are an in-app currency; conversion rate to rupees is whatever the admin sets in settings.
