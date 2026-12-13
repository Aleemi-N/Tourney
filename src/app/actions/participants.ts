'use server';

import { createClient } from '@/lib/api/server';
import { revalidatePath } from 'next/cache';

function participantActionError(message: string, subject: 'registration' | 'application') {
  const normalized = message.toLowerCase();
  if (normalized.includes('status: rejected')) {
    return `This ${subject} is already rejected.`;
  }
  if (normalized.includes('status: approved') || normalized.includes('already approved')) {
    return `This ${subject} is already approved.`;
  }
  if (normalized.includes('not found')) {
    return `This ${subject} could not be found. It may have changed.`;
  }
  if (normalized.includes('unauthorized')) {
    return 'You no longer have permission to manage this tournament.';
  }
  if (normalized.includes('fee has not been paid')) {
    return 'Mark the registration fee as paid or waived first.';
  }
  if (normalized.includes('maximum team capacity')) {
    return 'All team places are filled. Raise the maximum number of teams in Settings to approve more.';
  }
  return `Unable to update this ${subject}. Please refresh and try again.`;
}

type CorrectionResult = { ok?: boolean; code?: string; status?: string };

function correctionError(result: CorrectionResult | null, action: 'revoke' | 'reopen') {
  switch (result?.code) {
    case 'DOWNSTREAM_ASSIGNMENTS':
      return "This player's approval cannot be changed because they already have tournament assignments.";
    case 'INVALID_STATUS':
      return action === 'revoke'
        ? 'This registration is no longer approved.'
        : 'This registration is no longer rejected.';
    case 'REGISTRATION_NOT_FOUND':
      return 'This registration could not be found. It may have changed.';
    case 'UNAUTHORIZED':
      return 'You no longer have permission to manage this tournament.';
    case 'REASON_TOO_LONG':
      return 'The optional reason must be 1,000 characters or fewer.';
    default:
      return `Unable to ${action} this player decision. Please refresh and try again.`;
  }
}

