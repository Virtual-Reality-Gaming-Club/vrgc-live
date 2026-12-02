import { useCallback, useEffect, useRef, useState } from 'react';
import { VrgcMemberPass } from '@/types/samvitya';
import {
  BakedMemberPassAssets,
  bakeMemberPassAssets,
} from '@/utils/vrgcMemberPass';

function revokeAssetUrls(assets: BakedMemberPassAssets | null) {
  if (!assets) return;
  if (assets.frontUrl.startsWith('blob:')) URL.revokeObjectURL(assets.frontUrl);
  if (assets.backUrl.startsWith('blob:')) URL.revokeObjectURL(assets.backUrl);
}

/**
 * Pre-generates Front & Back composite PNGs once upon member verification,
 * keeping the ticket hidden until the user explicitly clicks "Show Ticket"
 * so entrance/flip animations run strictly on pre-decoded GPU-ready PNGs.
 */
export function useMemberPassReveal(member: VrgcMemberPass | null) {
  const [bakedAssets, setBakedAssets] = useState<BakedMemberPassAssets | null>(null);
  const [isBaking, setIsBaking] = useState(false);
  const [ticketVisible, setTicketVisible] = useState(false);
  const [awaitingReveal, setAwaitingReveal] = useState(false);
  const pendingRevealRef = useRef(false);

  useEffect(() => {
    setTicketVisible(false);
    setAwaitingReveal(false);
    pendingRevealRef.current = false;

    if (!member) {
      setIsBaking(false);
      setBakedAssets((prev) => {
        revokeAssetUrls(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let created: BakedMemberPassAssets | null = null;
    setIsBaking(true);

    bakeMemberPassAssets(member)
      .then((assets) => {
        if (cancelled) {
          revokeAssetUrls(assets);
          return;
        }
        created = assets;
        setBakedAssets((prev) => {
          revokeAssetUrls(prev);
          return assets;
        });
        setIsBaking(false);
        if (pendingRevealRef.current) {
          pendingRevealRef.current = false;
          setAwaitingReveal(false);
          setTicketVisible(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsBaking(false);
          if (pendingRevealRef.current) {
            pendingRevealRef.current = false;
            setAwaitingReveal(false);
            setTicketVisible(true);
          }
        }
      });

    return () => {
      cancelled = true;
      if (created) {
        revokeAssetUrls(created);
      }
    };
  }, [member]);

  const showTicket = useCallback(() => {
    if (!member) return;
    if (bakedAssets || !isBaking) {
      setTicketVisible(true);
      return;
    }
    pendingRevealRef.current = true;
    setAwaitingReveal(true);
  }, [member, bakedAssets, isBaking]);

  const hideTicket = useCallback(() => {
    pendingRevealRef.current = false;
    setAwaitingReveal(false);
    setTicketVisible(false);
  }, []);

  return {
    bakedAssets,
    awaitingReveal,
    ticketVisible,
    showTicket,
    hideTicket,
  };
}
