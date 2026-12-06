-- EntryDeck — Supabase 데이터베이스 설정
-- StealBook · MoodGrid 와 같은 Supabase 프로젝트에 추가합니다. 다른 앱의 표는 건드리지 않고
-- 이름이 ct_ 로 시작하는 표만 새로 만듭니다. 여러 번 실행해도 안전합니다.
-- 가입 차단(stealbook_single_owner 트리거)은 프로젝트 전체에 이미 걸려 있어 그대로 적용됩니다.

-- 1) 공모전 -------------------------------------------------------------------
create table if not exists public.ct_contests (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title               text not null default '',
  host                text not null default '',
  alcon_id            text,                                    -- 올콘ID (시트에서 온 공모전의 중복 방지 키)
  source              text not null default 'manual' check (source in ('sheet', 'paste', 'manual')),
  url                 text not null default '',                -- 원문(올콘 등)
  official_url        text not null default '',                -- 주최 접수처
  field               text not null default '',
  stage               text not null default 'inbox' check (stage in ('inbox', 'review', 'todo', 'doing', 'waiting', 'done')),
  outcome             text check (outcome in ('won', 'lost', 'gave_up', 'missed')),
  deadline_at         timestamptz,
  deadline_time_known boolean not null default false,          -- 시트는 날짜만 줌 → 공고에서 시각 확인 전 false
  announce_at         timestamptz,
  announce_method     text not null default '',                -- 홈페이지 공지 · 개별 연락 · SNS …
  announce_url        text not null default '',                -- 이번 회차 발표 게시판
  prize               text not null default '',
  next_action         text not null default '',
  next_due            date,
  progress            smallint not null default 0 check (progress between 0 and 100),
  memo                text not null default '',
  checklist           jsonb not null default '[]'::jsonb,      -- 제출 체크리스트 [{id, text, done}]
  links               jsonb not null default '[]'::jsonb,      -- 지난 수상작(past) · 기획 대화(plan) · 참고(ref)
  receipt             text not null default '',                -- 접수번호 · 확인 메일 등 제출 증빙
  notice_text         text not null default '',                -- 붙여 넣은 공고 원문
  analysis            jsonb,                                   -- 공고 분석 결과 (값 · 근거 원문 · 상태)
  sheet               jsonb,                                   -- 시트에서 받은 원본 (참고 · 분석 입력용)
  status_changed_at   timestamptz not null default now(),
  touched_at          timestamptz not null default now(),      -- 멈춤 감지
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz
);

-- 예전 버전으로 이미 표를 만든 경우를 위한 칸 추가 (있으면 건너뜀)
alter table public.ct_contests add column if not exists announce_method text not null default '';
alter table public.ct_contests add column if not exists announce_url    text not null default '';
alter table public.ct_contests add column if not exists checklist       jsonb not null default '[]'::jsonb;
alter table public.ct_contests add column if not exists links           jsonb not null default '[]'::jsonb;
alter table public.ct_contests add column if not exists receipt         text not null default '';
alter table public.ct_contests add column if not exists notice_text     text not null default '';
alter table public.ct_contests add column if not exists analysis        jsonb;

create unique index if not exists ct_contests_alcon_uniq on public.ct_contests (user_id, alcon_id) where alcon_id is not null and deleted_at is null;
create index if not exists ct_contests_user_idx on public.ct_contests (user_id, stage, deadline_at);

-- 2) 기록 (상태 이동 · 가져옴 · 수정) -------------------------------------------
create table if not exists public.ct_events (
  id          uuid primary key default gen_random_uuid(),
  contest_id  uuid not null references public.ct_contests(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('created', 'imported', 'stage', 'edit', 'note')),
  text        text not null default '',
  at          timestamptz not null default now()
);

create index if not exists ct_events_contest_idx on public.ct_events (contest_id, at desc);
create index if not exists ct_events_user_idx on public.ct_events (user_id);

-- 3) 보안 규칙(RLS): 로그인한 본인 데이터만 ------------------------------------
alter table public.ct_contests enable row level security;
alter table public.ct_events enable row level security;

drop policy if exists "ct own contests" on public.ct_contests;
create policy "ct own contests" on public.ct_contests
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "ct own events" on public.ct_events;
create policy "ct own events" on public.ct_events
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.ct_contests c where c.id = contest_id and c.user_id = (select auth.uid()))
  );
