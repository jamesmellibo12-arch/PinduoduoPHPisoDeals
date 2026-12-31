-- PINDUODUO PH – Piso Deals & Freebies
-- Planned Supabase PostgreSQL Schema Blueprint (NOT YET APPLIED)
--
-- Security Principle:
-- Admin access MUST NEVER be granted based on a phone number alone.
-- Roles are stored server-side in `public.profiles` (default: 'member'),
-- enforced by Row-Level Security (RLS) and protected from client self-escalation.

create type public.user_role as enum ('member', 'admin');
create type public.account_status as enum ('active', 'pending', 'suspended');
create type public.deal_category as enum ('piso_deal', 'freebie');
create type public.deal_status as enum ('draft', 'active', 'paused', 'ended');
create type public.points_entry_type as enum ('earned', 'redeemed', 'adjustment');
create type public.redemption_status as enum ('pending', 'approved', 'declined', 'fulfilled');

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  mobile_number text not null unique,
  email text,
  role public.user_role not null default 'member',
  account_status public.account_status not null default 'active',
  points_balance integer not null default 0 check (points_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  category public.deal_category not null,
  price_php numeric(10,2) not null default 1.00 check (price_php >= 0),
  points_cost integer check (points_cost is null or points_cost >= 0),
  stock_quantity integer check (stock_quantity is null or stock_quantity >= 0),
  status public.deal_status not null default 'draft',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  entry_type public.points_entry_type not null,
  points_delta integer not null,
  reference_code text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.redemptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete restrict,
  points_spent integer not null check (points_spent >= 0),
  status public.redemption_status not null default 'pending',
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz
);

-- Enable Row-Level Security across all tables.
alter table public.profiles enable row level security;
alter table public.deals enable row level security;
alter table public.points_ledger enable row level security;
alter table public.redemptions enable row level security;

-- Helper function reading verified server-side role for the authenticated session.
create or replace function public.is_verified_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and account_status = 'active'
  );
$$;

-- Profiles policies: users read/update only their own non-privileged fields.
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_verified_admin());

create policy "profiles_update_own_safe"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select role from public.profiles where id = auth.uid())
  );

-- Deals policies: active deals visible to authenticated members; admins manage all.
create policy "deals_select_active_or_admin"
  on public.deals for select
  using (status = 'active' or public.is_verified_admin());

create policy "deals_admin_write"
  on public.deals for all
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- Points ledger policies: members read own ledger; admins read/insert entries.
create policy "points_select_own_or_admin"
  on public.points_ledger for select
  using (member_id = auth.uid() or public.is_verified_admin());

create policy "points_admin_insert"
  on public.points_ledger for insert
  with check (public.is_verified_admin());

-- Redemptions policies: members see/create own; admins review all.
create policy "redemptions_select_own_or_admin"
  on public.redemptions for select
  using (member_id = auth.uid() or public.is_verified_admin());

create policy "redemptions_insert_member_own"
  on public.redemptions for insert
  with check (member_id = auth.uid());

create policy "redemptions_admin_update"
  on public.redemptions for update
  using (public.is_verified_admin())
  with check (public.is_verified_admin());

-- ============================================================================
-- Incremental Migration: Delivery Estimate & Product Star Rating with Emoji
-- Run these idempotent statements on your live Supabase database:
-- ============================================================================

alter table if exists public.orders
  add column if not exists estimated_delivery text default 'Estimated 30 days';

alter table if exists public.products
  add column if not exists star_rating numeric(2,1)
    check (star_rating is null or (star_rating >= 1 and star_rating <= 5)),
  add column if not exists rating_emoji text;

-- Optional helper: keep existing orders defaulted cleanly.
update public.orders
set estimated_delivery = 'Estimated 30 days'
where estimated_delivery is null;

-- ============================================================================
-- Incremental Migration: Custom Activity Reward Points & Reward Pop-Up Support
-- Ensure `public.admin_review_activity_submission` accepts:
--   p_submission_id uuid,
--   p_decision text,          -- 'Under Review' | 'Approved' | 'Rejected'
--   p_review_note text default null,
--   p_custom_points integer default null
-- When p_decision = 'Approved', award coalesce(p_custom_points, activity.reward_points)
-- (when > 0) and insert a `public.notifications` row with type = 'activity_award'
-- so the Member Dashboard displays the crimson-and-gold reward pop-up with chime.
-- ============================================================================

-- ============================================================================
-- Incremental Migration: Sync Top 5 Leaderboard & Public Profile Card to
-- live `available_points` (run in Supabase SQL Editor if RPCs still rank by
-- `lifetime_points`).
-- ============================================================================

