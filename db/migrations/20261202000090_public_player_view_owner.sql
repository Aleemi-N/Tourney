-- 0090_public_player_view_owner.sql
-- public_player_view ran with the visitor's permissions, so 0089 (player rows visible only to the player and their
-- tournament's staff) emptied the public player lists. The view shows only safe columns of players in active squads
-- of public tournaments, so it reads player_profiles as its owner instead.
ALTER VIEW public.public_player_view SET (security_invoker = false);
