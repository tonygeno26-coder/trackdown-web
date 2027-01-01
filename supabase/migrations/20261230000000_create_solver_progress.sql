-- DRAFT, NOT APPLIED. Review before running on the live database.
-- One row per answered solver-trainer spot. Level, streak, accuracy, average leak and
-- per-skill mastery are DERIVED from these rows on read, never stored, so a player
-- cannot edit their own score. Same RLS pattern as shifts: auth.uid() = user_id.

create table public.solver_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  spot_id text not null,
  skill text not null,
  action text not null,
  ev_loss numeric(8,4) not null check (ev_loss >= 0),
  xp integer not null check (xp >= 0 and xp <= 100),
  created_at timestamptz not null default now()
);

-- Same answer can never be stored twice (two phones syncing the same history).
create unique index solver_progress_dedupe_idx
  on public.solver_progress (user_id, spot_id, created_at);

create index solver_progress_user_created_idx
  on public.solver_progress (user_id, created_at desc);

alter table public.solver_progress enable row level security;

create policy "Users can view own solver progress"
  on public.solver_progress for select
  using (auth.uid() = user_id);

create policy "Users can add own solver progress"
  on public.solver_progress for insert
  with check (auth.uid() = user_id);

-- Deliberately no update or delete policy: answers are an append-only log.
-- Account deletion removes rows through the on delete cascade above.