create or replace function public.get_top_leaderboard()
returns table (
  user_id uuid,
  rank_position bigint,
  display_name text,
  rank_name text,
  badge_color text,
  available_points integer,
  lifetime_points integer,
  avatar_url text,
  avatar_preset text,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select
      p.id as user_id,
      row_number() over (
        order by coalesce(p.available_points, 0) desc, p.updated_at asc, p.id asc
      ) as rank_position,
      trim(concat(
        coalesce(nullif(trim(p.first_name), ''), 'Member'),
        case
          when coalesce(trim(p.last_name), '') <> ''
            then ' ' || left(trim(p.last_name), 1) || '.'
          else ''
        end
      )) as display_name,
      coalesce(r.name, 'Bronze') as rank_name,
      coalesce(r.badge_color, '#B07D56') as badge_color,
      coalesce(p.available_points, 0)::integer as available_points,
      coalesce(p.lifetime_points, 0)::integer as lifetime_points,
      p.avatar_url,
      p.avatar_preset,
      p.updated_at
    from public.profiles p
    left join lateral (
      select mr.name, mr.badge_color
      from public.membership_ranks mr
      where coalesce(p.lifetime_points, 0) >= mr.min_points
      order by mr.min_points desc
      limit 1
    ) r on true
    where p.status = 'active'
      and p.role = 'member'
  )
  select
    user_id,
    rank_position,
    display_name,
    rank_name,
    badge_color,
    available_points,
    lifetime_points,
    avatar_url,
    avatar_preset,
    updated_at
  from ranked
  order by rank_position asc
  limit 5;
$$;

grant execute on function public.get_top_leaderboard() to authenticated;

create or replace function public.get_my_leaderboard_rank()
returns table (
  rank_position bigint,
  display_name text,
  rank_name text,
  badge_color text,
  available_points integer,
  lifetime_points integer,
  total_ranked_members bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select
      p.id,
      row_number() over (
        order by coalesce(p.available_points, 0) desc, p.updated_at asc, p.id asc
      ) as rank_position,
      trim(concat(
        coalesce(nullif(trim(p.first_name), ''), 'Member'),
        case
          when coalesce(trim(p.last_name), '') <> ''
            then ' ' || left(trim(p.last_name), 1) || '.'
          else ''
        end
      )) as display_name,
      coalesce(r.name, 'Bronze') as rank_name,
      coalesce(r.badge_color, '#B07D56') as badge_color,
      coalesce(p.available_points, 0)::integer as available_points,
      coalesce(p.lifetime_points, 0)::integer as lifetime_points,
      count(*) over () as total_ranked_members
    from public.profiles p
    left join lateral (
      select mr.name, mr.badge_color
      from public.membership_ranks mr
      where coalesce(p.lifetime_points, 0) >= mr.min_points
      order by mr.min_points desc
      limit 1
    ) r on true
    where p.status = 'active'
      and p.role = 'member'
  )
  select
    rank_position,
    display_name,
    rank_name,
    badge_color,
    available_points,
    lifetime_points,
    total_ranked_members
  from ranked
  where id = auth.uid();
$$;

grant execute on function public.get_my_leaderboard_rank() to authenticated;

create or replace function public.get_public_member_card(p_user_id uuid)
returns table (
  user_id uuid,
  full_name text,
  avatar_url text,
  avatar_preset text,
  rank_name text,
  badge_color text,
  leaderboard_rank bigint,
  available_points integer,
  lifetime_points integer,
  bio text,
  favorite_verse text,
  updated_at timestamptz,
  is_admin boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select
      p.id,
      row_number() over (
        order by coalesce(p.available_points, 0) desc, p.updated_at asc, p.id asc
      ) as rank_position
    from public.profiles p
    where p.status = 'active'
      and p.role = 'member'
  )
  select
    p.id as user_id,
    coalesce(
      nullif(trim(concat(coalesce(p.first_name, ''), ' ', coalesce(p.last_name, ''))), ''),
      'Member'
    ) as full_name,
    p.avatar_url,
    p.avatar_preset,
    coalesce(r.name, 'Bronze') as rank_name,
    coalesce(r.badge_color, '#B07D56') as badge_color,
    rk.rank_position as leaderboard_rank,
    coalesce(p.available_points, 0)::integer as available_points,
    coalesce(p.lifetime_points, 0)::integer as lifetime_points,
    p.bio,
    p.favorite_verse,
    p.updated_at,
    (p.role = 'admin') as is_admin
  from public.profiles p
  left join ranked rk on rk.id = p.id
  left join lateral (
    select mr.name, mr.badge_color
    from public.membership_ranks mr
    where coalesce(p.lifetime_points, 0) >= mr.min_points
    order by mr.min_points desc
    limit 1
  ) r on true
  where p.id = p_user_id;
