'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  ApiError,
  askMatchQuestion,
  fetchChatMessages,
  fetchDemoMatch,
  fetchLeaderboard,
  sendChatMessage,
  submitPrediction,
  type AuthResponse,
} from '@/lib/api';
import {
  advanceExtrasFromBall,
  advanceOpenOverFromBall,
  advanceOpenOverFromMatch,
  attachCommentaryToMap,
  buildLiveAnnouncement,
  computeInitialSince,
  computeResumeReplayPlan,
  deriveCreaseAfterBall,
  isSameOpenOver,
  mergeBallIntoMap,
  resolvePredictNoticeText,
  toBallsNewestFirst,
  updateCreaseFromMatch,
  updateExtrasFromMatch,
  type CreaseState,
  type ExtrasState,
  type OpenOverState,
  type ScopedPredictNotice,
} from '@/lib/ballStore';
import {
  ASK_MAX_CHARS,
  CHAT_MAX_CHARS,
  mergeChatMessages,
  type AskQaEntry,
} from '@/lib/chatStore';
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
  PublicChatMessage,
} from '@/lib/types';
import { connectMatchSocket } from '@/lib/ws';
import { AskPanel } from './AskPanel';
import { AuthModal } from './AuthModal';
import { BallFeed } from './BallFeed';
import { ChatPanel } from './ChatPanel';
import { AlertCircleIcon, RefreshIcon } from './Icons';
import { MatchPulse } from './MatchPulse';
import { LeaderboardSection, PredictPanel } from './PredictPanel';
import { ArenaHeader, CompactScoreBar, ScoreCard } from './Scoreboard';

type MobileTab = 'live' | 'chat' | 'ask' | 'ranks';
type SideTab = 'chat' | 'ask' | 'ranks';

type PendingAuthAction =
  | {
    kind: 'predict';
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }
  | { kind: 'chat'; text: string }
  | { kind: 'ask'; question: string };

const MOBILE_TABS: ReadonlyArray<{ id: MobileTab; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
  { id: 'ranks', label: 'Ranks' },
];

const SIDE_TABS: ReadonlyArray<{ id: SideTab; label: string }> = [
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
  { id: 'ranks', label: 'Ranks' },
];

const SCROLL_LOCK_THRESHOLD_PX = 80;
const SCROLL_TOP_RESET_PX = 24;

