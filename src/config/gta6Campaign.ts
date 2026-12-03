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
  audioPlaylistId: 'PLDsRtKWVCw_k',
  audioPlaylistUrl:
    'https://music.youtube.com/playlist?list=PLDsRtKWVCw_k&si=qqsN8J40Ot97FqLT&drli=1',
  audioPlaylistTrackCount: 14,
  audioTrackLabel: 'SamVITya × GTA VI Playlist',
  eventTracks: [] as string[],

  /**
   * Google Form registration redirect for GTA VI event passes.
   */
  registrationFormUrl: 'https://forms.gle/tgfzrw9JMdk5XfNa9',
} as const;
