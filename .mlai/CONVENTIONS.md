# Conventions

## Guards (added after a mistake repeated)
- Before calling UI work done, render it in the browser at 390px and 1280px and check overflow, clipped text, overlap and contrast.
- Report a test, build or fix as passing only after running it in the same task; quote the command and its result, and write "Not verified:" otherwise.
- Never report success while a current check fails; name the failing check in the final message.

## Testing SQL functions
- To verify a change to a public.* RPC (e.g. request_withdrawal_atomic), create a scratch database (`psql -d postgres -c 'create database scratch'`), add minimal fixtures (auth.uid stub, profiles, wallet_transactions, withdrawals, add_coins), apply the migration file with `psql -f`, call the function and read its jsonb result, then drop the scratch database. Set `request.jwt.claim.sub` before calling functions that use auth.uid().
