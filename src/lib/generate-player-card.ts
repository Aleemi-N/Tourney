import JSZip from 'jszip';
import { resolvePublicStorageUrl, type PublicStorageClient } from '@/lib/api/storage-url';
import { formatVolleyballPosition } from '@/lib/volleyball-positions';

export interface PlayerCardData {
  id?: string;
  display_name: string;
  photo_path?: string | null;
  primary_position?: string | null;
  secondary_position?: string | null;
  place?: string | null;
  height_cm?: number | null;
  phone?: string | null;
  date_of_birth?: string | null;
  playing_history?: string | null;
  jersey_name?: string | null;
  jersey_number?: string | null;
  jersey_size?: string | null;
  category_code?: string | null;
  base_price?: number | null;
  status?: string | null;
  auction_price_category_id?: string | null;
  attempt_number?: number;
  highestBidAmount?: number | null;
  highestBidTeamName?: string | null;
  currentlyBiddingTeamName?: string | null;
  bidCount?: number;
  tournamentName?: string | null;
  /** Number in the auction queue, shown as #07. */
  auctionNumber?: number | null;
}

type CardProfile = Partial<PlayerCardData> & { id?: string };

/** A registration row with its profile joined (object or one-element array), or a bare profile. */
export type CardSourcePlayer = CardProfile & {
  tournament_id?: string;
  player_profiles?: CardProfile | CardProfile[] | null;
  profile?: CardProfile | null;
};

export type CardAuctionCategory = { id: string; code?: string | null; base_price?: number | null };

function cardProfile(raw: CardSourcePlayer): CardProfile {
  const joined = Array.isArray(raw.player_profiles) ? raw.player_profiles[0] : raw.player_profiles;
  return joined || raw.profile || raw;
}

const GOLD = '#e5a93c';
const INK = '#0b0d14';
const W = 1080;
const H = 1350;
const PHOTO_H = 940;

function money(n: number) {
  return `₹${Number(n).toLocaleString('en-IN')}`;
}

/** Largest font size (down to min) at which text fits maxWidth. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: string, max: number, min: number, maxWidth: number) {
  let size = max;
  for (; size > min; size -= 2) {
    ctx.font = `${weight} ${size}px sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  ctx.font = `${weight} ${size}px sans-serif`;
  return size;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new window.Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  return img.decode().then(() => img);
}

/** Draws img to fill the box without stretching (like CSS object-fit: cover), keeping faces near the top. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = Math.max(0, (img.naturalHeight - sh) * 0.2);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Player auction card: a 1080×1350 portrait poster (fits WhatsApp/Instagram).
 * Never shows the phone number: these cards get shared publicly.
 */
