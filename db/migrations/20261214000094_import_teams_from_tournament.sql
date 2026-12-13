-- 0094_import_teams_from_tournament.sql
-- Organizers can bring teams from one of their earlier tournaments into a new one. Each team comes in as a PENDING
-- owner application for the same owner, with the same saved team profile (name, logo, colours), so the organizer
-- still settles the fee and approves as usual. Teams whose owner already applied here, or teams without an owner,
-- are skipped.

CREATE FUNCTION public.import_teams_from_tournament(p_target uuid, p_source uuid, p_team_ids uuid[] DEFAULT NULL)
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
  IF NOT EXISTS (SELECT 1 FROM tournaments WHERE id = p_target AND format = 'LEAGUE' AND status IN ('REGISTRATION', 'PREPARATION', 'LIVE')) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOURNAMENT_NOT_OPEN');
  END IF;

  SELECT count(*) INTO v_asked FROM teams t
  WHERE t.tournament_id = p_source AND t.status = 'ACTIVE' AND (p_team_ids IS NULL OR t.id = ANY (p_team_ids));

  INSERT INTO team_owner_applications (tournament_id, user_id, proposed_team_name, team_short_name, logo_path, place,
                                       phone, email, primary_color, secondary_color, team_profile_id, status, review_notes)
  SELECT p_target, o.user_id, t.name, t.short_name, t.logo_path, t.place,
         a.phone, a.email, lower(t.primary_color), lower(t.secondary_color), t.team_profile_id, 'PENDING',
         'Added from ' || (SELECT name FROM tournaments WHERE id = p_source)
  FROM teams t
  JOIN LATERAL (SELECT user_id FROM team_owners WHERE team_id = t.id ORDER BY is_primary DESC, created_at LIMIT 1) o ON true
  LEFT JOIN team_owner_applications a ON a.tournament_id = p_source AND a.user_id = o.user_id
  WHERE t.tournament_id = p_source AND t.status = 'ACTIVE' AND (p_team_ids IS NULL OR t.id = ANY (p_team_ids))
    AND NOT EXISTS (SELECT 1 FROM teams x WHERE x.tournament_id = p_target AND x.team_profile_id = t.team_profile_id)
  ON CONFLICT (tournament_id, user_id) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;

  INSERT INTO audit_logs (tournament_id, user_id, action, entity_type, entity_id, after_json)
  VALUES (p_target, auth.uid(), 'TEAMS_IMPORTED', 'tournaments', p_source, jsonb_build_object('source', p_source, 'added', v_added, 'asked', v_asked));

  RETURN jsonb_build_object('ok', true, 'added', v_added, 'skipped', v_asked - v_added);
END;
$$;
REVOKE ALL ON FUNCTION public.import_teams_from_tournament(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_teams_from_tournament(uuid, uuid, uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
