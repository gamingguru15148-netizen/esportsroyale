-- Withdrawals may only use winnings (prizes), never deposited coins.

CREATE OR REPLACE FUNCTION public.request_withdrawal_atomic(_user_id uuid, _amount integer, _upi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; m integer; w integer;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND OR p.banned THEN RETURN jsonb_build_object('ok', false, 'error', 'Account unavailable.'); END IF;
  SELECT COALESCE(min_withdraw, 30) INTO m FROM public.app_settings WHERE id = 1;
  m := COALESCE(m, 30);
  IF _amount < m THEN RETURN jsonb_build_object('ok', false, 'error', 'Minimum withdrawal is ' || m || ' Royal Coins.'); END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawals WHERE user_id = _user_id AND status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You already have a withdrawal waiting for review.');
  END IF;
  -- Winnings available = prize credits + rejected-withdrawal refunds − withdrawal holds.
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO w FROM public.wallet_transactions
    WHERE user_id = _user_id
      AND type IN ('prize', 'challenge_prize', 'withdraw_hold', 'withdraw_refund');
  IF _amount > w THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You can only withdraw your winnings — ' || w || ' Royal Coins available.');
  END IF;
  IF p.coins < _amount THEN RETURN jsonb_build_object('ok', false, 'error', 'Not enough Royal Coins in your wallet.'); END IF;
  INSERT INTO public.withdrawals (user_id, amount, upi_id) VALUES (_user_id, _amount, _upi);
  PERFORM public.add_coins(_user_id, -_amount, 'withdraw_hold', 'Withdrawal requested to ' || _upi);
  RETURN jsonb_build_object('ok', true);
END; $$;

CREATE OR REPLACE FUNCTION public.my_winnings_balance()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0)::integer
  FROM public.wallet_transactions
  WHERE user_id = auth.uid()
    AND type IN ('prize', 'challenge_prize', 'withdraw_hold', 'withdraw_refund');
$$;

REVOKE EXECUTE ON FUNCTION public.my_winnings_balance() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_winnings_balance() TO authenticated;
