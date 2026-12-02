/**
 * Centralized configuration for the SamVITya 2026 × GTA VI campaign page.
 */
export const GTA6_CAMPAIGN_CONFIG = {
  /**
   * Confirmed SamVITya event start timestamp: 4th December 2026, 6:00 AM IST.
   */
  eventStartIso: '2026-12-04T06:00:00+05:30' as string | null,

  /**
   * Optional ISO-8601 end timestamp for switching from Live -> Concluded.
   */
  eventEndIso: null as string | null,

  /**
   * Local high-definition continuous trailer video assets under public/gta6/.
   */
  trailer1VideoUrl: '/gta6/Trailer3.mp4',
  trailer2VideoUrl: '/gta6/Trailer2_hd.mp4',

  /**
   * YouTube Music soundtrack playlist for GTA VI & Ticket pages.
   */
  audioPlaylistId: 'OLAK5uy_nS2GuWSkIGQ9rFHpr6fYkGHqyawmAkI6U',
  audioPlaylistUrl:
    'https://music.youtube.com/playlist?list=OLAK5uy_nS2GuWSkIGQ9rFHpr6fYkGHqyawmAkI6U&si=ackQ0ejFyAEOH4zw&drli=1',
  audioPlaylistTrackCount: 61,
  audioTrackLabel: 'SamVITya × GTA VI Playlist',
  eventTracks: [] as string[],
} as const;