export function MatchCentre() {
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [sideTab, setSideTab] = useState<SideTab>('chat');
  const [kbInsetPx, setKbInsetPx] = useState(0);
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
  const [creaseState, setCreaseState] = useState<CreaseState | null>(null);
  const [extrasState, setExtrasState] = useState<ExtrasState | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardRetryCounter, setLeaderboardRetryCounter] = useState(0);

  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [userPredictions, setUserPredictions] = useState<StoredPrediction[]>(
    [],
  );
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(
    null,
  );
  const [isSubmittingPrediction, setIsSubmittingPrediction] = useState(false);
  const [predictNotice, setPredictNotice] =
    useState<ScopedPredictNotice | null>(null);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReasonMessage, setAuthReasonMessage] = useState<string | null>(
    null,
  );

  const [chatMessages, setChatMessages] = useState<PublicChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatLoadError, setChatLoadError] = useState<string | null>(null);
  const [chatRetryCounter, setChatRetryCounter] = useState(0);
  const [chatDraft, setChatDraft] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [askDraft, setAskDraft] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [askNotice, setAskNotice] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [askEntries, setAskEntries] = useState<AskQaEntry[]>([]);

  const highestSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const frozenCutoffRef = useRef<number | null>(null);
  const feedPaneRef = useRef<HTMLDivElement | null>(null);
  const openOverStateRef = useRef<OpenOverState | null>(null);
  const creaseStateRef = useRef<CreaseState | null>(null);
  const extrasStateRef = useRef<ExtrasState | null>(null);
  const pendingAuthActionRef = useRef<PendingAuthAction | null>(null);
  const lastOverMarkerRef = useRef<{ innings: number; over: number } | null>(
    null,
  );

  const applyMatchSnapshot = useCallback((updated: MatchDetail) => {
    setMatch(updated);

    const prevOpen = openOverStateRef.current;
    const nextOpen = advanceOpenOverFromMatch(
      prevOpen,
      updated.lastSeq,
      updated.openOver,
    );
    openOverStateRef.current = nextOpen;
    setOpenOverState(nextOpen);
    if (!prevOpen || !isSameOpenOver(prevOpen.openOver, nextOpen.openOver)) {
      setPredictNotice((prev) =>
        prev?.forOver && !isSameOpenOver(prev.forOver, nextOpen.openOver)
          ? null
          : prev,
      );
    }

    const nextCrease = updateCreaseFromMatch(creaseStateRef.current, updated);
    if (nextCrease !== creaseStateRef.current) {
      creaseStateRef.current = nextCrease;
      setCreaseState(nextCrease);
    }

    const nextExtras = updateExtrasFromMatch(extrasStateRef.current, updated);
    if (nextExtras !== extrasStateRef.current) {
      extrasStateRef.current = nextExtras;
      setExtrasState(nextExtras);
    }
  }, []);

  const refreshMatchState = useCallback(async () => {
    try {
      const updated = await fetchDemoMatch();
      applyMatchSnapshot(updated);
    } catch {
      // Silent background refresh failure; live balls keep flowing.
    }
  }, [applyMatchSnapshot]);

  const refreshLeaderboardState = useCallback(async () => {
    try {
      const entries = await fetchLeaderboard('demo');
      setLeaderboard(entries);
      setLeaderboardError(null);
      setLeaderboardLoading(false);
    } catch {
      // Keep existing leaderboard visible on background refresh error.
    }
  }, []);

  const refreshChatState = useCallback(async () => {
    try {
      const messages = await fetchChatMessages('demo');
      setChatMessages((prev) => mergeChatMessages(prev, messages));
      setChatLoadError(null);
      setChatLoading(false);
    } catch {
      // Keep existing chat messages visible on background refresh error.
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
    let active = true;

    async function loadChat() {
      setChatLoading(true);
      setChatLoadError(null);
      try {
        const messages = await fetchChatMessages('demo', controller.signal);
        if (!active) return;
        setChatMessages((prev) => mergeChatMessages(prev, messages));
        setChatLoading(false);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setChatLoadError(
          err instanceof Error ? err.message : 'Failed to load chat',
        );
        setChatLoading(false);
      }
    }

    void loadChat();

    return () => {
      active = false;
      controller.abort();
    };
  }, [retryCounter, chatRetryCounter]);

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

        applyMatchSnapshot(initialMatch);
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
          prepareReconnect: async () => {
            try {
              const updated = await fetchDemoMatch();
              if (!active) {
                return { sinceSeq: highestSeqRef.current };
              }
              applyMatchSnapshot(updated);

              const plan = computeResumeReplayPlan(
                highestSeqRef.current,
                updated.lastSeq,
              );
              if (plan.isLargeJump) {
                highestSeqRef.current = plan.sinceSeq;
                seenSeqsRef.current.clear();
                frozenCutoffRef.current = null;
                setFrozenCutoffSeq(null);
                setPendingNewCount(0);
                setBallsBySeq(() => new Map());
              }
              return {
                sinceSeq: plan.sinceSeq,
                targetLastSeq: plan.targetLastSeq,
              };
            } catch {
              return { sinceSeq: highestSeqRef.current };
            }
          },
          onReconnectAttempt: () => {
            void refreshChatState();
            void refreshLeaderboardState();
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

              const prevCrease = creaseStateRef.current;
              const nextCrease = deriveCreaseAfterBall(prevCrease, message);
              if (nextCrease !== prevCrease) {
                creaseStateRef.current = nextCrease;
                setCreaseState(nextCrease);
              }

              const prevExtras = extrasStateRef.current;
              const nextExtras = advanceExtrasFromBall(prevExtras, message);
              if (nextExtras !== prevExtras) {
                extrasStateRef.current = nextExtras;
                setExtrasState(nextExtras);
              }

              const currentOpen = openOverStateRef.current;
              if (currentOpen) {
                const nextOpen = advanceOpenOverFromBall(currentOpen, message);
                if (
                  nextOpen.seq !== currentOpen.seq ||
                  !isSameOpenOver(nextOpen.openOver, currentOpen.openOver)
                ) {
                  openOverStateRef.current = nextOpen;
                  setOpenOverState(nextOpen);
                  if (!isSameOpenOver(currentOpen.openOver, nextOpen.openOver)) {
                    setPredictNotice((prev) =>
                      prev?.forOver &&
                        !isSameOpenOver(prev.forOver, nextOpen.openOver)
                        ? null
                        : prev,
                    );
                  }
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
              const completedOverEnded =
                message.extraType === null &&
                message.score.overs.endsWith('.0') &&
                message.score.overs !== '0.0';
              const inningsChanged =
                prevOver !== null && prevOver.innings !== message.innings;
              const skippedOverEnd =
                prevOver !== null &&
                prevOver.innings === message.innings &&
                message.over > prevOver.over + 1;
              const inningsEnded =
                message.wicket && message.score.wickets >= 10;
              lastOverMarkerRef.current = {
                innings: message.innings,
                over: message.over,
              };

              if (
                (!meta.isReplay &&
                  (completedOverEnded ||
                    inningsChanged ||
                    skippedOverEnd ||
                    inningsEnded ||
                    message.wicket)) ||
                (meta.isReplay &&
                  message.wicket &&
                  message.seq > (creaseStateRef.current?.seq ?? 0))
              ) {
                void refreshMatchState();
              }
            } else if (message.type === 'commentary') {
              setBallsBySeq((prev) =>
                attachCommentaryToMap(prev, message.ballSeq, message.text),
              );
            } else if (message.type === 'chat') {
              setChatMessages((prev) =>
                mergeChatMessages(prev, [message.message]),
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
  }, [
    retryCounter,
    refreshMatchState,
    applyMatchSnapshot,
    refreshChatState,
    refreshLeaderboardState,
  ]);

  const syncFeedScrollLock = useCallback((): void => {
    const feedEl = feedPaneRef.current;
    const hasInnerScroll =
      feedEl !== null && feedEl.scrollHeight > feedEl.clientHeight + 4;
    const y = hasInnerScroll ? feedEl.scrollTop : window.scrollY;
    if (y > SCROLL_LOCK_THRESHOLD_PX && frozenCutoffRef.current === null) {
      frozenCutoffRef.current = highestSeqRef.current;
      setFrozenCutoffSeq(highestSeqRef.current);
    } else if (y <= SCROLL_TOP_RESET_PX && frozenCutoffRef.current !== null) {
      frozenCutoffRef.current = null;
      setFrozenCutoffSeq(null);
      setPendingNewCount(0);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleWindowScroll = (): void => {
      syncFeedScrollLock();
    };

    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleWindowScroll);
    };
  }, [syncFeedScrollLock]);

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

  const currentOpenOver = useMemo(
    () =>
      openOverState?.openOver ?? match?.openOver ?? { innings: 1, overNo: 1 },
    [openOverState, match],
  );

  const activePredictNotice = useMemo(
    () => resolvePredictNoticeText(predictNotice, currentOpenOver),
    [predictNotice, currentOpenOver],
  );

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
        setPredictNotice({
          text: `Locked ${prediction.bucket} runs for Over ${prediction.over} (Innings ${prediction.innings}).`,
          forOver: { innings: prediction.innings, overNo: prediction.over },
        });
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) {
            clearAuthSession();
            setAuthSession(null);
            setUserPredictions([]);
            pendingAuthActionRef.current = { innings, over, bucket, kind: 'predict' };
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
            setPredictNotice({
              text: `Prediction for Over ${over} was already submitted on this account.`,
              forOver: { innings, overNo: over },
            });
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

  const executeChatSend = useCallback(
    async (session: AuthSession, text: string): Promise<void> => {
      setIsSendingChat(true);
      setChatError(null);
      setChatNotice(null);

      try {
        const message = await sendChatMessage('demo', session.token, text);
        setChatMessages((prev) => mergeChatMessages(prev, [message]));
        setChatDraft('');
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) {
            clearAuthSession();
            setAuthSession(null);
            setUserPredictions([]);
            // Keep draft intact and NEVER auto-send after a 401 re-login.
            pendingAuthActionRef.current = null;
            setAuthReasonMessage(
              'Your session expired. Sign in again — your message draft is kept.',
            );
            setAuthModalOpen(true);
            return;
          }
          if (err.status === 422) {
            setChatError(
              'Message blocked by chat moderation. Your draft was kept so you can edit it.',
            );
            return;
          }
          if (err.status === 429) {
            setChatError(
              'Slow down — chat allows 5 messages per 10s. Your draft was kept.',
            );
            return;
          }
          setChatError(err.message);
        } else {
          setChatError(
            'Network error while sending message. Your draft was kept.',
          );
        }
      } finally {
        setIsSendingChat(false);
      }
    },
    [],
  );

  const executeAskSubmit = useCallback(
    async (session: AuthSession, question: string): Promise<void> => {
      setIsAsking(true);
      setAskError(null);
      setAskNotice(null);

      try {
        const answer = await askMatchQuestion('demo', session.token, question);
        const entry: AskQaEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          question,
          answer,
          askedAt: new Date().toISOString(),
        };
        setAskEntries((prev) => [entry, ...prev].slice(0, 20));
        setAskDraft('');
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) {
            clearAuthSession();
            setAuthSession(null);
            setUserPredictions([]);
            // Keep draft intact and NEVER auto-send after a 401 re-login.
            pendingAuthActionRef.current = null;
            setAuthReasonMessage(
              'Your session expired. Sign in again — your question draft is kept.',
            );
            setAuthModalOpen(true);
            return;
          }
          if (err.status === 429) {
            setAskError(
              'Slow down — please wait a moment before asking again. Your question was kept.',
            );
            return;
          }
          setAskError(err.message);
        } else {
          setAskError(
            'Network error while asking the match. Your question was kept.',
          );
        }
      } finally {
        setIsAsking(false);
      }
    },
    [],
  );

  const handleSubmitPredictionClick = (): void => {
    const liveOpen = openOverStateRef.current?.openOver ?? currentOpenOver;
    setPredictError(null);
    setPredictNotice(null);

    if (!selectedBucket) {
      return;
    }

    if (!authSession) {
      pendingAuthActionRef.current = {
        kind: 'predict',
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

  const handleSendChatClick = (): void => {
    setChatError(null);
    setChatNotice(null);
    const trimmed = chatDraft.trim();

    if (!authSession) {
      if (trimmed.length === 0) {
        pendingAuthActionRef.current = null;
        setAuthReasonMessage('Sign in or create an account to chat.');
        setAuthModalOpen(true);
        return;
      }
      if (trimmed.length > CHAT_MAX_CHARS) {
        setChatError(
          `Message must be at most ${CHAT_MAX_CHARS} characters.`,
        );
        return;
      }
      pendingAuthActionRef.current = { kind: 'chat', text: trimmed };
      setAuthReasonMessage('Sign in or sign up to send your message.');
      setAuthModalOpen(true);
      return;
    }

    if (trimmed.length === 0) {
      setChatError('Enter a message before sending.');
      return;
    }
    if (trimmed.length > CHAT_MAX_CHARS) {
      setChatError(`Message must be at most ${CHAT_MAX_CHARS} characters.`);
      return;
    }

    void executeChatSend(authSession, trimmed);
  };

  const handleAskClick = (overrideQuestion?: string): void => {
    setAskError(null);
    setAskNotice(null);
    const raw = overrideQuestion ?? askDraft;
    const trimmed = raw.trim();

    if (!authSession) {
      if (trimmed.length === 0) {
        pendingAuthActionRef.current = null;
        setAuthReasonMessage('Sign in or create an account to ask the match.');
        setAuthModalOpen(true);
        return;
      }
      if (trimmed.length > ASK_MAX_CHARS) {
        setAskError(`Question must be at most ${ASK_MAX_CHARS} characters.`);
        return;
      }
      pendingAuthActionRef.current = { kind: 'ask', question: trimmed };
      setAuthReasonMessage('Sign in or sign up to ask your question.');
      setAuthModalOpen(true);
      return;
    }

    if (trimmed.length === 0) {
      setAskError('Enter a question or pick one of the suggestions.');
      return;
    }
    if (trimmed.length > ASK_MAX_CHARS) {
      setAskError(`Question must be at most ${ASK_MAX_CHARS} characters.`);
      return;
    }

    void executeAskSubmit(authSession, trimmed);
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
    setChatError(null);
    setAskError(null);

    const pending = pendingAuthActionRef.current;
    pendingAuthActionRef.current = null;

    if (!pending) {
      setPredictNotice({ text: `Signed in as ${auth.user.name}.` });
      setChatNotice(
        chatDraft.trim().length > 0
          ? `Signed in as ${auth.user.name}. Your draft is ready to send.`
          : `Signed in as ${auth.user.name}.`,
      );
      setAskNotice(
        askDraft.trim().length > 0
          ? `Signed in as ${auth.user.name}. Your question draft is ready to ask.`
          : `Signed in as ${auth.user.name}.`,
      );
      return;
    }

    if (pending.kind === 'predict') {
      setSelectedBucket(pending.bucket);
      const liveOpen = openOverStateRef.current?.openOver ?? currentOpenOver;

      if (
        pending.innings !== liveOpen.innings ||
        pending.over !== liveOpen.overNo
      ) {
        setPredictNotice({
          text: `Over ${pending.over} (Inn ${pending.innings}) locked while you signed in. Selected Over ${liveOpen.overNo} with your ${pending.bucket} runs pick ready.`,
          forOver: liveOpen,
        });
        return;
      }

      const alreadyRecorded = stored.some(
        (p) => p.innings === pending.innings && p.over === pending.over,
      );
      if (alreadyRecorded) {
        setPredictNotice({
          text: `Signed in as ${auth.user.name}. Your prediction for Over ${pending.over} is already submitted.`,
          forOver: { innings: pending.innings, overNo: pending.over },
        });
        return;
      }

      void executePredictionSubmit(
        nextSession,
        pending.innings,
        pending.over,
        pending.bucket,
      );
      return;
    }

    if (pending.kind === 'chat') {
      void executeChatSend(nextSession, pending.text);
      return;
    }

    if (pending.kind === 'ask') {
      void executeAskSubmit(nextSession, pending.question);
    }
  };

  const handleOpenAuth = (): void => {
    pendingAuthActionRef.current = null;
    setAuthReasonMessage(null);
    setAuthModalOpen(true);
  };

  const handleLogout = (): void => {
    clearAuthSession();
    pendingAuthActionRef.current = null;
    setAuthSession(null);
    setUserPredictions([]);
    setPredictError(null);
    setChatError(null);
    setAskError(null);
    setPredictNotice({ text: 'Signed out. Watching remains public.' });
    setChatNotice('Signed out. Chat stays readable.');
    setAskNotice('Signed out.');
  };

  const handleJumpToLatest = (): void => {
    frozenCutoffRef.current = null;
    setFrozenCutoffSeq(null);
    setPendingNewCount(0);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = reduced ? 'auto' : 'smooth';
    const feedEl = feedPaneRef.current;
    if (feedEl && feedEl.scrollHeight > feedEl.clientHeight + 4) {
      if (feedEl.scrollTop > 0) {
        feedEl.scrollTo({ top: 0, behavior });
      }
      return;
    }
    window.scrollTo({ top: 0, behavior });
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

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) {
      return undefined;
    }
    const vv = window.visualViewport;
    const syncViewportInset = (): void => {
      const inset = Math.max(
        0,
        Math.round(window.innerHeight - (vv.height + vv.offsetTop)),
      );
      setKbInsetPx(inset > 80 ? inset : 0);
    };
    syncViewportInset();
    vv.addEventListener('resize', syncViewportInset);
    vv.addEventListener('scroll', syncViewportInset);
    return () => {
      vv.removeEventListener('resize', syncViewportInset);
      vv.removeEventListener('scroll', syncViewportInset);
    };
  }, []);

  const isViewportPinnedMobileTab =
    mobileTab === 'chat' || mobileTab === 'ask';

  const selectMobileTab = (nextTab: MobileTab): void => {
    setMobileTab(nextTab);
    if (
      (nextTab === 'chat' || nextTab === 'ask' || nextTab === 'ranks') &&
      typeof window !== 'undefined' &&
      window.scrollY > 0
    ) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const displayExtras =
    extrasState &&
      match &&
      extrasState.innings === (allBallsNewestFirst[0]?.innings ?? match.currentInnings)
      ? extrasState.extras
      : match?.extras;

  const showInitialLoadError =
    Boolean(loadError) && !match && allBallsNewestFirst.length === 0;
  const isInitialCardLoading =
    isLoading && !match && allBallsNewestFirst.length === 0;

  return (
    <div
      className={
        isViewportPinnedMobileTab
          ? 'flex h-[100dvh] flex-col overflow-hidden bg-[var(--night)] text-[var(--white)] md:block md:h-auto md:min-h-screen md:overflow-visible'
          : 'min-h-screen bg-[var(--night)] text-[var(--white)]'
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-[var(--lime)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--night)] focus:not-sr-only"
      >
        Skip to match content
      </a>

      <ArenaHeader
        match={match}
        ballsNewestFirst={allBallsNewestFirst}
        status={connectionStatus}
        user={authSession?.user ?? null}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
      />

      {/* Step 6 layout: 3-column desktop/tablet Fan Arena + phone Live stack & fixed bottom nav */}
      <main
        id="main-content"
        tabIndex={-1}
        className={
          isViewportPinnedMobileTab
            ? 'mx-auto flex min-h-0 w-full max-w-[1360px] flex-1 flex-col px-3 pb-[calc(84px+env(safe-area-inset-bottom,0px))] outline-none md:block md:flex-none md:px-8 md:pb-8'
            : 'mx-auto w-full max-w-[1360px] px-3 pb-[calc(96px+env(safe-area-inset-bottom,0px))] outline-none md:px-8 md:pb-8'
        }
      >
        {showInitialLoadError ? (
          <section
            role="alert"
            data-surface="light"
            data-testid="match-error-card"
            className="mx-auto mt-2 max-w-xl rounded-[28px] bg-[var(--white)] p-6 text-center text-[var(--night)] md:rounded-[32px] md:p-8"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--red)] text-[var(--white)]">
              <AlertCircleIcon className="h-6 w-6" />
            </div>
            <h2 className="font-display mt-3 text-[24px] font-bold text-[var(--night)]">
              Unable to load match
            </h2>
            <p className="mt-1.5 text-[15px] text-[var(--muted-ink)]">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => setRetryCounter((n) => n + 1)}
              className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[var(--night)] px-6 py-2.5 text-sm font-bold text-[var(--white)] transition"
            >
              <RefreshIcon className="h-4 w-4" />
              <span>Try again</span>
            </button>
          </section>
        ) : (
        <>
        <div className="md:flex md:flex-wrap md:items-stretch md:gap-5">
          {/* Column 1: ScoreCard (visible on desktop/tablet always; on phone only in Live tab) */}
          <div
            className={
              mobileTab === 'live'
                ? 'flex w-full flex-col md:flex-[1.21_1_340px] lg:flex-[1.21_1_430px]'
                : 'hidden w-full flex-col md:flex md:flex-[1.21_1_340px] lg:flex-[1.21_1_430px]'
            }
          >
            <ScoreCard
              match={match}
              ballsNewestFirst={allBallsNewestFirst}
              isLoading={isLoading}
              strikerName={creaseState?.striker ?? match?.striker}
              nonStrikerName={creaseState?.nonStriker ?? match?.nonStriker}
              bowlerName={creaseState?.bowler ?? match?.bowler}
              extrasCount={displayExtras}
            />
          </div>

          {/* Column 2 (tablet/desktop): Predict + Match pulse stacked */}
          <div className="hidden md:flex md:flex-[1_1_320px] md:flex-col md:gap-5 lg:flex-[1_1_360px]">
            <PredictPanel
              openOver={currentOpenOver}
              ballsNewestFirst={allBallsNewestFirst}
              connectionStatus={connectionStatus}
              matchStatus={match?.status}
              user={authSession?.user ?? null}
              selectedBucket={selectedBucket}
              onSelectBucket={(bucket) => {
                setSelectedBucket(bucket);
                setPredictError(null);
              }}
              userPredictions={userPredictions}
              isSubmitting={isSubmittingPrediction}
              noticeMessage={activePredictNotice}
              errorMessage={predictError}
              onSubmitPrediction={handleSubmitPredictionClick}
              leaderboard={leaderboard}
              leaderboardLoading={leaderboardLoading}
              leaderboardError={leaderboardError}
              onRetryLeaderboard={() =>
                setLeaderboardRetryCounter((n) => n + 1)
              }
              showLeaderboard={false}
              isLoading={isInitialCardLoading}
            />
            <MatchPulse
              ballsNewestFirst={allBallsNewestFirst}
              currentInnings={
                allBallsNewestFirst[0]?.innings ?? match?.currentInnings
              }
              isLoading={isLoading}
            />
          </div>

          {/* Column 3 (tablet full-width below / desktop 3rd col): The stand (Chat | Ask | Ranks) */}
          <aside
            aria-label="Interactive match panels"
            className="hidden md:flex md:basis-full md:flex-col lg:basis-[320px] lg:grow-[340]"
          >
            <div className="flex min-h-[480px] flex-1 flex-col gap-[14px] rounded-[32px] bg-[var(--panel)] p-6 lg:max-h-[700px]">
              <h2 className="font-display text-[22px] leading-tight font-bold text-[var(--white)]">
                The stand
              </h2>
              <div
                role="tablist"
                aria-label="Side panel tabs"
                className="grid shrink-0 grid-cols-3 gap-2"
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
                      className={`h-[44px] rounded-full px-2 text-sm font-bold transition ${selected
                        ? 'bg-[var(--white)] text-[var(--night)]'
                        : 'bg-[var(--raised)] text-[var(--white)] hover:opacity-90'
                        }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div
                id={`side-panel-${sideTab}`}
                data-scroll-pane="true"
                role="tabpanel"
                aria-labelledby={`side-tab-${sideTab}`}
                className={
                  sideTab === 'chat' || sideTab === 'ask'
                    ? 'flex min-h-0 flex-1 flex-col overflow-hidden outline-none'
                    : 'min-h-0 flex-1 overflow-y-auto pr-1 outline-none'
                }
              >
                {sideTab === 'chat' && (
                  <ChatPanel
                    embedded
                    messages={chatMessages}
                    loading={chatLoading}
                    loadError={chatLoadError}
                    onRetryLoad={() => setChatRetryCounter((n) => n + 1)}
                    connectionStatus={connectionStatus}
                    user={authSession?.user ?? null}
                    draft={chatDraft}
                    onDraftChange={(next) => {
                      setChatDraft(next);
                      setChatError(null);
                    }}
                    isSending={isSendingChat}
                    noticeMessage={chatNotice}
                    errorMessage={chatError}
                    onSendMessage={handleSendChatClick}
                  />
                )}
                {sideTab === 'ask' && (
                  <AskPanel
                    embedded
                    connectionStatus={connectionStatus}
                    user={authSession?.user ?? null}
                    draft={askDraft}
                    onDraftChange={(next) => {
                      setAskDraft(next);
                      setAskError(null);
                    }}
                    isAsking={isAsking}
                    noticeMessage={askNotice}
                    errorMessage={askError}
                    entries={askEntries}
                    onAskQuestion={handleAskClick}
                  />
                )}
                {sideTab === 'ranks' && (
                  <LeaderboardSection
                    embedded
                    leaderboard={leaderboard}
                    leaderboardLoading={leaderboardLoading}
                    leaderboardError={leaderboardError}
                    onRetryLeaderboard={() =>
                      setLeaderboardRetryCounter((n) => n + 1)
                    }
                    user={authSession?.user ?? null}
                    openOver={currentOpenOver}
                  />
                )}
              </div>
            </div>
          </aside>
        </div>

        {/* Phone Live tab Predict card (directly under ScoreCard) */}
        {mobileTab === 'live' && (
          <div className="mt-3 md:hidden">
            <PredictPanel
              openOver={currentOpenOver}
              ballsNewestFirst={allBallsNewestFirst}
              connectionStatus={connectionStatus}
              matchStatus={match?.status}
              user={authSession?.user ?? null}
              selectedBucket={selectedBucket}
              onSelectBucket={(bucket) => {
                setSelectedBucket(bucket);
                setPredictError(null);
              }}
              userPredictions={userPredictions}
              isSubmitting={isSubmittingPrediction}
              noticeMessage={activePredictNotice}
              errorMessage={predictError}
              onSubmitPrediction={handleSubmitPredictionClick}
              leaderboard={leaderboard}
              leaderboardLoading={leaderboardLoading}
              leaderboardError={leaderboardError}
              onRetryLeaderboard={() =>
                setLeaderboardRetryCounter((n) => n + 1)
              }
              showLeaderboard={false}
              isLoading={isInitialCardLoading}
            />
          </div>
        )}

        {/* Single Ball by ball feed: full-width below the grid on tablet/desktop, and 4th block on phone Live tab */}
        <div
          id="mobile-panel-live"
          className={
            mobileTab === 'live'
              ? 'mt-3 outline-none md:mt-5'
              : 'hidden outline-none md:mt-5 md:block'
          }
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
            scrollContainerRef={feedPaneRef}
            onFeedScroll={syncFeedScrollLock}
          />

          {/* Phone Live tab bottom About link */}
          <div className="mt-4 flex items-center justify-between px-1 text-xs text-[var(--muted)] md:hidden">
            <span>Krikbuzz Live · Simulated T20 Demo</span>
            <Link
              href="/about"
              data-testid="mobile-about-link"
              className="inline-flex min-h-[44px] items-center font-bold text-[var(--lime)] hover:text-[var(--white)]"
            >
              About
            </Link>
          </div>
        </div>

        {/* Phone Chat, Ask, Ranks tabs under a compact score line */}
        {mobileTab !== 'live' && (
          <div
            id={`mobile-panel-${mobileTab}`}
            role="tabpanel"
            aria-labelledby={`mobile-tab-${mobileTab}`}
            style={kbInsetPx > 0 ? { marginBottom: `${kbInsetPx}px` } : undefined}
            className={
              isViewportPinnedMobileTab
                ? 'flex min-h-0 flex-1 flex-col gap-3 outline-none md:hidden'
                : 'space-y-3 outline-none md:hidden'
            }
          >
            <div className="shrink-0">
              <CompactScoreBar
                match={match}
                ballsNewestFirst={allBallsNewestFirst}
              />
            </div>

            {mobileTab === 'chat' && (
              <div className="min-h-0 flex-1">
                <ChatPanel
                  messages={chatMessages}
                  loading={chatLoading}
                  loadError={chatLoadError}
                  onRetryLoad={() => setChatRetryCounter((n) => n + 1)}
                  connectionStatus={connectionStatus}
                  user={authSession?.user ?? null}
                  draft={chatDraft}
                  onDraftChange={(next) => {
                    setChatDraft(next);
                    setChatError(null);
                  }}
                  isSending={isSendingChat}
                  noticeMessage={chatNotice}
                  errorMessage={chatError}
                  onSendMessage={handleSendChatClick}
                />
              </div>
            )}
            {mobileTab === 'ask' && (
              <div className="min-h-0 flex-1">
                <AskPanel
                  connectionStatus={connectionStatus}
                  user={authSession?.user ?? null}
                  draft={askDraft}
                  onDraftChange={(next) => {
                    setAskDraft(next);
                    setAskError(null);
                  }}
                  isAsking={isAsking}
                  noticeMessage={askNotice}
                  errorMessage={askError}
                  entries={askEntries}
                  onAskQuestion={handleAskClick}
                />
              </div>
            )}
            {mobileTab === 'ranks' && (
              <LeaderboardSection
                leaderboard={leaderboard}
                leaderboardLoading={leaderboardLoading}
                leaderboardError={leaderboardError}
                onRetryLeaderboard={() =>
                  setLeaderboardRetryCounter((n) => n + 1)
                }
                user={authSession?.user ?? null}
                openOver={currentOpenOver}
              />
            )}
          </div>
        )}
        </>
        )}
      </main>

      {/* Phone fixed bottom navigation bar (< 768px) */}
      <nav
        aria-label="Match sections"
        data-testid="phone-bottom-nav"
        style={{
          bottom: `calc(12px + ${kbInsetPx}px + env(safe-area-inset-bottom, 0px))`,
        }}
        className="fixed right-3 left-3 z-40 rounded-[30px] border border-[var(--raised)] bg-[var(--panel)] p-[6px] md:hidden"
      >
        <div role="tablist" className="grid grid-cols-4 gap-[6px]">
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
                onClick={() => selectMobileTab(tab.id)}
                onKeyDown={(e) =>
                  handleTabKeyDown(
                    e,
                    MOBILE_TABS,
                    mobileTab,
                    selectMobileTab,
                    'mobile-tab',
                  )
                }
                className={`h-[48px] rounded-[24px] text-center text-sm transition ${selected
                  ? 'bg-[var(--white)] font-bold text-[var(--night)]'
                  : 'bg-transparent font-semibold text-[var(--white)] hover:bg-[var(--raised)]'
                  }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop / tablet footer */}
      <footer className="mx-auto hidden max-w-[1360px] items-center justify-between px-4 pb-8 text-xs text-[var(--muted)] md:flex md:px-8">
        <span>Krikbuzz Live · Simulated T20 Demo</span>
        <Link
          href="/about"
          data-testid="footer-about-link"
          className="inline-flex min-h-[44px] items-center font-bold text-[var(--lime)] hover:text-[var(--white)]"
        >
          About
        </Link>
      </footer>

      <AuthModal
        open={authModalOpen}
        reasonMessage={authReasonMessage}
        onClose={() => {
          pendingAuthActionRef.current = null;
          setAuthModalOpen(false);
          setAuthReasonMessage(null);
        }}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
