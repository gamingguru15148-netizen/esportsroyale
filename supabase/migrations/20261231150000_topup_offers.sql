-- Admin-managed top-up offers: a user can apply an offer to a top-up and gets bonus Royal Coins when it is approved.

CREATE TABLE IF NOT EXISTS public.topup_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topup_amount integer NOT NULL CHECK (topup_amount > 0),
  bonus_coins integer NOT NULL CHECK (bonus_coins > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.topup_offers TO anon, authenticated;
GRANT ALL ON public.topup_offers TO service_role;
ALTER TABLE public.topup_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view active top-up offers" ON public.topup_offers;
CREATE POLICY "Anyone can view active top-up offers"
  ON public.topup_offers FOR SELECT
  USING (active);

ALTER TABLE public.deposits
  ADD COLUMN IF NOT EXISTS topup_offer_id uuid REFERENCES public.topup_offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bonus_coins integer NOT NULL DEFAULT 0;

ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_bonus_coins_check;
ALTER TABLE public.deposits
  ADD CONSTRAINT deposits_bonus_coins_check CHECK (bonus_coins >= 0);

CREATE OR REPLACE FUNCTION public.review_deposit_atomic(
  _deposit_id uuid,
  _admin_id uuid,
  _approve boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d record;
  rate numeric;
  coins integer;
  bonus integer;
  referral text;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can review deposits.');
  END IF;

  SELECT * INTO d FROM public.deposits WHERE id = _deposit_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Deposit not found.'); END IF;
  IF d.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Already reviewed.');
  END IF;

  IF NOT _approve THEN
    UPDATE public.deposits
    SET status = 'rejected', reviewed_at = now()
    WHERE id = d.id;
    INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (_admin_id, 'deposit_rejected', 'deposit', d.id::text,
      jsonb_build_object('user_id', d.user_id, 'amount', d.amount));
    RETURN jsonb_build_object('ok', true);
  END IF;

  SELECT COALESCE(rupees_per_coin, 1) INTO rate FROM public.app_settings WHERE id = 1;
  IF rate IS NULL OR rate <= 0 THEN rate := 1; END IF;
  coins := GREATEST(FLOOR(d.amount / rate), 0)::int;
  bonus := GREATEST(COALESCE(d.bonus_coins, 0), 0);

  UPDATE public.deposits
  SET status = 'approved', reviewed_at = now()
  WHERE id = d.id;

  PERFORM public.add_coins(
    d.user_id,
    coins,
    'deposit',
    'Added money approved (' || coins || ' Royal Coins)'
  );
  IF bonus > 0 THEN
    PERFORM public.add_coins(
      d.user_id,
      bonus,
      'deposit_bonus',
      'Top-up offer bonus (+' || bonus || ' Royal Coins)'
    );
  END IF;
  UPDATE public.profiles SET has_deposited = true WHERE id = d.user_id;

  referral := public.process_referral_on_deposit(d.user_id, coins);

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (_admin_id, 'deposit_approved', 'deposit', d.id::text,
    jsonb_build_object('user_id', d.user_id, 'amount', d.amount, 'coins', coins + bonus, 'bonus_coins', bonus, 'referral', referral));

  RETURN jsonb_build_object('ok', true, 'coins', coins + bonus, 'bonus', bonus, 'referral', referral);
END; $$;

DROP FUNCTION IF EXISTS public.confirm_spacepay_deposit(uuid, text, integer);

CREATE FUNCTION public.confirm_spacepay_deposit(
  _deposit_id uuid,
  _payment_id text,
  _paid_paise integer DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d record;
  rate numeric;
  coins integer;
  bonus integer;
  referral text;
BEGIN
  IF _payment_id IS NULL OR length(trim(_payment_id)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Missing payment id.');
  END IF;

  SELECT * INTO d FROM public.deposits WHERE id = _deposit_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Deposit not found.');
  END IF;
  IF d.method <> 'spacepay' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not a SpacePay deposit.');
  END IF;
  IF d.spacepay_payment_id IS NOT NULL AND d.spacepay_payment_id <> _payment_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Payment does not match deposit.');
  END IF;
  IF d.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', true, 'already', true, 'status', d.status, 'coins', 0);
  END IF;
  IF _paid_paise IS NOT NULL AND _paid_paise < d.spacepay_amount_paise THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Paid amount is less than deposit amount.');
  END IF;

  SELECT COALESCE(rupees_per_coin, 1) INTO rate FROM public.app_settings WHERE id = 1;
  IF rate IS NULL OR rate <= 0 THEN rate := 1; END IF;
  coins := GREATEST(FLOOR(d.amount / rate), 0)::int;
  bonus := GREATEST(COALESCE(d.bonus_coins, 0), 0);

  UPDATE public.deposits
  SET status = 'approved', reviewed_at = now(),
      spacepay_payment_id = COALESCE(spacepay_payment_id, _payment_id)
  WHERE id = d.id;

  PERFORM public.add_coins(
    d.user_id,
    coins,
    'deposit',
    'Added money approved (' || coins || ' Royal Coins)'
  );
  IF bonus > 0 THEN
    PERFORM public.add_coins(
      d.user_id,
      bonus,
      'deposit_bonus',
      'Top-up offer bonus (+' || bonus || ' Royal Coins)'
    );
  END IF;
  UPDATE public.profiles SET has_deposited = true WHERE id = d.user_id;

  referral := public.process_referral_on_deposit(d.user_id, coins);

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (NULL, 'deposit_approved', 'deposit', d.id::text,
    jsonb_build_object(
      'user_id', d.user_id, 'amount', d.amount, 'coins', coins + bonus, 'bonus_coins', bonus, 'referral', referral,
      'gateway', 'spacepay', 'payment_id', _payment_id, 'paid_paise', _paid_paise
    ));

  RETURN jsonb_build_object('ok', true, 'coins', coins + bonus, 'bonus', bonus, 'referral', referral, 'status', 'approved');
END; $$;

REVOKE ALL ON FUNCTION public.review_deposit_atomic(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_spacepay_deposit(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_deposit_atomic(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.confirm_spacepay_deposit(uuid, text, integer) TO service_role;
