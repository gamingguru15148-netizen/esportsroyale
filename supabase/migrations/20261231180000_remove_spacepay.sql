-- Remove the retired SpacePay integration while keeping manual UPI deposits.

UPDATE public.deposits
SET status = 'rejected'
WHERE method = 'spacepay' AND status = 'pending';

ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_spacepay_fields_check;
ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_method_check;

ALTER TABLE public.deposits
  DROP COLUMN IF EXISTS spacepay_payment_id,
  DROP COLUMN IF EXISTS spacepay_checkout_url,
  DROP COLUMN IF EXISTS spacepay_amount_paise;

ALTER TABLE public.deposits
  ADD CONSTRAINT deposits_manual_proof_check
  CHECK (method <> 'upi' OR screenshot_path IS NOT NULL OR utr IS NOT NULL);

ALTER TABLE public.app_settings DROP COLUMN IF EXISTS inr_per_usd;

DROP FUNCTION IF EXISTS public.confirm_spacepay_deposit(uuid, text, integer);
DROP FUNCTION IF EXISTS public.fail_spacepay_deposit(uuid, text, text);
