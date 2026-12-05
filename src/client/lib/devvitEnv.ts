import { context, navigateTo, requestExpandedMode, showToast } from '@devvit/web/client';

type DevvitGlobal = {
  devvit?: {
    entrypoints?: Record<string, string>;
    context?: unknown;
  };
};

export const isDevvitRuntime = (): boolean => {
  const g = globalThis as unknown as DevvitGlobal;
  return typeof g.devvit !== 'undefined' && g.devvit !== null;
};

export const getDevvitUsername = (): string => {
  if (!isDevvitRuntime()) return 'guest_optician';
  return context?.username ?? 'anonymous';
};

export const safeShowToast = (
  text: string,
  appearance: 'neutral' | 'success' = 'neutral',
  localToast?: (msg: string) => void
): void => {
  if (isDevvitRuntime()) {
    try {
      showToast({ text, appearance });
      return;
    } catch {
      // Fallback to local toast
    }
  }
  if (localToast) {
    localToast(text);
  }
};

export const safeNavigateTo = (url: string): void => {
  if (isDevvitRuntime()) {
    try {
      navigateTo(url);
      return;
    } catch {
      // Fallback to window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
};

export const safeOpenGameView = (
  event: MouseEvent,
  onFallbackOpen?: () => void
): void => {
  if (isDevvitRuntime()) {
    try {
      requestExpandedMode(event, 'game');
      return;
    } catch {
      // Fall through to standalone navigation
    }
  }
  if (onFallbackOpen) {
    onFallbackOpen();
  } else {
    window.location.href = './game.html';
  }
};