export async function approvePlayerAction(registrationId: string, classification?: string | null, notes?: string | null) {
  const api = await createClient();
  const { error } = await api.rpc('approve_player_registration', {
    p_registration_id: registrationId,
    p_auction_category: classification || undefined,
    p_notes: notes || undefined
  });

  if (error) {
    return { error: participantActionError(error.message, 'registration') };
  }

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

export async function rejectPlayerAction(registrationId: string, notes?: string | null) {
  const api = await createClient();
  const { error } = await api.rpc('reject_player_registration', {
    p_registration_id: registrationId,
    p_notes: notes || undefined
  });

  if (error) {
    return { error: participantActionError(error.message, 'registration') };
  }

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

export async function revokePlayerApprovalAction(registrationId: string, reason?: string | null) {
  const api = await createClient();
  const { data, error } = await api.rpc('revoke_player_approval', {
    p_registration_id: registrationId,
    p_reason: reason || undefined,
  });

  if (error) return { error: 'Unable to revoke this player decision. Please refresh and try again.' };
  const result = data as CorrectionResult | null;
  if (!result?.ok) return { error: correctionError(result, 'revoke') };

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

export async function reopenPlayerRegistrationAction(registrationId: string, reason?: string | null) {
  const api = await createClient();
  const { data, error } = await api.rpc('reopen_player_registration', {
    p_registration_id: registrationId,
    p_reason: reason || undefined,
  });

  if (error) return { error: 'Unable to reopen this player application. Please refresh and try again.' };
  const result = data as CorrectionResult | null;
  if (!result?.ok) return { error: correctionError(result, 'reopen') };

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

export async function approveTeamOwnerAction(applicationId: string, notes?: string | null) {
  const api = await createClient();
  const { error } = await api.rpc('approve_team_owner_application', {
    p_application_id: applicationId,
    p_notes: notes || undefined
  });

  if (error) {
    return { error: participantActionError(error.message, 'application') };
  }

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

export async function rejectTeamOwnerAction(applicationId: string, notes?: string | null) {
  const api = await createClient();
  const { error } = await api.rpc('reject_team_owner_application', {
    p_application_id: applicationId,
    p_notes: notes || undefined
  });

  if (error) {
    return { error: participantActionError(error.message, 'application') };
  }

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

// ─── Players from an earlier tournament ─────────────────────────────────────────

const IMPORT_ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'You need to be an organizer of both tournaments.',
  SAME_TOURNAMENT: 'Choose a different tournament to import from.',
  TOURNAMENT_NOT_OPEN: 'Players and teams can be added only while the league is open, in preparation or live.',
};

/** Adds the chosen approved players of `sourceId` to `targetId` as Pending; returns how many were added and skipped. */
export async function importPlayersAction(targetId: string, sourceId: string, playerIds: string[]) {
  const api = await createClient();
  const { data, error } = await api.rpc('import_players_from_tournament', { p_target: targetId, p_source: sourceId, p_player_ids: playerIds });
  if (error) return { error: 'Unable to import players. Please try again.' };
  const result = data as { ok: boolean; code?: string; added?: number; skipped?: number } | null;
  if (!result?.ok) return { error: IMPORT_ERRORS[result?.code ?? ''] ?? 'Unable to import players. Please try again.' };
  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { added: result.added ?? 0, skipped: result.skipped ?? 0 };
}

/** Adds the chosen teams of `sourceId` to `targetId` as Pending owner applications (same owner and team profile). */
export async function importTeamsAction(targetId: string, sourceId: string, teamIds: string[]) {
  const api = await createClient();
  const { data, error } = await api.rpc('import_teams_from_tournament', { p_target: targetId, p_source: sourceId, p_team_ids: teamIds });
  if (error) return { error: 'Unable to import teams. Please try again.' };
  const result = data as { ok: boolean; code?: string; added?: number; skipped?: number } | null;
  if (!result?.ok) return { error: IMPORT_ERRORS[result?.code ?? ''] ?? 'Unable to import teams. Please try again.' };
  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { added: result.added ?? 0, skipped: result.skipped ?? 0 };
}

// ─── Manual player registration (organizer adds a player directly) ─────────────

export interface ManualRegisterPayload {
  tournamentId: string;
  displayName: string;
  phone: string;
  photoPath?: string;
  email?: string;
  primaryPosition?: string;
  secondaryPosition?: string;
  jerseyName?: string;
  jerseyNumber?: number | null;
  jerseySize?: string;
  heightCm?: number | null;
  place?: string;
  notes?: string;
}

const MANUAL_REG_ERRORS: Record<string, string> = {
  UNAUTHORIZED:         'You no longer have permission to manage this tournament.',
  TOURNAMENT_NOT_OPEN:  'This tournament is not currently open for registration.',
  NAME_REQUIRED:        'Player name is required.',
  PHONE_REQUIRED:       'Phone number is required.',
};

export async function manualRegisterPlayerAction(payload: ManualRegisterPayload) {
  const api = await createClient();
  const { data, error } = await api.rpc('organizer_register_player', {
    p_tournament_id:      payload.tournamentId,
    p_display_name:       payload.displayName,
    p_phone:              payload.phone,
    p_photo_path:         payload.photoPath          || null,
    p_email:              payload.email              || null,
    p_primary_position:   payload.primaryPosition    || null,
    p_secondary_position: payload.secondaryPosition  || null,
    p_jersey_name:        payload.jerseyName         || null,
    p_jersey_number:      payload.jerseyNumber       ?? null,
    p_jersey_size:        payload.jerseySize         || null,
    p_height_cm:          payload.heightCm           ?? null,
    p_place:              payload.place              || null,
    p_notes:              payload.notes              || null,
  });

  if (error) {
    // Database text never reaches the screen (project rule); known refusals get their own message.
    if (error.message?.includes('jersey_size')) return { error: 'Choose a jersey size from the list.' };
    if (error.message?.includes('_position_check')) return { error: 'Choose a position from the list.' };
    if (error.code === '23514' || error.code === '22P02') return { error: 'One of the details is not valid. Check the jersey number, size and height.' };
    return { error: 'Unable to add player. Please try again.' };
  }

  const result = data as { ok: boolean; code?: string } | null;
  if (!result?.ok) {
    return { error: MANUAL_REG_ERRORS[result?.code ?? ''] ?? 'Unable to add player. Please try again.' };
  }

  revalidatePath('/organizer/tournaments/[id]/participants', 'page');
  return { success: true };
}

