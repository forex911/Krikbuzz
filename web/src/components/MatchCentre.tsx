'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  fetchDemoMatch,
  fetchLeaderboard,
  ApiError,
  submitPrediction,
  type AuthResponse,
} from '@/lib/api';
import {
  advanceOpenOverFromBall,
  advanceOpenOverFromMatch,
  attachCommentaryToMap,
  buildLiveAnnouncement,
  computeInitialSince,
  mergeBallIntoMap,
  toBallsNewestFirst,
  type OpenOverState,
} from '@/lib/ballStore';
import { SAMPLE_CHAT } from '@/lib/sampleData';
import {
  clearAuthSession,
  loadAuthSession,
  loadUserPredictions,
  saveAuthSession,
  saveUserPrediction,
  type AuthSession,
  type StoredPrediction,
} from '@/lib/storage';
import type {
  BallMessage,
  ConnectionStatus,
  LeaderboardEntry,
  MatchDetail,
  PredictionBucket,
} from '@/lib/types';
import { connectMatchSocket } from '@/lib/ws';
import { AuthModal } from './AuthModal';
import { BallFeed } from './BallFeed';
import { AskPreviewPanel, ChatPreviewPanel } from './PanelPreviews';
import { PredictPanel } from './PredictPanel';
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
  const [openOverState, setOpenOverState] = useState<OpenOverState | null>(
    null,
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardRetryCounter, setLeaderboardRetryCounter] = useState(0);

  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [userPredictions, setUserPredictions] = useState<StoredPrediction[]>(
    [],
  );
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [isSubmittingPrediction, setIsSubmittingPrediction] = useState(false);
  const [predictNotice, setPredictNotice] = useState<string | null>(null);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReasonMessage, setAuthReasonMessage] = useState<string | null>(
    null,
  );

  const highestSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const frozenCutoffRef = useRef<number | null>(null);
  const openOverStateRef = useRef<OpenOverState | null>(null);
  const pendingPickRef = useRef<{
    innings: number;
    over: number;
    bucket: PredictionBucket;
  } | null>(null);
  const lastOverMarkerRef = useRef<{ innings: number; over: number } | null>(
    null,
  );

  const refreshMatchState = useCallback(async () => {
    try {
      const updated = await fetchDemoMatch();
      setMatch(updated);
      const nextOpen = advanceOpenOverFromMatch(
        openOverStateRef.current,
        updated.lastSeq,
        updated.openOver,
      );
      openOverStateRef.current = nextOpen;
      setOpenOverState(nextOpen);
    } catch {
      // Silent background refresh failure; live balls keep flowing.
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const savedSession = loadAuthSession();
      if (savedSession) {
        setAuthSession(savedSession);
        setUserPredictions(loadUserPredictions(savedSession.user.id, 'demo'));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadBoard() {
      setLeaderboardLoading(true);
      setLeaderboardError(null);
      try {
        const entries = await fetchLeaderboard('demo', controller.signal);
        if (!active) return;
        setLeaderboard(entries);
        setLeaderboardLoading(false);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setLeaderboardError(
          err instanceof Error ? err.message : 'Failed to load leaderboard',
        );
        setLeaderboardLoading(false);
      }
    }

    void loadBoard();

    return () => {
      active = false;
      controller.abort();
    };
  }, [retryCounter, leaderboardRetryCounter]);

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
        const initialOpen = advanceOpenOverFromMatch(
          openOverStateRef.current,
          initialMatch.lastSeq,
          initialMatch.openOver,
        );
        openOverStateRef.current = initialOpen;
        setOpenOverState(initialOpen);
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

              const currentOpen = openOverStateRef.current;
              if (currentOpen) {
                const nextOpen = advanceOpenOverFromBall(currentOpen, message);
                if (
                  nextOpen.seq !== currentOpen.seq ||
                  nextOpen.openOver.innings !== currentOpen.openOver.innings ||
                  nextOpen.openOver.overNo !== currentOpen.openOver.overNo
                ) {
                  openOverStateRef.current = nextOpen;
                  setOpenOverState(nextOpen);
                }
              }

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
            } else if (message.type === 'leaderboard') {
              setLeaderboard(message.entries);
              setLeaderboardError(null);
              setLeaderboardLoading(false);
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

  const currentOpenOver = openOverState?.openOver ??
    match?.openOver ?? { innings: 1, overNo: 1 };

  const executePredictionSubmit = useCallback(
    async (
      session: AuthSession,
      innings: number,
      over: number,
      bucket: PredictionBucket,
    ): Promise<void> => {
      setIsSubmittingPrediction(true);
      setPredictError(null);
      setPredictNotice(null);

      try {
        const prediction = await submitPrediction('demo', session.token, {
          innings,
          over,
          bucket,
        });
        const nextList = saveUserPrediction(session.user.id, 'demo', {
          innings: prediction.innings,
          over: prediction.over,
          bucket: prediction.bucket,
          submittedAt: prediction.createdAt,
        });
        setUserPredictions(nextList);
        setPredictNotice(
          `Locked ${prediction.bucket} runs for Over ${prediction.over} (Innings ${prediction.innings}).`,
        );
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) {
            clearAuthSession();
            setAuthSession(null);
            setUserPredictions([]);
            pendingPickRef.current = { innings, over, bucket };
            setAuthReasonMessage(
              'Your session expired. Sign in again to submit your prediction.',
            );
            setAuthModalOpen(true);
            return;
          }
          if (err.status === 409 && err.code === 'PREDICTION_EXISTS') {
            const nextList = saveUserPrediction(session.user.id, 'demo', {
              innings,
              over,
              bucket,
              submittedAt: new Date().toISOString(),
            });
            setUserPredictions(nextList);
            setPredictNotice(
              `Prediction for Over ${over} was already submitted on this account.`,
            );
            return;
          }
          if (
            err.status === 409 &&
            (err.code === 'OVER_NOT_OPEN' || err.code === 'MATCH_FINISHED')
          ) {
            setPredictError(err.message);
            void refreshMatchState();
            return;
          }
          setPredictError(err.message);
        } else {
          setPredictError('Network error while submitting prediction.');
        }
      } finally {
        setIsSubmittingPrediction(false);
      }
    },
    [refreshMatchState],
  );

  const handleSubmitPredictionClick = (): void => {
    const liveOpen = openOverStateRef.current?.openOver ?? currentOpenOver;
    setPredictError(null);
    setPredictNotice(null);

    if (!authSession) {
      pendingPickRef.current = {
        innings: liveOpen.innings,
        over: liveOpen.overNo,
        bucket: selectedBucket,
      };
      setAuthReasonMessage(
        `Sign in or sign up to lock ${selectedBucket} runs for Over ${liveOpen.overNo}.`,
      );
      setAuthModalOpen(true);
      return;
    }

    void executePredictionSubmit(
      authSession,
      liveOpen.innings,
      liveOpen.overNo,
      selectedBucket,
    );
  };

  const handleAuthenticated = (auth: AuthResponse): void => {
    const nextSession: AuthSession = { token: auth.token, user: auth.user };
    saveAuthSession(nextSession);
    setAuthSession(nextSession);
    const stored = loadUserPredictions(auth.user.id, 'demo');
    setUserPredictions(stored);
    setAuthModalOpen(false);
    setAuthReasonMessage(null);
    setPredictError(null);

    const pending = pendingPickRef.current;
    pendingPickRef.current = null;

    if (!pending) {
      setPredictNotice(`Signed in as ${auth.user.name}.`);
      return;
    }

    setSelectedBucket(pending.bucket);
    const liveOpen = openOverStateRef.current?.openOver ?? currentOpenOver;

    if (
      pending.innings !== liveOpen.innings ||
      pending.over !== liveOpen.overNo
    ) {
      setPredictNotice(
        `Over ${pending.over} (Inn ${pending.innings}) locked while you signed in. Selected Over ${liveOpen.overNo} with your ${pending.bucket} runs pick ready.`,
      );
      return;
    }

    const alreadyRecorded = stored.some(
      (p) => p.innings === pending.innings && p.over === pending.over,
    );
    if (alreadyRecorded) {
      setPredictNotice(
        `Signed in as ${auth.user.name}. Your prediction for Over ${pending.over} is already submitted.`,
      );
      return;
    }

    void executePredictionSubmit(
      nextSession,
      pending.innings,
      pending.over,
      pending.bucket,
    );
  };

  const handleOpenAuth = (): void => {
    pendingPickRef.current = null;
    setAuthReasonMessage(null);
    setAuthModalOpen(true);
  };

  const handleLogout = (): void => {
    clearAuthSession();
    pendingPickRef.current = null;
    setAuthSession(null);
    setUserPredictions([]);
    setPredictError(null);
    setPredictNotice('Signed out. Watching remains public.');
  };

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
              <PredictPanel
                openOver={currentOpenOver}
                ballsNewestFirst={allBallsNewestFirst}
                user={authSession?.user ?? null}
                selectedBucket={selectedBucket}
                onSelectBucket={(bucket) => {
                  setSelectedBucket(bucket);
                  setPredictError(null);
                }}
                userPredictions={userPredictions}
                isSubmitting={isSubmittingPrediction}
                noticeMessage={predictNotice}
                errorMessage={predictError}
                onSubmitPrediction={handleSubmitPredictionClick}
                onOpenAuth={handleOpenAuth}
                onLogout={handleLogout}
                leaderboard={leaderboard}
                leaderboardLoading={leaderboardLoading}
                leaderboardError={leaderboardError}
                onRetryLeaderboard={() =>
                  setLeaderboardRetryCounter((n) => n + 1)
                }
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
                <PredictPanel
                  openOver={currentOpenOver}
                  ballsNewestFirst={allBallsNewestFirst}
                  user={authSession?.user ?? null}
                  selectedBucket={selectedBucket}
                  onSelectBucket={(bucket) => {
                    setSelectedBucket(bucket);
                    setPredictError(null);
                  }}
                  userPredictions={userPredictions}
                  isSubmitting={isSubmittingPrediction}
                  noticeMessage={predictNotice}
                  errorMessage={predictError}
                  onSubmitPrediction={handleSubmitPredictionClick}
                  onOpenAuth={handleOpenAuth}
                  onLogout={handleLogout}
                  leaderboard={leaderboard}
                  leaderboardLoading={leaderboardLoading}
                  leaderboardError={leaderboardError}
                  onRetryLeaderboard={() =>
                    setLeaderboardRetryCounter((n) => n + 1)
                  }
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

      <AuthModal
        open={authModalOpen}
        reasonMessage={authReasonMessage}
        onClose={() => {
          pendingPickRef.current = null;
          setAuthModalOpen(false);
          setAuthReasonMessage(null);
        }}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