$$;

grant execute on function public.get_public_member_card(uuid) to authenticated;

-- Ensure public.profiles broadcasts Realtime postgres_changes updates:
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;

-- ============================================================================
-- Incremental Migration: Admin-Managed Gift Codes (Max 6 Active Codes)
-- Run these idempotent statements in the Supabase SQL Editor:
-- ============================================================================

create table if not exists public.gift_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (
      code = upper(trim(code))
      and char_length(code) >= 3
      and char_length(code) <= 32
    ),
  points_reward integer not null check (points_reward > 0),
  max_claims integer not null check (max_claims > 0),
  claimed_count integer not null default 0
    check (claimed_count >= 0 and claimed_count <= max_claims),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gift_code_claims (
  id uuid primary key default gen_random_uuid(),
  gift_code_id uuid not null references public.gift_codes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  points_awarded integer not null check (points_awarded > 0),
  ledger_id uuid,
  claimed_at timestamptz not null default now(),
  unique (gift_code_id, user_id)
);

-- Enforce maximum of 6 active gift codes server-side (race-safe with advisory lock)
create or replace function public.enforce_max_active_gift_codes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active_count integer;
begin
  if new.is_active then
    perform pg_advisory_xact_lock(hashtext('pdd_gift_codes_active_limit'));
    select count(*)::integer into v_active_count
    from public.gift_codes
    where is_active = true
      and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if v_active_count >= 6 then
      raise exception 'Maximum of 6 active gift codes reached. Pause or delete an active code first.';
    end if;
  end if;
  new.code := upper(trim(new.code));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_max_active_gift_codes on public.gift_codes;
create trigger trg_enforce_max_active_gift_codes
  before insert or update on public.gift_codes
  for each row execute function public.enforce_max_active_gift_codes();

-- Enable RLS and block members from reading secret active gift codes
alter table public.gift_codes enable row level security;
alter table public.gift_code_claims enable row level security;

drop policy if exists "gift_codes_admin_all" on public.gift_codes;
create policy "gift_codes_admin_all"
  on public.gift_codes for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  );

drop policy if exists "gift_code_claims_select_own_or_admin" on public.gift_code_claims;
create policy "gift_code_claims_select_own_or_admin"
  on public.gift_code_claims for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  );

grant select, insert, update, delete on public.gift_codes to authenticated;
grant select on public.gift_code_claims to authenticated;

-- Atomic server-side claim RPC (prevents race conditions, double claims, and code leaks)
create or replace function public.claim_gift_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_gift public.gift_codes%rowtype;
  v_profile public.profiles%rowtype;
  v_prev_balance integer;
  v_new_balance integer;
  v_ledger_id uuid;
begin
  if v_user_id is null then
    raise exception 'Please sign in to claim a gift code.';
  end if;

  if v_code = '' then
    raise exception 'Please enter a gift code.';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user_id
  for update;

  if not found or v_profile.status <> 'active' then
    raise exception 'Your account is not active and cannot claim gift codes.';
  end if;

  select * into v_gift
  from public.gift_codes
  where code = v_code
  for update;

  if not found then
    raise exception 'Invalid gift code. Please check the spelling and try again.';
  end if;

  if not v_gift.is_active then
    raise exception 'This gift code is currently paused.';
  end if;

  if v_gift.claimed_count >= v_gift.max_claims then
    raise exception 'This gift code has reached its claim limit.';
  end if;

  if exists (
    select 1 from public.gift_code_claims
    where gift_code_id = v_gift.id
      and user_id = v_user_id
  ) then
    raise exception 'You have already claimed this gift code.';
  end if;

  v_prev_balance := coalesce(v_profile.available_points, 0);
  v_new_balance := v_prev_balance + v_gift.points_reward;

  update public.profiles
  set available_points = v_new_balance,
      lifetime_points = coalesce(lifetime_points, 0) + v_gift.points_reward,
      updated_at = now()
  where id = v_user_id;

  update public.gift_codes
  set claimed_count = claimed_count + 1,
      updated_at = now()
  where id = v_gift.id;

  insert into public.points_ledger (
    user_id,
    type,
    amount,
    prev_balance,
    new_balance,
    status,
    reason,
    ref_id
  ) values (
    v_user_id,
    'bonus',
    v_gift.points_reward,
    v_prev_balance,
    v_new_balance,
    'completed',
    'Gift Code: ' || v_gift.code,
    v_gift.id::text
  )
  returning id into v_ledger_id;

  insert into public.gift_code_claims (
    gift_code_id,
    user_id,
    points_awarded,
    ledger_id
  ) values (
    v_gift.id,
    v_user_id,
    v_gift.points_reward,
    v_ledger_id
  );

  return jsonb_build_object(
    'code', v_gift.code,
    'points_awarded', v_gift.points_reward,
    'prev_balance', v_prev_balance,
    'new_balance', v_new_balance,
    'claimed_count', v_gift.claimed_count + 1,
    'max_claims', v_gift.max_claims,
    'ledger_id', v_ledger_id
  );