export async function generatePlayerCardCanvas(
  player: PlayerCardData,
  api: PublicStorageClient
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);

  // ── Photo (top), faded into the background ────────────────────────────────
  const photoUrl = player.photo_path ? resolvePublicStorageUrl(api, 'avatars', player.photo_path) : null;
  let drewPhoto = false;
  if (photoUrl) {
    try {
      drawCover(ctx, await loadImage(photoUrl), 0, 0, W, PHOTO_H);
      drewPhoto = true;
    } catch {
      // fall through to the initial
    }
  }
  if (!drewPhoto) {
    const g = ctx.createRadialGradient(W / 2, 380, 40, W / 2, 380, 620);
    g.addColorStop(0, '#2a2312');
    g.addColorStop(1, INK);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, PHOTO_H);
    ctx.fillStyle = 'rgba(229,169,60,0.85)';
    ctx.font = '900 300px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(player.display_name.trim().charAt(0).toUpperCase() || 'P', W / 2, 500);
  }
  const fade = ctx.createLinearGradient(0, 480, 0, PHOTO_H);
  fade.addColorStop(0, 'rgba(11,13,20,0)');
  fade.addColorStop(0.65, 'rgba(11,13,20,0.85)');
  fade.addColorStop(1, INK);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 480, W, PHOTO_H - 480);
  const topShade = ctx.createLinearGradient(0, 0, 0, 200);
  topShade.addColorStop(0, 'rgba(11,13,20,0.75)');
  topShade.addColorStop(1, 'rgba(11,13,20,0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, W, 200);

  // ── Header: tournament + auction number ──────────────────────────────────
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = '800 22px sans-serif';
  ctx.fillText('PLAYER AUCTION', 64, 86);
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, (player.tournamentName || 'Volleyball League').toUpperCase(), '900', 34, 20, 700);
  ctx.fillText((player.tournamentName || 'Volleyball League').toUpperCase(), 64, 128);

  if (player.auctionNumber) {
    const label = `#${String(player.auctionNumber).padStart(2, '0')}`;
    ctx.font = '900 54px sans-serif';
    const bw = ctx.measureText(label).width + 48;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.roundRect(W - 64 - bw, 58, bw, 84, 20);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.fillText(label, W - 64 - bw / 2, 120);
  }

  // ── Name + positions ─────────────────────────────────────────────────────
  const name = player.display_name.toUpperCase();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  const nameY = 910;
  const words = name.split(/\s+/);
  ctx.font = '900 96px sans-serif';
  if (ctx.measureText(name).width > 952 && words.length > 1) {
    const half = Math.ceil(words.length / 2);
    const [a, b] = [words.slice(0, half).join(' '), words.slice(half).join(' ')];
    const size = Math.min(fitFont(ctx, a, '900', 88, 44, 952), fitFont(ctx, b, '900', 88, 44, 952));
    ctx.font = `900 ${size}px sans-serif`;
    ctx.fillText(a, 64, nameY - size);
    ctx.fillText(b, 64, nameY);
  } else {
    fitFont(ctx, name, '900', 96, 44, 952);
    ctx.fillText(name, 64, nameY);
  }

  const positions = [player.primary_position, player.secondary_position]
    .filter((p): p is string => !!p)
    .map((p) => formatVolleyballPosition(p).toUpperCase())
    .filter((p, i, all) => all.indexOf(p) === i);
  let chipX = 64;
  ctx.font = '800 26px sans-serif';
  positions.forEach((label, i) => {
    const cw = ctx.measureText(label).width + 44;
    ctx.fillStyle = i === 0 ? GOLD : 'rgba(255,255,255,0.08)';
    ctx.strokeStyle = i === 0 ? GOLD : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(chipX, 942, cw, 54, 27);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = i === 0 ? INK : '#ffffff';
    ctx.fillText(label, chipX + 22, 978);
    chipX += cw + 14;
  });

  // ── Stats panel ──────────────────────────────────────────────────────────
  const stats: { label: string; value: string; gold?: boolean }[] = [];
  if (player.category_code) stats.push({ label: 'CATEGORY', value: player.category_code, gold: true });
  if (player.base_price != null) stats.push({ label: 'BASE PRICE', value: money(player.base_price) });
  if (player.place) stats.push({ label: 'PLACE', value: player.place });
  else if (player.height_cm) stats.push({ label: 'HEIGHT', value: `${player.height_cm} cm` });
  else if (player.jersey_number) stats.push({ label: 'JERSEY', value: `#${player.jersey_number}` });

  const panelY = 1040;
  const panelH = 170;
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.strokeStyle = 'rgba(229,169,60,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(64, panelY, W - 128, panelH, 28);
  ctx.fill();
  ctx.stroke();

  if (stats.length) {
    const colW = (W - 128) / stats.length;
    stats.forEach((st, i) => {
      const cx = 64 + colW * i + colW / 2;
      if (i > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(64 + colW * i, panelY + 32);
        ctx.lineTo(64 + colW * i, panelY + panelH - 32);
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '800 22px sans-serif';
      ctx.fillText(st.label, cx, panelY + 60);
      ctx.fillStyle = st.gold ? GOLD : '#ffffff';
      fitFont(ctx, st.value, '900', 56, 26, colW - 40);
      ctx.fillText(st.value, cx, panelY + 128);
    });
  }

  // Live bid, only when the card is made during the auction.
  if (player.highestBidAmount) {
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = '900 30px sans-serif';
    const who = player.highestBidTeamName ? `  ·  ${player.highestBidTeamName.toUpperCase()}` : '';
    ctx.fillText(`CURRENT BID ${money(player.highestBidAmount)}${who}`, W / 2, 1262);
  }

  // ── Footer + frame ───────────────────────────────────────────────────────
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.font = '700 20px sans-serif';
  if (player.id) ctx.fillText(`ID  VCA-${player.id.substring(0, 8).toUpperCase()}`, 64, 1306);
  ctx.textAlign = 'right';
  ctx.fillText('tourny.appfyniti.com', W - 64, 1306);

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(18, 18, W - 36, H - 36, 40);
  ctx.stroke();

  return canvas;
}

/**
 * Downloads a single player card as a PNG file matching the exact card design.
 */
