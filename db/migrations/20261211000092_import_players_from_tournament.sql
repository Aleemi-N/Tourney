-- 0092_import_players_from_tournament.sql
-- Organizers can bring players from one of their earlier tournaments into a new one. The players' existing profiles
-- are reused (no duplicates) and each gets a PENDING registration, so the organizer still chooses the auction route
-- and approves as usual. Players already in the new tournament are skipped.

CREATE FUNCTION public.import_players_from_tournament(p_target uuid, p_source uuid, p_player_ids uuid[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_added int;
  v_asked int;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_tournament_organizer(p_target) OR NOT public.is_tournament_organizer(p_source) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;
  IF p_target = p_source THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SAME_TOURNAMENT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM tournaments WHERE id = p_target AND status IN ('REGISTRATION', 'PREPARATION', 'LIVE')) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOURNAMENT_NOT_OPEN');
  END IF;

  SELECT count(*) INTO v_asked FROM player_tournament_registrations r
  WHERE r.tournament_id = p_source AND r.status = 'APPROVED' AND (p_player_ids IS NULL OR r.player_id = ANY (p_player_ids));

  INSERT INTO player_tournament_registrations (tournament_id, player_id, status, review_notes)
  SELECT p_target, r.player_id, 'PENDING', 'Added from ' || (SELECT name FROM tournaments WHERE id = p_source)
  FROM player_tournament_registrations r
  WHERE r.tournament_id = p_source AND r.status = 'APPROVED' AND (p_player_ids IS NULL OR r.player_id = ANY (p_player_ids))
  ON CONFLICT (tournament_id, player_id) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;

  INSERT INTO audit_logs (tournament_id, user_id, action, entity_type, entity_id, after_json)
  VALUES (p_target, auth.uid(), 'PLAYERS_IMPORTED', 'tournaments', p_source, jsonb_build_object('source', p_source, 'added', v_added, 'asked', v_asked));

  RETURN jsonb_build_object('ok', true, 'added', v_added, 'skipped', v_asked - v_added);
END;
$$;
REVOKE ALL ON FUNCTION public.import_players_from_tournament(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_players_from_tournament(uuid, uuid, uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
