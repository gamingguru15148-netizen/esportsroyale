REVOKE EXECUTE ON FUNCTION public.add_coins(uuid, integer, text, text) FROM authenticated, anon, public;
GRANT EXECUTE ON FUNCTION public.add_coins(uuid, integer, text, text) TO service_role;