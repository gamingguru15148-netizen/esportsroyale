-- Atomic, idempotent admin reviews for deposits, withdrawals and task submissions.
-- Prevents double credits/refunds and ensures status + wallet + audit change together.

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

  UPDATE public.deposits
  SET status = 'approved', reviewed_at = now()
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
  VALUES (_admin_id, 'deposit_approved', 'deposit', d.id::text,
    jsonb_build_object('user_id', d.user_id, 'amount', d.amount, 'coins', coins, 'referral', referral));

  RETURN jsonb_build_object('ok', true, 'coins', coins, 'referral', referral);
END; $$;

CREATE OR REPLACE FUNCTION public.review_withdrawal_atomic(
  _withdrawal_id uuid,
  _admin_id uuid,
  _approve boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can review withdrawals.');
  END IF;

  SELECT * INTO w FROM public.withdrawals WHERE id = _withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Withdrawal not found.'); END IF;
  IF w.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Already reviewed.');
  END IF;

  IF _approve THEN
    UPDATE public.withdrawals
    SET status = 'approved', reviewed_at = now()
    WHERE id = w.id;
    INSERT INTO public.wallet_transactions (user_id, type, amount, description)
    VALUES (w.user_id, 'withdraw', 0, 'Withdrawal of ' || w.amount || ' Royal Coins paid to ' || w.upi_id);
  ELSE
    UPDATE public.withdrawals
    SET status = 'rejected', reviewed_at = now()
    WHERE id = w.id;
    PERFORM public.add_coins(
      w.user_id,
      w.amount,
      'withdraw_refund',
      'Withdrawal rejected — Royal Coins refunded'
    );
  END IF;

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (
    _admin_id,
    CASE WHEN _approve THEN 'withdrawal_approved' ELSE 'withdrawal_rejected' END,
    'withdrawal',
    w.id::text,
    jsonb_build_object('user_id', w.user_id, 'amount', w.amount, 'upi_id', w.upi_id)
  );

  RETURN jsonb_build_object('ok', true);
END; $$;

CREATE OR REPLACE FUNCTION public.review_task_submission_atomic(
  _submission_id uuid,
  _admin_id uuid,
  _approve boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s record;
  task_title text;
  reward integer := 0;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admins can review task submissions.');
  END IF;

  SELECT ts.*, t.title AS task_title, COALESCE(t.reward_coins, 0) AS task_reward
  INTO s
  FROM public.task_submissions ts
  LEFT JOIN public.tasks t ON t.id = ts.task_id
  WHERE ts.id = _submission_id
  FOR UPDATE OF ts;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Submission not found.'); END IF;
  IF s.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Already reviewed.');
  END IF;

  task_title := COALESCE(s.task_title, 'task');
  reward := GREATEST(COALESCE(s.task_reward, 0), 0);

  UPDATE public.task_submissions
  SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
      reviewed_at = now()
  WHERE id = s.id;

  IF _approve AND reward > 0 THEN
    PERFORM public.add_coins(s.user_id, reward, 'task_reward', 'Task reward — ' || task_title);
  END IF;

  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (
    _admin_id,
    CASE WHEN _approve THEN 'task_approved' ELSE 'task_rejected' END,
    'task_submission',
    s.id::text,
    jsonb_build_object('user_id', s.user_id, 'task_id', s.task_id, 'reward', CASE WHEN _approve THEN reward ELSE 0 END)
  );

  RETURN jsonb_build_object('ok', true, 'reward', CASE WHEN _approve THEN reward ELSE 0 END);
END; $$;

REVOKE ALL ON FUNCTION public.review_deposit_atomic(uuid, uuid, boolean) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_withdrawal_atomic(uuid, uuid, boolean) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_task_submission_atomic(uuid, uuid, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_deposit_atomic(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.review_withdrawal_atomic(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.review_task_submission_atomic(uuid, uuid, boolean) TO service_role;