export async function downloadSinglePlayerCardPNG(
  player: PlayerCardData,
  api: PublicStorageClient
): Promise<void> {
  const canvas = await generatePlayerCardCanvas(player, api);
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeName = player.display_name.toLowerCase().replace(/[^a-z0-9]/g, '_');
  link.download = `player_auction_card_${safeName}.png`;
  link.href = dataUrl;
  link.click();
}

/**
 * Downloads ALL player auction cards as a single bundled ZIP file.
 */
export async function downloadAllPlayerCardsZip(
  players: CardSourcePlayer[],
  auctionCategories: CardAuctionCategory[],
  api: PublicStorageClient,
  onProgress?: (current: number, total: number) => void,
  auctionOrderMap?: Record<string, number>,
  tournamentName?: string | null
): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder('player_auction_cards');

  for (let i = 0; i < players.length; i++) {
    const rawPlayer = players[i];
    const profile = cardProfile(rawPlayer);
    const assignedCat = auctionCategories.find(
      (c) => c.id === rawPlayer.auction_price_category_id
    );

    const cardData: PlayerCardData = {
      id: profile.id || rawPlayer.id,
      display_name: profile.display_name || rawPlayer.display_name || `Player ${i + 1}`,
      photo_path: profile.photo_path || rawPlayer.photo_path,
      primary_position: profile.primary_position || rawPlayer.primary_position,
      secondary_position: profile.secondary_position || rawPlayer.secondary_position,
      place: profile.place || rawPlayer.place,
      height_cm: profile.height_cm || rawPlayer.height_cm,
      jersey_name: profile.jersey_name || rawPlayer.jersey_name,
      jersey_number: profile.jersey_number || rawPlayer.jersey_number,
      jersey_size: profile.jersey_size || rawPlayer.jersey_size,
      category_code: assignedCat?.code || rawPlayer.category_code || null,
      base_price: assignedCat?.base_price || rawPlayer.base_price || null,
      tournamentName,
    };
    const id = cardData.id;
    cardData.auctionNumber = auctionOrderMap && id ? auctionOrderMap[id] ?? null : null;

    if (onProgress) {
      onProgress(i + 1, players.length);
    }

    try {
      const canvas = await generatePlayerCardCanvas(cardData, api);
      const dataUrl = canvas.toDataURL('image/png');
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');

      const pos = cardData.primary_position ? formatVolleyballPosition(cardData.primary_position).replace(/[^a-zA-Z0-9]/g, '') : 'Player';
      const cat = cardData.category_code ? `Cat_${cardData.category_code}` : 'Unclassified';
      const safeName = cardData.display_name.replace(/[^a-zA-Z0-9_-]/g, '_');
      const orderNum = auctionOrderMap && cardData.id && auctionOrderMap[cardData.id] ? auctionOrderMap[cardData.id] : (i + 1);
      const indexStr = String(orderNum).padStart(2, '0');
      const fileName = `${indexStr}_${safeName}_${pos}_${cat}.png`;

      folder?.file(fileName, base64Data, { base64: true });
    } catch (err) {
      console.error(`Failed to generate card for player ${cardData.display_name}:`, err);
    }
  }

  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = `all_player_auction_cards_${Date.now()}.zip`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Downloads all player photos as a single ZIP file.
 * Players without a photo_path are skipped silently.
 */
export async function downloadAllPlayerPhotosZip(
  players: CardSourcePlayer[],
  api: PublicStorageClient,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder('player_photos');

  let downloaded = 0;
  const total = players.length;

  for (let i = 0; i < players.length; i++) {
    const rawPlayer = players[i];

    const profile = cardProfile(rawPlayer);

    const photoPath: string | null | undefined =
      profile?.photo_path ?? rawPlayer.photo_path ?? null;
    const displayName: string =
      profile?.display_name ?? rawPlayer.display_name ?? `Player_${i + 1}`;

    if (onProgress) onProgress(i + 1, total);

    if (!photoPath) continue;

    try {
      const photoUrl = resolvePublicStorageUrl(api, 'avatars', photoPath);
      if (!photoUrl) continue;

      const res = await fetch(photoUrl);
      if (!res.ok) continue;

      const blob = await res.blob();
      const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      const safeName = displayName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const indexStr = String(i + 1).padStart(2, '0');
      const fileName = `${indexStr}_${safeName}_photo.${ext}`;

      const arrayBuffer = await blob.arrayBuffer();
      folder?.file(fileName, arrayBuffer);
      downloaded++;
    } catch {
      // skip failed individual photo
    }
  }

  if (downloaded === 0) {
    throw new Error('No photos available to download.');
  }

  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = `player_photos_${Date.now()}.zip`;
  link.click();
  URL.revokeObjectURL(url);
}
