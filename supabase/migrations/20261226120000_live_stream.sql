-- Live stream status and CTA link, managed from Admin -> Social Links and shown beside Leaderboard on Play.
-- Stored on the singleton app_settings row. Reads follow the existing authenticated read policy;
-- writes only go through the admin-authorized server function (service role).

alter table public.app_settings
  add column if not exists live_stream_active boolean not null default false;

alter table public.app_settings
  add column if not exists live_stream_url text;

alter table public.app_settings
  drop constraint if exists app_settings_live_stream_url_check;

alter table public.app_settings
  add constraint app_settings_live_stream_url_check check (
    live_stream_url is null
    or (
      char_length(live_stream_url) between 8 and 2048
      and live_stream_url ~* '^https?://[^[:space:]]+$'
    )
  );
