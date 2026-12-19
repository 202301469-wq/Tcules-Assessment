begin;
create table public.employees (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check (length(trim(name)) between 1 and 80),
 team text not null check (length(trim(team)) between 1 and 60),
 role text not null default 'employee' check (role in ('admin','employee'))
);
create table public.tasks (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 1 and 300),
 owner_id uuid references public.employees,
 scope text not null check(scope in ('Individual','Team','Company')),
 team text,
 due date,
 hour time,
 status text not null check(status in ('To-do','In Progress','Completed')),
 meeting text,
 meeting_date date,
 creator uuid not null references public.employees,
 created_at timestamptz default now(),
 check(scope <> 'Individual' or owner_id is not null),
 check((scope='Team') = (team is not null)),
 check(hour is null or due is not null)
);
alter table public.employees enable row level security;
alter table public.tasks enable row level security;
revoke all on public.employees, public.tasks from anon, authenticated;
grant select,insert,update,delete on public.employees, public.tasks to service_role;
commit;
