-- 0089_hide_player_contact.sql
-- Player phone numbers and dates of birth were readable by anyone:
--   1. player_profiles rows of every player in a public tournament were visible to visitors and to any signed-in user,
--      phone and date_of_birth included. Rows are now visible only to the player, platform super admins, and the
--      organizers, team owners and scorers of a tournament the player registered for. Public pages use
--      public_player_view, which has no contact columns.
--   2. get_auction_public_state (the public live-auction feed) carried the current player's phone. It no longer does.
-- Plus platform_player_count(), so the landing pages can still show how many players there are.

CREATE OR REPLACE FUNCTION public.can_view_player_profile(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM player_tournament_registrations r
    JOIN tournament_members tm ON tm.tournament_id = r.tournament_id
    WHERE r.player_id = p_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.status = 'ACTIVE'
      AND tm.role IN ('ORGANIZER', 'TEAM_OWNER', 'SCORER')
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_auction_public_state(p_auction_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  a public.auctions%ROWTYPE;
  v_live_player_id uuid;
BEGIN
  SELECT x.* INTO a 
  FROM public.auctions x 
  JOIN public.tournaments t ON t.id = x.tournament_id 
  WHERE x.id = p_auction_id AND (t.is_public OR public.is_tournament_member(t.id));

  IF a.id IS NULL THEN 
    RAISE EXCEPTION 'Auction not available'; 
  END IF;

  -- Get current live auction player ID
  SELECT id INTO v_live_player_id 
  FROM public.auction_players 
  WHERE auction_id = a.id AND status = 'LIVE' 
  LIMIT 1;

  RETURN jsonb_build_object(
    'auction', jsonb_build_object(
      'id', a.id,
      'tournament_id', a.tournament_id,
      'status', a.status,
      'state_version', a.state_version
    ),
    'current_player', (
      SELECT jsonb_build_object(
        'auction_player_id', ap.id,
        'base_price', ap.base_price,
        'category_code', ap.category_code,
        'category_label', ap.category_label,
        'category_base_price', ap.category_base_price,
        'attempt_number', ap.attempt_number,
        'auction_order', ap.auction_order,
        'state_version', ap.state_version,
        'player', jsonb_build_object(
          'id', p.id,
          'display_name', p.display_name,
          'photo_path', p.photo_path,
          'primary_position', p.primary_position,
          'secondary_position', p.secondary_position
        )
      )
      FROM public.auction_players ap
      JOIN public.player_profiles p ON p.id = ap.player_id
      WHERE ap.id = v_live_player_id
    ),
    'highest_bid', (
      CASE WHEN v_live_player_id IS NOT NULL THEN (
        SELECT jsonb_build_object(
          'id', b.id,
          'amount', b.amount,
          'team', jsonb_build_object('id', t.id, 'name', t.name, 'short_name', t.short_name, 'logo_path', t.logo_path)
        )
        FROM public.auction_bids b
        JOIN public.teams t ON t.id = b.team_id
        WHERE b.auction_player_id = v_live_player_id
        ORDER BY b.amount DESC, b.created_at, b.id LIMIT 1
      ) ELSE NULL END
    ),
    'recent_bids', COALESCE((
      CASE WHEN v_live_player_id IS NOT NULL THEN (
        SELECT jsonb_agg(x.item ORDER BY x.created_at DESC)
        FROM (
          SELECT b.created_at, jsonb_build_object(
            'id', b.id,
            'amount', b.amount,
            'created_at', b.created_at,
            'team', jsonb_build_object('id', t.id, 'name', t.name, 'short_name', t.short_name, 'logo_path', t.logo_path)
          ) item
          FROM public.auction_bids b
          JOIN public.teams t ON t.id = b.team_id
          WHERE b.auction_player_id = v_live_player_id
          ORDER BY b.created_at DESC LIMIT 20
        ) x
      ) ELSE NULL END
    ), '[]'::jsonb),
    'progress', (
      SELECT jsonb_build_object(
        'waiting', count(*) FILTER (WHERE status = 'WAITING'),
        'sold', count(*) FILTER (WHERE status = 'SOLD'),
        'unsold', count(*) FILTER (WHERE status = 'UNSOLD')
      )
      FROM public.auction_players WHERE auction_id = a.id
    ),
    'last_sequence', a.event_sequence
  );
END;
$function$

;

CREATE OR REPLACE FUNCTION public.platform_player_count()
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT count(*) FROM player_profiles;
$function$;
REVOKE ALL ON FUNCTION public.platform_player_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_player_count() TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