end;
$$;

revoke all on function public.claim_gift_code(text) from public;
grant execute on function public.claim_gift_code(text) to authenticated;

-- ============================================================================
-- Incremental Migration: Festive Pop-Up Announcement (id = 1)
-- Run these idempotent statements in the Supabase SQL Editor:
-- ============================================================================

create table if not exists public.popup_announcement (
  id integer primary key default 1 check (id = 1),
  is_enabled boolean not null default false,
  badge_text text not null default 'HAPPY NEW YEAR 2027',
  title text not null default 'Happy New Year 2027!',
  message text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.popup_announcement (id, is_enabled, badge_text, title, message)
values (
  1,
  false,
  'HAPPY NEW YEAR 2027',
  'Happy New Year 2027!',
  'Wishing our PINDUODUO PH family a blessed, joyful, and abundant New Year! Keep checking in daily and enjoy Piso Deals & Freebies.'
)
on conflict (id) do nothing;

alter table public.popup_announcement enable row level security;

drop policy if exists "popup_announcement_read_all" on public.popup_announcement;
create policy "popup_announcement_read_all"
  on public.popup_announcement for select
  using (true);

drop policy if exists "popup_announcement_admin_write" on public.popup_announcement;
create policy "popup_announcement_admin_write"
  on public.popup_announcement for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  );

grant select on public.popup_announcement to anon, authenticated;
grant insert, update, delete on public.popup_announcement to authenticated;

-- ============================================================================
-- Incremental Migration: Admin-Editable Background Music (id = 1)
-- Run these idempotent statements in the Supabase SQL Editor:
-- ============================================================================

create table if not exists public.app_audio_settings (
  id integer primary key default 1 check (id = 1),
  is_enabled boolean not null default true,
  preset_key text not null default 'warm_chime' check (preset_key in ('warm_chime', 'soft_piano', 'joyful_harp', 'peaceful_pad')),
  custom_audio_url text,
  volume integer not null default 15 check (volume >= 0 and volume <= 100),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.app_audio_settings (id, is_enabled, preset_key, custom_audio_url, volume)
values (1, true, 'warm_chime', null, 15)
on conflict (id) do nothing;

alter table public.app_audio_settings enable row level security;

drop policy if exists "app_audio_settings_read_all" on public.app_audio_settings;
create policy "app_audio_settings_read_all"
  on public.app_audio_settings for select
  using (true);

drop policy if exists "app_audio_settings_admin_write" on public.app_audio_settings;
create policy "app_audio_settings_admin_write"
  on public.app_audio_settings for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  );

grant select on public.app_audio_settings to anon, authenticated;
grant insert, update, delete on public.app_audio_settings to authenticated;

-- ============================================================================
-- Incremental Migration: Admin-Editable Live Parcel Tracking Timeline
-- Run this idempotent statement in the Supabase SQL Editor:
-- ============================================================================
alter table public.orders
  add column if not exists tracking_timeline jsonb not null default '[]'::jsonb;

-- ============================================================================
-- Incremental Migration: Facebook/Reels-Style Video Feed & 1-Min Watch Reward
-- Strictly publisher-only for 09916127800 & 09618768471
-- ============================================================================

create or replace function public.is_feed_publisher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'active'
      and regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g')
        in ('09916127800', '639916127800', '09618768471', '639618768471')
  );
$$;

grant execute on function public.is_feed_publisher() to authenticated;

