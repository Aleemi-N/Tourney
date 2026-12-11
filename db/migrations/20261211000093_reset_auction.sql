-- 20261211000093_reset_auction.sql
-- Organizer can throw away an unfinished auction and go back to "Prepare Auction":
-- bids, sales and purse history are deleted, bought players leave their teams,
-- every purse is full again. Players' approvals and categories stay as they are.
-- A COMPLETED auction can't be reset (squads may already be playing matches).

CREATE OR REPLACE FUNCTION public.reset_auction(p_auction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE a public.auctions%ROWTYPE; v_sales integer; v_bids integer;
BEGIN
  SELECT * INTO a FROM public.auctions WHERE id = p_auction_id FOR UPDATE;
  IF a.id IS NULL OR NOT public.is_tournament_organizer(a.tournament_id) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a.tournament_id::text, 25));
  IF a.status = 'COMPLETED' THEN RAISE EXCEPTION 'A completed auction cannot be reset'; END IF;

  SELECT count(*) INTO v_sales FROM public.auction_sales s JOIN public.auction_players ap ON ap.id = s.auction_player_id WHERE ap.auction_id = p_auction_id;
  SELECT count(*) INTO v_bids FROM public.auction_bids WHERE auction_id = p_auction_id;

  DELETE FROM public.purse_transactions WHERE wallet_id IN (SELECT id FROM public.auction_team_wallets WHERE auction_id = p_auction_id);
  DELETE FROM public.auction_sales WHERE auction_player_id IN (SELECT id FROM public.auction_players WHERE auction_id = p_auction_id);
  DELETE FROM public.team_players WHERE tournament_id = a.tournament_id AND acquisition_type = 'AUCTION';
  -- Wallets, queue, bids, request keys and public events go with the auction row (ON DELETE CASCADE).
  DELETE FROM public.auctions WHERE id = p_auction_id;

  INSERT INTO public.audit_logs(tournament_id, user_id, action, entity_type, entity_id, after_json)
  VALUES (a.tournament_id, auth.uid(), 'AUCTION_RESET', 'auctions', p_auction_id,
          jsonb_build_object('previous_status', a.status, 'sales_removed', v_sales, 'bids_removed', v_bids));

  RETURN jsonb_build_object('ok', true, 'sales_removed', v_sales, 'bids_removed', v_bids);
END;
$$;

REVOKE ALL ON FUNCTION public.reset_auction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_auction(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
