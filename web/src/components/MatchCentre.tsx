'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { fetchDemoMatch } from '@/lib/api';
import {
  attachCommentaryToMap,
  buildLiveAnnouncement,
  computeInitialSince,
  mergeBallIntoMap,
  toBallsNewestFirst,
} from '@/lib/ballStore';
import { SAMPLE_CHAT, SAMPLE_LEADERBOARD } from '@/lib/sampleData';
import type { BallMessage, ConnectionStatus, MatchDetail } from '@/lib/types';
import { connectMatchSocket } from '@/lib/ws';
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

const SCROLL_LOCK_THRESHOLD_PX = 80;
const SCROLL_TOP_RESET_PX = 24;

export function MatchCentre() {
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [sideTab, setSideTab] = useState<SideTab>('predict');
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [ballsBySeq, setBallsBySeq] = useState<Map<number, BallMessage>>(
    () => new Map(),
  );
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('connecting');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [frozenCutoffSeq, setFrozenCutoffSeq] = useState<number | null>(null);
  const [pendingNewCount, setPendingNewCount] = useState(0);
  const [retryCounter, setRetryCounter] = useState(0);

  const highestSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const frozenCutoffRef = useRef<number | null>(null);
  const lastOverMarkerRef = useRef<{ innings: number; over: number } | null>(
    null,
  );

  const refreshMatchState = useCallback(async () => {
    try {
      const updated = await fetchDemoMatch();
      setMatch(updated);
    } catch {
      // Silent background refresh failure; live balls keep flowing.
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let socketController: { close: () => void } | null = null;
    let active = true;

    async function init() {
      setIsLoading(true);
      setLoadError(null);
      setConnectionStatus('connecting');

      try {
        const initialMatch = await fetchDemoMatch(controller.signal);
        if (!active) return;

        setMatch(initialMatch);
        const startSince = computeInitialSince(initialMatch.lastSeq);
        highestSeqRef.current = startSince;
        seenSeqsRef.current.clear();
        lastOverMarkerRef.current = null;
        setIsLoading(false);

        socketController = connectMatchSocket({
          matchId: 'demo',
          initialLastSeq: initialMatch.lastSeq,
          getHighestSeq: () => highestSeqRef.current,
          onStatusChange: (nextStatus) => {
            if (active) setConnectionStatus(nextStatus);
          },
          onReconnectAttempt: () => {
            void refreshMatchState();
          },
          onMessage: (message, meta) => {
            if (!active) return;

            if (message.type === 'ball') {
              const isNew = !seenSeqsRef.current.has(message.seq);
              if (isNew) {
                seenSeqsRef.current.add(message.seq);
                if (seenSeqsRef.current.size > 400) {
                  const first = seenSeqsRef.current.values().next().value;
                  if (first !== undefined) {
                    seenSeqsRef.current.delete(first);
                  }
                }
              }
              if (message.seq > highestSeqRef.current) {
                highestSeqRef.current = message.seq;
              }

              setBallsBySeq((prev) => mergeBallIntoMap(prev, message).next);

              if (
                isNew &&
                frozenCutoffRef.current !== null &&
                message.seq > frozenCutoffRef.current
              ) {
                setPendingNewCount((c) => c + 1);
              }

              if (!meta.isReplay && isNew) {
                setLiveAnnouncement(buildLiveAnnouncement(message));
              }

              const prevOver = lastOverMarkerRef.current;
              const overOrInningsChanged =
                prevOver !== null &&
                (prevOver.innings !== message.innings ||
                  prevOver.over !== message.over);
              const inningsEnded =
                message.wicket && message.score.wickets >= 10;
              lastOverMarkerRef.current = {
                innings: message.innings,
                over: message.over,
              };

              if (
                !meta.isReplay &&
                (overOrInningsChanged ||
                  inningsEnded ||
                  message.score.overs.endsWith('.0'))
              ) {
                void refreshMatchState();
              }
            } else if (message.type === 'commentary') {
              setBallsBySeq((prev) =>
                attachCommentaryToMap(prev, message.ballSeq, message.text),
              );
            }
          },
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to connect to API';
        setLoadError(message);
        setIsLoading(false);
        setConnectionStatus('offline');
      }
    }

    void init();

    return () => {
      active = false;
      controller.abort();
      socketController?.close();
    };
  }, [retryCounter, refreshMatchState]);

  useEffect(() => {
    const handleScroll = (): void => {
      const y = window.scrollY;
      if (y > SCROLL_LOCK_THRESHOLD_PX && frozenCutoffRef.current === null) {
        frozenCutoffRef.current = highestSeqRef.current;
        setFrozenCutoffSeq(highestSeqRef.current);
      } else if (
        y <= SCROLL_TOP_RESET_PX &&
        frozenCutoffRef.current !== null
      ) {
        frozenCutoffRef.current = null;
        setFrozenCutoffSeq(null);
        setPendingNewCount(0);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const allBallsNewestFirst = useMemo(
    () => toBallsNewestFirst(ballsBySeq),
    [ballsBySeq],
  );

  const visibleFeedBalls = useMemo(() => {
    if (frozenCutoffSeq === null) {
      return allBallsNewestFirst;
    }
    return allBallsNewestFirst.filter((b) => b.seq <= frozenCutoffSeq);
  }, [allBallsNewestFirst, frozenCutoffSeq]);

  const handleJumpToLatest = (): void => {
    frozenCutoffRef.current = null;
    setFrozenCutoffSeq(null);
    setPendingNewCount(0);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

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
            ballsNewestFirst={allBallsNewestFirst}
            status={connectionStatus}
            isLoading={isLoading}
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
        <div
          id="mobile-panel-feed"
          role="tabpanel"
          aria-labelledby="mobile-tab-feed"
          className={`${mobileTab === 'feed' ? 'block' : 'hidden'} lg:col-span-7 lg:block`}
        >
          <BallFeed
            balls={visibleFeedBalls}
            totalInMemory={allBallsNewestFirst.length}
            isLoading={isLoading}
            errorMessage={loadError}
            connectionStatus={connectionStatus}
            pendingNewCount={pendingNewCount}
            onJumpToLatest={handleJumpToLatest}
            onRetry={() => setRetryCounter((n) => n + 1)}
            liveAnnouncement={liveAnnouncement}
          />
        </div>

        {mobileTab !== 'feed' && (
          <div
            id={`mobile-panel-${mobileTab}`}
            role="tabpanel"
            aria-labelledby={`mobile-tab-${mobileTab}`}
            className="lg:hidden"
          >
            {mobileTab === 'predict' && (
              <PredictPreviewPanel
                openOver={match?.openOver ?? { innings: 1, overNo: 1 }}
                leaderboard={SAMPLE_LEADERBOARD}
              />
            )}
            {mobileTab === 'chat' && (
              <ChatPreviewPanel messages={SAMPLE_CHAT} />
            )}
            {mobileTab === 'ask' && <AskPreviewPanel />}
          </div>
        )}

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
                  openOver={match?.openOver ?? { innings: 1, overNo: 1 }}
                  leaderboard={SAMPLE_LEADERBOARD}
                />
              )}
              {sideTab === 'chat' && (
                <ChatPreviewPanel messages={SAMPLE_CHAT} />
              )}
              {sideTab === 'ask' && <AskPreviewPanel />}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
