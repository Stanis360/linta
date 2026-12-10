-- =====================================================================
--  Geld-App – Datenbank-Schema für Supabase
--  Einmal komplett im Supabase "SQL Editor" ausführen (Run).
--  Gefahrlos wiederholbar, vorhandene Daten bleiben erhalten.
--
--  Hinweis: Nutzt die Geld-App dasselbe Supabase-Projekt wie die Werkstatt-App,
--  reicht supabase/schema.sql der Werkstatt-App, dieses hier ist dann nicht nötig.
-- =====================================================================

create table if not exists abos (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  name            text not null,
  anbieter        text,
  betrag          numeric(12,2) not null,
  richtung        text not null default 'aus' check (richtung in ('ein','aus')),
  intervall       text not null default 'monat' check (intervall in ('woche','monat','quartal','halbjahr','jahr')),
  beginn          date,
  naechste        date,
  zahlungsart     text,
  mwst            numeric(4,1) default 19,
  kategorie       text,
  auto_buchen     boolean not null default true,
  kuendbar_bis    date,
  gekuendigt_zum  date,
  notizen         text,
  created_at      timestamptz not null default now()
);

create table if not exists rechnungen (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  richtung     text not null default 'ausgang' check (richtung in ('ausgang','eingang')),
  nummer       text,
  partner      text,
  kunde_id     uuid,   -- nur in der Werkstatt-App verknüpft
  auftrag_id   uuid,   -- nur in der Werkstatt-App verknüpft
  datum        date not null default current_date,
  faellig      date,
  betrag       numeric(12,2) not null,
  mwst         numeric(4,1) default 19,
  kategorie    text,
  text         text,
  bezahlt_am   date,
  zahlungsart  text,
  beleg        text,
  notizen      text,
  created_at   timestamptz not null default now()
);

create table if not exists buchungen (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  datum        date not null default current_date,
  richtung     text not null check (richtung in ('ein','aus')),
  betrag       numeric(12,2) not null,
  mwst         numeric(4,1) default 19,
  kategorie    text,
  text         text,
  partner      text,
  zahlungsart  text not null default 'bar',
  beleg        text,
  abo_id       uuid references abos on delete set null,
  rechnung_id  uuid references rechnungen on delete cascade,
  created_at   timestamptz not null default now()
);

create table if not exists papierkorb (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  typ         text not null,
  titel       text,
  daten       jsonb not null,
  created_at  timestamptz not null default now()
);

create index if not exists buchungen_datum_idx    on buchungen (datum);
create index if not exists buchungen_rechnung_idx on buchungen (rechnung_id);
-- verhindert, dass zwei Geräte dieselbe Abo-Zahlung doppelt buchen
create unique index if not exists buchungen_abo_datum_idx on buchungen (abo_id, datum) where abo_id is not null;

-- ---------- Zugriffsschutz: jeder sieht nur seine eigenen Daten ----------
do $$
declare t text;
begin
  foreach t in array array['abos','rechnungen','buchungen','papierkorb']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "nur eigene daten" on %I', t);
    execute format(
      'create policy "nur eigene daten" on %I for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ---------- Live-Synchronisierung zwischen Geräten ----------
do $$
declare t text;
begin
  foreach t in array array['abos','rechnungen','buchungen','papierkorb']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- ---------- Beleg-Fotos (privat) ----------
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', false)
on conflict (id) do nothing;

drop policy if exists "fotos eigene lesen"     on storage.objects;
drop policy if exists "fotos eigene hochladen" on storage.objects;
drop policy if exists "fotos eigene loeschen"  on storage.objects;
drop policy if exists "fotos eigene aendern"   on storage.objects;

create policy "fotos eigene lesen" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos eigene hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos eigene loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos eigene aendern" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
