-- ============================================================
-- Aula Quiz · Cuestionarios en vivo a ritmo propio, con puntaje y ranking
-- Se instala en el MISMO proyecto de Supabase del Muro y de Aula Viva.
-- Pega todo este archivo en: Supabase > SQL Editor > New snippet > Run
-- Las respuestas correctas NUNCA se envían al celular del estudiante:
-- la corrección y el puntaje se calculan en la base de datos.
-- ============================================================

-- 0. Docentes (ya existen; no se duplican)
create table if not exists public.teachers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.teachers enable row level security;
create or replace function public.is_teacher()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.teachers where user_id = auth.uid()); $$;
grant execute on function public.is_teacher() to authenticated;

-- 1. Cuestionarios
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now()
);

-- 2. Preguntas (con sus respuestas correctas: solo las ve el docente)
create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  position integer not null default 0,
  type text not null check (type in ('choice', 'truefalse', 'short')),
  prompt text not null check (char_length(prompt) between 1 and 400),
  choices jsonb not null default '[]'::jsonb,
  correct jsonb not null default '[]'::jsonb,
  time_limit integer check (time_limit is null or time_limit between 5 and 300),
  created_at timestamptz not null default now()
);
create index if not exists quiz_questions_quiz_idx on public.quiz_questions(quiz_id);

-- 3. Partidas
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  status text not null default 'lobby' check (status in ('lobby', 'running', 'ended')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
create index if not exists games_quiz_idx on public.games(quiz_id);

-- 4. Jugadores
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null check (char_length(name) between 1 and 40),
  score integer not null default 0,
  correct_count integer not null default 0,
  answered integer not null default 0,
  joined_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (game_id, user_id)
);

-- 5. Intentos (una fila por jugador y pregunta)
create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  opened_at timestamptz not null default now(),
  answered_at timestamptz,
  answer jsonb,
  is_correct boolean,
  points integer not null default 0,
  unique (player_id, question_id)
);
create index if not exists attempts_game_idx on public.attempts(game_id);

-- 6. Funciones de ayuda
create or replace function public.owns_quiz(qid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.quizzes where id = qid and owner_id = auth.uid()); $$;

create or replace function public.owns_game(gid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.games where id = gid and owner_id = auth.uid()); $$;

grant execute on function public.owns_quiz(uuid) to authenticated;
grant execute on function public.owns_game(uuid) to authenticated;

-- 7. Seguridad por filas (RLS)
alter table public.quizzes        enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.games          enable row level security;
alter table public.players        enable row level security;
alter table public.attempts       enable row level security;

-- Cuestionarios y preguntas: solo su docente dueño
drop policy if exists "quiz_owner" on public.quizzes;
create policy "quiz_owner" on public.quizzes
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.is_teacher());

drop policy if exists "qq_owner" on public.quiz_questions;
create policy "qq_owner" on public.quiz_questions
  for all to authenticated
  using (public.owns_quiz(quiz_id))
  with check (public.owns_quiz(quiz_id));

-- Partidas: todos con sesión ven el estado; solo el dueño del cuestionario las crea y maneja
drop policy if exists "games_read" on public.games;
create policy "games_read" on public.games
  for select to authenticated using (true);
drop policy if exists "games_insert" on public.games;
create policy "games_insert" on public.games
  for insert to authenticated
  with check (owner_id = auth.uid() and public.owns_quiz(quiz_id));
drop policy if exists "games_update" on public.games;
create policy "games_update" on public.games
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "games_delete" on public.games;
create policy "games_delete" on public.games
  for delete to authenticated using (owner_id = auth.uid());

-- Jugadores: el ranking es visible para todos; cada uno se inscribe a sí mismo
-- mientras la partida no haya terminado; el docente puede quitar a alguien
drop policy if exists "players_read" on public.players;
create policy "players_read" on public.players
  for select to authenticated using (true);
drop policy if exists "players_insert" on public.players;
create policy "players_insert" on public.players
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and score = 0 and correct_count = 0 and answered = 0
    and exists (select 1 from public.games g where g.id = game_id and g.status in ('lobby', 'running'))
  );
drop policy if exists "players_delete" on public.players;
create policy "players_delete" on public.players
  for delete to authenticated using (public.owns_game(game_id));

-- Intentos: el docente ve todos los de su partida; cada jugador, los suyos.
-- Nadie los escribe directamente: solo a través de las funciones de abajo.
drop policy if exists "attempts_read" on public.attempts;
create policy "attempts_read" on public.attempts
  for select to authenticated
  using (
    public.owns_game(game_id)
    or exists (select 1 from public.players p where p.id = player_id and p.user_id = auth.uid())
  );

-- 8. Preguntas para el estudiante, SIN las respuestas correctas
create or replace function public.get_game_questions(p_game uuid)
returns table (id uuid, "position" integer, type text, prompt text, choices jsonb, time_limit integer, multi boolean)
language sql stable security definer set search_path = public
as $$
  select q.id, q.position, q.type, q.prompt, q.choices, q.time_limit,
         (q.type = 'choice' and jsonb_array_length(q.correct) > 1)
  from public.games g
  join public.quiz_questions q on q.quiz_id = g.quiz_id
  where g.id = p_game
    and (
      g.owner_id = auth.uid()
      or (g.status <> 'lobby' and exists (select 1 from public.players p where p.game_id = g.id and p.user_id = auth.uid()))
    )
  order by q.position, q.created_at;
