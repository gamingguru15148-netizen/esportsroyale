-- Self-hosted FamPay (FamGate-compatible) coin-pack payments.
-- Orders are created server-side from fixed COIN_PACKS; coins are credited only by
-- complete_payment_order(), which is idempotent, locks the order row and enforces a
-- unique UTR/reference across all orders.

CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pack_id text NOT NULL,
  coins integer NOT NULL CHECK (coins > 0),
  amount_inr numeric(12,2) NOT NULL CHECK (amount_inr > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','FAILED','EXPIRED')),
  idempotency_key text,
  provider text NOT NULL DEFAULT 'fampay',
  provider_order_id text,
  payment_url text,
  upi_link text,
  qr_base64 text,
  exact_amount_inr numeric(12,2),
  utr text,
  paid_amount_inr numeric(12,2),
  paid_at timestamptz,
  credited_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_orders_provider_order_id_key
  ON public.payment_orders (provider_order_id)
  WHERE provider_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_orders_utr_key
  ON public.payment_orders (utr)
  WHERE utr IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_orders_user_idempotency_key
  ON public.payment_orders (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS payment_orders_user_created_idx
  ON public.payment_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS payment_orders_pending_idx
  ON public.payment_orders (created_at)
  WHERE status = 'PENDING';

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.payment_orders TO service_role;

CREATE OR REPLACE FUNCTION public.payment_order_json(o public.payment_orders)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'orderId', o.order_id,
    'userId', o.user_id,
    'packId', o.pack_id,
    'coins', o.coins,
    'amountInr', o.amount_inr,
    'status', o.status,
    'provider', o.provider,
    'providerOrderId', o.provider_order_id,
    'paymentUrl', o.payment_url,
    'upiLink', o.upi_link,
    'qrBase64', o.qr_base64,
    'exactAmountInr', o.exact_amount_inr,
    'utr', o.utr,
    'paidAmountInr', o.paid_amount_inr,
    'paidAt', o.paid_at,
    'creditedAt', o.credited_at,
    'expiresAt', o.expires_at,
    'createdAt', o.created_at
  );
$$;

CREATE OR REPLACE FUNCTION public.create_payment_order(
  _order_id text,
  _user_id uuid,
  _pack_id text,
  _coins integer,
  _amount_inr numeric,
  _idempotency_key text DEFAULT NULL,
  _expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.payment_orders;
  v_order_id text := btrim(COALESCE(_order_id, ''));
  v_pack_id text := btrim(COALESCE(_pack_id, ''));
  v_idem text := NULLIF(btrim(COALESCE(_idempotency_key, '')), '');
BEGIN
  IF length(v_order_id) < 8 OR length(v_order_id) > 80 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid order id.');
  END IF;
  IF v_pack_id = '' OR length(v_pack_id) > 64 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid coin pack.');
  END IF;
  IF _coins IS NULL OR _coins <= 0 OR _amount_inr IS NULL OR _amount_inr <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid order amount.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profile not found.');
  END IF;

  IF v_idem IS NOT NULL THEN
    SELECT * INTO o FROM public.payment_orders
      WHERE user_id = _user_id AND idempotency_key = v_idem;
    IF FOUND THEN
      RETURN jsonb_build_object('ok', true, 'reused', true, 'order', public.payment_order_json(o));
    END IF;
  END IF;

  INSERT INTO public.payment_orders (
    order_id, user_id, pack_id, coins, amount_inr, idempotency_key, expires_at
  ) VALUES (
    v_order_id, _user_id, v_pack_id, _coins, _amount_inr, v_idem, _expires_at
  )
  RETURNING * INTO o;

  RETURN jsonb_build_object('ok', true, 'reused', false, 'order', public.payment_order_json(o));
EXCEPTION
  WHEN unique_violation THEN
    IF v_idem IS NOT NULL THEN
      SELECT * INTO o FROM public.payment_orders
        WHERE user_id = _user_id AND idempotency_key = v_idem;
      IF FOUND THEN
        RETURN jsonb_build_object('ok', true, 'reused', true, 'order', public.payment_order_json(o));
      END IF;
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'Order already exists.');
END; $$;

CREATE OR REPLACE FUNCTION public.attach_payment_order_provider(
  _order_id text,
  _provider_order_id text,
  _payment_url text DEFAULT NULL,
  _upi_link text DEFAULT NULL,
  _qr_base64 text DEFAULT NULL,
  _exact_amount_inr numeric DEFAULT NULL,
  _expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.payment_orders;
  v_provider_order_id text := btrim(COALESCE(_provider_order_id, ''));
BEGIN
  SELECT * INTO o FROM public.payment_orders
    WHERE order_id = btrim(COALESCE(_order_id, '')) FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order not found.');
  END IF;
  IF v_provider_order_id = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Missing provider order id.');
  END IF;
  IF o.status = 'PAID' OR o.credited_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'order', public.payment_order_json(o));
  END IF;
  IF o.provider_order_id IS NOT NULL AND o.provider_order_id <> v_provider_order_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Provider order id mismatch.');
  END IF;

  UPDATE public.payment_orders SET
    provider_order_id = v_provider_order_id,
    payment_url = COALESCE(NULLIF(btrim(COALESCE(_payment_url, '')), ''), payment_url),
    upi_link = COALESCE(NULLIF(btrim(COALESCE(_upi_link, '')), ''), upi_link),
    qr_base64 = COALESCE(NULLIF(btrim(COALESCE(_qr_base64, '')), ''), qr_base64),
    exact_amount_inr = COALESCE(_exact_amount_inr, exact_amount_inr),
    expires_at = COALESCE(_expires_at, expires_at),
    updated_at = now()
  WHERE id = o.id
  RETURNING * INTO o;

  RETURN jsonb_build_object('ok', true, 'order', public.payment_order_json(o));
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Provider order id already linked.');
END; $$;

CREATE OR REPLACE FUNCTION public.mark_payment_order_status(
  _order_id text,
  _status text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.payment_orders;
  v_status text := upper(btrim(COALESCE(_status, '')));
BEGIN
  IF v_status NOT IN ('FAILED', 'EXPIRED') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid order status.');
  END IF;

  SELECT * INTO o FROM public.payment_orders
    WHERE order_id = btrim(COALESCE(_order_id, '')) FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order not found.');
  END IF;
  IF o.status = 'PAID' OR o.credited_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'status', o.status, 'order', public.payment_order_json(o));
  END IF;
  IF o.status = 'PENDING' THEN
    UPDATE public.payment_orders
      SET status = v_status, updated_at = now()
      WHERE id = o.id
      RETURNING * INTO o;
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', o.status, 'order', public.payment_order_json(o));
END; $$;

CREATE OR REPLACE FUNCTION public.complete_payment_order(
  _order_id text,
  _provider_order_id text,
  _utr text,
  _paid_amount_inr numeric
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.payment_orders;
  v_order_id text := btrim(COALESCE(_order_id, ''));
  v_provider_order_id text := NULLIF(btrim(COALESCE(_provider_order_id, '')), '');
  v_utr text := btrim(COALESCE(_utr, ''));
  v_balance integer;
  v_referral text;
BEGIN
  IF v_utr = '' OR v_utr !~ '^[A-Za-z0-9._:-]{6,128}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid payment reference.');
  END IF;
  IF _paid_amount_inr IS NULL OR _paid_amount_inr <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Paid amount is missing.');
  END IF;

  SELECT * INTO o FROM public.payment_orders
    WHERE order_id = v_order_id FOR UPDATE;
  IF NOT FOUND AND v_provider_order_id IS NOT NULL THEN
    SELECT * INTO o FROM public.payment_orders
      WHERE provider_order_id = v_provider_order_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order not found.');
  END IF;

  IF v_provider_order_id IS NOT NULL AND o.provider_order_id IS NOT NULL
     AND o.provider_order_id <> v_provider_order_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order reference mismatch.');
  END IF;

  IF o.status = 'PAID' OR o.credited_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'already', true, 'status', 'PAID', 'coins', 0, 'orderId', o.order_id
    );
  END IF;

  IF _paid_amount_inr < o.amount_inr THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Paid amount is less than the order amount.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_orders
    WHERE utr = v_utr AND id <> o.id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Payment reference has already been used.');
  END IF;

  BEGIN
    UPDATE public.payment_orders SET
      status = 'PAID',
      provider_order_id = COALESCE(provider_order_id, v_provider_order_id),
      utr = v_utr,
      paid_amount_inr = _paid_amount_inr,
      paid_at = COALESCE(paid_at, now()),
      credited_at = now(),
      updated_at = now()
    WHERE id = o.id;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Payment reference has already been used.');
  END;

  v_balance := public.add_coins(
    o.user_id,
    o.coins,
    'coin_pack',
    'Coin pack purchase (' || o.coins || ' Royal Coins)'
  );
  UPDATE public.profiles SET has_deposited = true WHERE id = o.user_id;
  v_referral := public.process_referral_on_deposit(o.user_id, o.coins);

  RETURN jsonb_build_object(
    'ok', true,
    'already', false,
    'status', 'PAID',
    'coins', o.coins,
    'balance', v_balance,
    'orderId', o.order_id,
    'referral', v_referral
  );
END; $$;

REVOKE ALL ON FUNCTION public.payment_order_json(public.payment_orders) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_payment_order(text, uuid, text, integer, numeric, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attach_payment_order_provider(text, text, text, text, text, numeric, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_payment_order_status(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_payment_order(text, text, text, numeric) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.payment_order_json(public.payment_orders) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_payment_order(text, uuid, text, integer, numeric, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.attach_payment_order_provider(text, text, text, text, text, numeric, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_payment_order_status(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_payment_order(text, text, text, numeric) TO service_role;
