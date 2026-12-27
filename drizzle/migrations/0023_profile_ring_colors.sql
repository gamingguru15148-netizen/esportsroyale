-- Avatar ring colors: replace blue with cyan and add black and white.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_profile_ring_color_check;

UPDATE public.profiles
SET profile_ring_color = 'cyan'
WHERE profile_ring_color = 'blue';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_profile_ring_color_check
  CHECK (profile_ring_color IN ('red', 'cyan', 'green', 'yellow', 'purple', 'orange', 'black', 'white'));
