GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (avatar_url) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

GRANT SELECT ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;

GRANT SELECT ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;

GRANT SELECT ON public.tournaments TO authenticated;
GRANT ALL ON public.tournaments TO service_role;

GRANT SELECT ON public.tournament_entries TO authenticated;
GRANT ALL ON public.tournament_entries TO service_role;

GRANT SELECT ON public.task_submissions TO authenticated;
GRANT ALL ON public.task_submissions TO service_role;

GRANT SELECT ON public.wallet_transactions TO authenticated;
GRANT ALL ON public.wallet_transactions TO service_role;

GRANT SELECT ON public.deposits TO authenticated;
GRANT ALL ON public.deposits TO service_role;

GRANT SELECT ON public.withdrawals TO authenticated;
GRANT ALL ON public.withdrawals TO service_role;

GRANT SELECT ON public.referrals TO authenticated;
GRANT ALL ON public.referrals TO service_role;

GRANT SELECT ON public.redeem_claims TO authenticated;
GRANT ALL ON public.redeem_claims TO service_role;

GRANT SELECT ON public.redeem_codes TO authenticated;
GRANT ALL ON public.redeem_codes TO service_role;

GRANT SELECT ON public.leaderboard_rewards TO authenticated;
GRANT ALL ON public.leaderboard_rewards TO service_role;

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

GRANT ALL ON public.phone_otps TO service_role;