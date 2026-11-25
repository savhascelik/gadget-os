import { useEffect, useRef } from 'react';
import { redeemJudgeInvite } from '../api/authMeClient';
import type { SessionState } from '../api/types';

export const VIP_JUDGE_ACTIVATED_BANNER =
  'VIP Judge Workspace Activated — 1,000 Bonus Credits & Carbon Ultra Architect Unlocked';

export function useJudgeInviteAutoLogin(params: {
  initialSearch?: string;
  onActivated: (session: SessionState, bannerMessage: string) => void;
  onError?: (errorMessage: string) => void;
}): void {
  const { initialSearch, onActivated, onError } = params;
  const redeemedRef = useRef(false);

  useEffect(() => {
    if (redeemedRef.current) return;

    const rawSearch =
      initialSearch !== undefined
        ? initialSearch
        : typeof window !== 'undefined'
          ? window.location.search
          : '';

    if (!rawSearch) return;
    const searchParams = new URLSearchParams(rawSearch);
    const judgeCode = searchParams.get('judge')?.trim();
    if (!judgeCode) return;

    redeemedRef.current = true;

    // Immediately strip ?judge=... from browser URL to prevent secret leakage in screenshots or screen shares
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const cleanParams = new URLSearchParams(window.location.search);
      cleanParams.delete('judge');
      const remaining = cleanParams.toString();
      const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash || ''}`;
      window.history.replaceState({}, '', nextUrl);
    }

    void redeemJudgeInvite(judgeCode)
      .then((nextSession) => {
        const bonus = (nextSession.wallet?.bonusCredits ?? 1000).toLocaleString('en-US');
        onActivated(
          nextSession,
          `VIP Judge Workspace Activated — ${bonus} Bonus Credits & Carbon Ultra Architect Unlocked`
        );
      })
      .catch((err) => {
        onError?.(
          err instanceof Error ? err.message : 'Judge invite code could not be redeemed.'
        );
      });
  }, [initialSearch, onActivated, onError]);
}