$$;

-- 9. Abrir una pregunta: registra la hora en el servidor (para medir la rapidez)
create or replace function public.open_question(p_game uuid, p_question uuid)
returns json language plpgsql security definer set search_path = public
as $$
declare
  v_player uuid; v_status text; v_limit integer; v_opened timestamptz; v_answered timestamptz;
begin
  select status into v_status from public.games where id = p_game;
  if v_status is distinct from 'running' then raise exception 'not_running'; end if;
  select id into v_player from public.players where game_id = p_game and user_id = auth.uid();
  if v_player is null then raise exception 'not_player'; end if;
  select q.time_limit into v_limit
    from public.quiz_questions q join public.games g on g.quiz_id = q.quiz_id
    where g.id = p_game and q.id = p_question;
  if not found then raise exception 'bad_question'; end if;
  insert into public.attempts (game_id, player_id, question_id)
    values (p_game, v_player, p_question)
    on conflict (player_id, question_id) do nothing;
  select opened_at, answered_at into v_opened, v_answered
    from public.attempts where player_id = v_player and question_id = p_question;
  return json_build_object(
    'seconds_left', case when v_limit is null then null
                         else greatest(0, v_limit - extract(epoch from (now() - v_opened))) end,
    'answered', v_answered is not null
  );
end $$;

-- 10. Responder: corrige, calcula el puntaje y recién ahí revela la respuesta correcta
create or replace function public.submit_answer(p_game uuid, p_question uuid, p_answer jsonb)
returns json language plpgsql security definer set search_path = public
as $$
declare
  v_player uuid; v_status text; q record; a record;
  v_elapsed numeric; v_ok boolean := false; v_points integer := 0; v_total integer; v_norm text;
begin
  select status into v_status from public.games where id = p_game;
  if v_status is distinct from 'running' then raise exception 'not_running'; end if;
  select id into v_player from public.players where game_id = p_game and user_id = auth.uid();
  if v_player is null then raise exception 'not_player'; end if;
  select qq.* into q
    from public.quiz_questions qq join public.games g on g.quiz_id = qq.quiz_id
    where g.id = p_game and qq.id = p_question;
  if not found then raise exception 'bad_question'; end if;
  select * into a from public.attempts where player_id = v_player and question_id = p_question for update;
  if not found then raise exception 'not_opened'; end if;
  if a.answered_at is not null then raise exception 'already_answered'; end if;

  v_elapsed := extract(epoch from (now() - a.opened_at));
  -- 2 segundos de gracia por la demora de la conexión
  if q.time_limit is null or v_elapsed <= q.time_limit + 2 then
    if q.type in ('choice', 'truefalse') then
      v_ok := p_answer is not null and jsonb_typeof(p_answer) = 'array'
        and jsonb_array_length(p_answer) > 0
        and (select array_agg(x::text order by x::text) from jsonb_array_elements(p_answer) x)
          = (select array_agg(x::text order by x::text) from jsonb_array_elements(q.correct) x);
    elsif jsonb_typeof(p_answer) = 'string' then
      v_norm := lower(regexp_replace(trim(p_answer #>> '{}'), '\s+', ' ', 'g'));
      v_ok := v_norm <> '' and exists (
        select 1 from jsonb_array_elements_text(q.correct) c
        where lower(regexp_replace(trim(c), '\s+', ' ', 'g')) = v_norm
      );
    end if;
  end if;

  if v_ok then
    v_points := case when q.time_limit is null then 1000
                     else 500 + round(500 * greatest(0, 1 - v_elapsed / q.time_limit))::integer end;
  end if;

  update public.attempts
    set answered_at = now(), answer = p_answer, is_correct = v_ok, points = v_points
    where id = a.id;

  select count(*) into v_total from public.quiz_questions where quiz_id = q.quiz_id;
  update public.players
    set score = score + v_points,
        correct_count = correct_count + (case when v_ok then 1 else 0 end),
        answered = answered + 1,
        finished_at = case when answered + 1 >= v_total then now() else finished_at end
    where id = v_player;

  return json_build_object('is_correct', v_ok, 'points', v_points, 'correct', q.correct, 'type', q.type);
end $$;

revoke execute on function public.get_game_questions(uuid) from public;
revoke execute on function public.open_question(uuid, uuid) from public;
revoke execute on function public.submit_answer(uuid, uuid, jsonb) from public;
grant execute on function public.get_game_questions(uuid) to authenticated;
grant execute on function public.open_question(uuid, uuid) to authenticated;
grant execute on function public.submit_answer(uuid, uuid, jsonb) to authenticated;

-- 11. Tiempo real
do $$
begin
  begin alter publication supabase_realtime add table public.games;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.players; exception when duplicate_object then null; end;
end $$;
