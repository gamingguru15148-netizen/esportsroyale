-- SpacePay UPI (spacepay.in): deposits are paid in INR and tracked in paise.

ALTER TABLE public.deposits ADD COLUMN IF NOT EXISTS spacepay_amount_paise integer;

UPDATE public.deposits
SET spacepay_amount_paise = GREATEST(
  100,
  ROUND(
    spacepay_amount_cents *
    COALESCE((SELECT inr_per_usd FROM public.app_settings WHERE id = 1), 85)
  )::integer
)
WHERE method = 'spacepay' AND spacepay_amount_paise IS NULL AND spacepay_amount_cents IS NOT NULL;

-- Pending rows created for the previous USD checkout cannot be paid on spacepay.in.
UPDATE public.deposits
SET status = 'rejected', reviewed_at = now()
WHERE method = 'spacepay' AND status = 'pending';

ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_spacepay_fields_check;
ALTER TABLE public.deposits
  ADD CONSTRAINT deposits_spacepay_fields_check CHECK (
    (method = 'upi' AND utr IS NOT NULL)
    OR (method = 'spacepay' AND spacepay_amount_paise IS NOT NULL AND spacepay_amount_paise >= 100)
  );

ALTER TABLE public.deposits DROP COLUMN IF EXISTS spacepay_amount_cents;
ALTER TABLE public.app_settings DROP COLUMN IF EXISTS inr_per_usd;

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
  UPDATE public.profiles SET has_deposited = true WHERE id = d.user_id;

  referral := public.process_referral_on_deposit(d.user_id, coins);

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (NULL, 'deposit_approved', 'deposit', d.id::text,
    jsonb_build_object(
      'user_id', d.user_id, 'amount', d.amount, 'coins', coins, 'referral', referral,
      'gateway', 'spacepay', 'payment_id', _payment_id, 'paid_paise', _paid_paise
    ));

  RETURN jsonb_build_object('ok', true, 'coins', coins, 'referral', referral, 'status', 'approved');
END; $$;

CREATE OR REPLACE FUNCTION public.fail_spacepay_deposit(
  _deposit_id uuid,
  _payment_id text,
  _status text DEFAULT 'failed'
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d record;
  normalized_status text;
BEGIN
  normalized_status := lower(trim(COALESCE(_status, '')));
  IF normalized_status NOT IN (
    'failed', 'failure', 'txn_failure', 'expired', 'cancelled', 'canceled', 'rejected'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid payment status.');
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
    RETURN jsonb_build_object('ok', true, 'already', true, 'status', d.status);
  END IF;

  UPDATE public.deposits
  SET status = 'rejected', reviewed_at = now(),
      spacepay_payment_id = COALESCE(spacepay_payment_id, _payment_id)
  WHERE id = d.id;

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (NULL, 'deposit_rejected', 'deposit', d.id::text,
    jsonb_build_object(
      'user_id', d.user_id, 'amount', d.amount, 'gateway', 'spacepay',
      'payment_id', _payment_id, 'payment_status', normalized_status
    ));

  RETURN jsonb_build_object('ok', true, 'status', 'rejected');
END; $$;

REVOKE ALL ON FUNCTION public.confirm_spacepay_deposit(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_spacepay_deposit(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_spacepay_deposit(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_spacepay_deposit(uuid, text, text) TO service_role;