create table if not exists public.video_feed_settings (
  id integer primary key default 1 check (id = 1),
  watch_reward_points integer not null default 3 check (watch_reward_points >= 0 and watch_reward_points <= 500),
  watch_seconds_required integer not null default 60 check (watch_seconds_required >= 10 and watch_seconds_required <= 600),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.video_feed_settings (id, watch_reward_points, watch_seconds_required)
values (1, 3, 60)
on conflict (id) do nothing;

alter table public.video_feed_settings enable row level security;

drop policy if exists "video_feed_settings_read_all" on public.video_feed_settings;
create policy "video_feed_settings_read_all"
  on public.video_feed_settings for select
  using (true);

drop policy if exists "video_feed_settings_write_admin_or_publisher" on public.video_feed_settings;
create policy "video_feed_settings_write_admin_or_publisher"
  on public.video_feed_settings for all
  using (
    public.is_feed_publisher()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
    )
  )
  with check (
    public.is_feed_publisher()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
    )
  );

grant select on public.video_feed_settings to anon, authenticated;
grant insert, update on public.video_feed_settings to authenticated;

create table if not exists public.video_feed_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default 'Founder',
  author_phone text,
  post_type text not null check (post_type in ('video', 'photos')),
  caption text not null default '',
  video_url text,
  photo_urls text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.video_feed_posts enable row level security;

drop policy if exists "video_feed_posts_read_auth" on public.video_feed_posts;
create policy "video_feed_posts_read_auth"
  on public.video_feed_posts for select
  using (auth.uid() is not null);

drop policy if exists "video_feed_posts_insert_publisher" on public.video_feed_posts;
create policy "video_feed_posts_insert_publisher"
  on public.video_feed_posts for insert
  with check (public.is_feed_publisher() and author_id = auth.uid());

drop policy if exists "video_feed_posts_delete_publisher" on public.video_feed_posts;
create policy "video_feed_posts_delete_publisher"
  on public.video_feed_posts for delete
  using (public.is_feed_publisher());

grant select, insert, delete on public.video_feed_posts to authenticated;

create table if not exists public.video_watch_claims (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.video_feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  points_awarded integer not null default 0,
  claimed_at timestamptz not null default now(),
  unique (post_id, user_id)
);

alter table public.video_watch_claims enable row level security;

drop policy if exists "video_watch_claims_select_own" on public.video_watch_claims;
create policy "video_watch_claims_select_own"
  on public.video_watch_claims for select
  using (user_id = auth.uid());

grant select on public.video_watch_claims to authenticated;

create or replace function public.claim_video_watch_reward(p_post_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_post public.video_feed_posts%rowtype;
  v_profile public.profiles%rowtype;
  v_reward integer := 3;
  v_prev_balance integer;
  v_new_balance integer;
begin
  if v_user_id is null then
    raise exception 'Please sign in to claim watch rewards.';
  end if;

  select * into v_post
  from public.video_feed_posts
  where id = p_post_id and post_type = 'video';

  if not found then
    raise exception 'Video post not found.';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user_id
  for update;

  if not found or v_profile.status <> 'active' then
    raise exception 'Account is not active.';
  end if;

  if exists (
    select 1 from public.video_watch_claims
    where post_id = p_post_id and user_id = v_user_id
  ) then
    return jsonb_build_object(
      'post_id', p_post_id,
      'points_awarded', 0,
      'new_balance', coalesce(v_profile.available_points, 0),
      'already_claimed', true
    );
  end if;

  select coalesce(watch_reward_points, 3) into v_reward
  from public.video_feed_settings
  where id = 1;

  v_reward := greatest(0, coalesce(v_reward, 3));
  v_prev_balance := coalesce(v_profile.available_points, 0);
  v_new_balance := v_prev_balance + v_reward;

  -- Credits available_points ONLY (never coins_balance)
  update public.profiles
  set available_points = v_new_balance,
      lifetime_points = coalesce(lifetime_points, 0) + v_reward,
      updated_at = now()
  where id = v_user_id;

  insert into public.video_watch_claims (post_id, user_id, points_awarded)
  values (p_post_id, v_user_id, v_reward);

  insert into public.points_ledger (
    user_id, type, amount, prev_balance, new_balance, status, reason, ref_id
  ) values (
    v_user_id,
    'bonus',
    v_reward,
    v_prev_balance,
    v_new_balance,
    'completed',
    'Video Watch Reward (1 min)',
    p_post_id::text
  );

  insert into public.notifications (user_id, title, body, type, ref_id, is_read)
  values (
    v_user_id,
    'Video Watch Reward!',
    'You earned +' || v_reward::text || ' Points for watching a community video for 1 minute.',
    'wallet_award',
    p_post_id::text,
    false
  );

  return jsonb_build_object(
    'post_id', p_post_id,
    'points_awarded', v_reward,
    'new_balance', v_new_balance,
    'already_claimed', false
  );
end;
$$;

revoke all on function public.claim_video_watch_reward(uuid) from public;
grant execute on function public.claim_video_watch_reward(uuid) to authenticated;

