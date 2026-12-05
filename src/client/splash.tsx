import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DailyApiResponse } from '../shared/types.ts';
import { SplashCard } from './components/SplashCard.tsx';
import { fetchDailyPuzzle } from './lib/apiClient.ts';
import { getDevvitUsername, safeOpenGameView } from './lib/devvitEnv.ts';

export const SplashApp = () => {
  const [daily, setDaily] = useState<DailyApiResponse | null>(null);
  const username = getDevvitUsername();

  useEffect(() => {
    void fetchDailyPuzzle()
      .then((res) => setDaily(res))
      .catch(() => {
        // Keep static fallback telemetry if initial fetch fails
      });
  }, []);

  return (
    <SplashCard
      daily={daily}
      username={daily?.username ?? username}
      onPlay={(e) => safeOpenGameView(e.nativeEvent)}
    />
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SplashApp />
  </StrictMode>
);
