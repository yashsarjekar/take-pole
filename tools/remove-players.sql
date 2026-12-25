-- Deletes every player account for good and gives No. 1 back to THE MACHINE.
-- Stop the game first, then:  psql -d takepole -f tools/remove-players.sql
-- THE MACHINE, the computer driver, stays.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if not pg_try_advisory_xact_lock(hashtext('takepole:public')) then raise exception 'The game is still running. Stop it first (Ctrl + C in its window).'; end if;
  if not exists (select 1 from players where id = 'house') then raise exception 'THE MACHINE is missing, so nothing was deleted.'; end if;
end $$;
delete from tickets where player <> 'house';
delete from attempts where player <> 'house';
delete from reigns where n > 0;
update reigns set to_at = null where n = 0;
delete from players where id <> 'house'; -- takes their log-ins, laps, records and faces along
commit;
select name as "players left" from players;
