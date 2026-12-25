'use client';

import { useState, type KeyboardEvent } from 'react';
import type {
  BallMessage,
  LeaderboardEntry,
  MatchDetail,
  PublicChatMessage,
} from '@/lib/types';
import { BallFeed } from './BallFeed';
import {
  AskPreviewPanel,
  ChatPreviewPanel,
  PredictPreviewPanel,
} from './PanelPreviews';
import { Scoreboard } from './Scoreboard';

type MobileTab = 'feed' | 'predict' | 'chat' | 'ask';
type SideTab = 'predict' | 'chat' | 'ask';

const MOBILE_TABS: ReadonlyArray<{ id: MobileTab; label: string }> = [
  { id: 'feed', label: 'Feed' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

const SIDE_TABS: ReadonlyArray<{ id: SideTab; label: string }> = [
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

interface MatchCentreProps {
  match: MatchDetail;
  balls: readonly BallMessage[];
  leaderboard: readonly LeaderboardEntry[];
  chatMessages: readonly PublicChatMessage[];
}

export function MatchCentre({
  match,
  balls,
  leaderboard,
  chatMessages,
}: MatchCentreProps) {
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [sideTab, setSideTab] = useState<SideTab>('predict');

  function handleTabKeyDown<T extends string>(
    e: KeyboardEvent<HTMLButtonElement>,
    tabs: ReadonlyArray<{ id: T; label: string }>,
    current: T,
    setTab: (next: T) => void,
    idPrefix: string,
  ): void {
    const idx = tabs.findIndex((t) => t.id === current);
    if (idx === -1) return;

    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') nextIdx = 0;
    if (e.key === 'End') nextIdx = tabs.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const target = tabs[nextIdx];
      if (target) {
        setTab(target.id);
        document.getElementById(`${idPrefix}-${target.id}`)?.focus();
      }
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sticky header: compact scoreboard + mobile tab bar */}
      <div className="sticky top-0 z-30 bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-6xl">
          <Scoreboard
            match={match}
            ballsNewestFirst={balls}
            status="sample"
            isSample
          />

          <nav
            aria-label="Match sections"
            className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:hidden"
          >
            <div role="tablist" className="grid grid-cols-4">
              {MOBILE_TABS.map((tab) => {
                const selected = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`mobile-tab-${tab.id}`}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-controls={`mobile-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setMobileTab(tab.id)}
                    onKeyDown={(e) =>
                      handleTabKeyDown(
                        e,
                        MOBILE_TABS,
                        mobileTab,
                        setMobileTab,
                        'mobile-tab',
                      )
                    }
                    className={`border-b-2 py-2.5 text-center text-xs font-bold tracking-wide transition ${
                      selected
                        ? 'border-[var(--accent)] text-[var(--text-primary)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </div>

      {/* Main layout: single column on 360px mobile, two columns on desktop */}
      <main className="mx-auto max-w-6xl px-3 py-3 sm:px-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:py-5">
        {/* Left column (Desktop): Feed always visible; on mobile only when Feed tab selected */}
        <div
          id="mobile-panel-feed"
          role="tabpanel"
          aria-labelledby="mobile-tab-feed"
          className={`${mobileTab === 'feed' ? 'block' : 'hidden'} lg:col-span-7 lg:block`}
        >
          <BallFeed balls={balls} />
        </div>

        {/* Mobile panels for Predict / Chat / Ask */}
        {mobileTab !== 'feed' && (
          <div
            id={`mobile-panel-${mobileTab}`}
            role="tabpanel"
            aria-labelledby={`mobile-tab-${mobileTab}`}
            className="lg:hidden"
          >
            {mobileTab === 'predict' && (
              <PredictPreviewPanel
                openOver={match.openOver}
                leaderboard={leaderboard}
              />
            )}
            {mobileTab === 'chat' && (
              <ChatPreviewPanel messages={chatMessages} />
            )}
            {mobileTab === 'ask' && <AskPreviewPanel />}
          </div>
        )}

        {/* Right column (Desktop): Predict | Chat | Ask panel */}
        <aside
          aria-label="Interactive match panels"
          className="hidden lg:col-span-5 lg:block"
        >
          <div className="sticky top-[168px] space-y-3">
            <div
              role="tablist"
              aria-label="Side panel tabs"
              className="grid grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
            >
              {SIDE_TABS.map((tab) => {
                const selected = sideTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`side-tab-${tab.id}`}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-controls={`side-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setSideTab(tab.id)}
                    onKeyDown={(e) =>
                      handleTabKeyDown(
                        e,
                        SIDE_TABS,
                        sideTab,
                        setSideTab,
                        'side-tab',
                      )
                    }
                    className={`rounded-lg py-2 text-xs font-bold transition ${
                      selected
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] ring-1 ring-[var(--accent)]/60'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              id={`side-panel-${sideTab}`}
              role="tabpanel"
              aria-labelledby={`side-tab-${sideTab}`}
            >
              {sideTab === 'predict' && (
                <PredictPreviewPanel
                  openOver={match.openOver}
                  leaderboard={leaderboard}
                />
              )}
              {sideTab === 'chat' && (
                <ChatPreviewPanel messages={chatMessages} />
              )}
              {sideTab === 'ask' && <AskPreviewPanel />}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
