import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/font/google', () => ({
  Barlow_Condensed: () => ({ variable: '--font-display' }),
  Plus_Jakarta_Sans: () => ({ variable: '--font-sans' }),
  JetBrains_Mono: () => ({ variable: '--font-mono' }),
}));

import { metadata } from '@/app/layout';
import { AskPanel } from '@/components/AskPanel';
import { BallFeed } from '@/components/BallFeed';
import { ChatPanel } from '@/components/ChatPanel';
import { PredictPanel } from '@/components/PredictPanel';
import { Scoreboard } from '@/components/Scoreboard';

function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const linearize = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return [linearize(r), linearize(g), linearize(b)];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToLinearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

describe('Step 5 WCAG AA contrast, reduced motion, and metadata', () => {
  it('meets WCAG AA (>= 4.5:1) contrast across all Night Match Broadcast token pairs', () => {
    const pairs: Array<[string, string, string]> = [
      ['primary text on canvas', '#f8fafc', '#070b12'],
      ['primary text on surface', '#f8fafc', '#0d1420'],
      ['secondary text on surface', '#a3b3cb', '#0d1420'],
      ['secondary text on elevated', '#a3b3cb', '#151f31'],
      ['accent ink on accent CTA', '#05131c', '#22d3ee'],
      ['accent label on live badge bg', '#22d3ee', '#0b2531'],
      ['four text on four bg', '#6ee7b7', '#0c2c26'],
      ['six ink on six bg', '#170f02', '#f59e0b'],
      ['wicket text on wicket bg', '#fff1f2', '#be123c'],
      ['not-played text on badge bg', '#cbd5e1', '#131c2b'],
      ['alert text on alert bg', '#f1f5f9', '#182235'],
    ];

    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      expect(ratio, `${label} contrast (${ratio.toFixed(2)}:1)`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('defines prefers-reduced-motion safeguards in globals.css', () => {
    const cssPath = path.resolve(process.cwd(), 'src/app/globals.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation-duration: 0.001ms !important');
    expect(css).toContain('@media (prefers-reduced-motion: no-preference)');
  });

  it('provides page title, meta description, and geometric icon without real logos', () => {
    expect(metadata.title).toBe('Krikbuzz Live — Match Centre');
    expect(typeof metadata.description).toBe('string');
    expect(String(metadata.description).length).toBeGreaterThan(25);
    const iconPath = path.resolve(process.cwd(), 'src/app/icon.svg');
    expect(fs.existsSync(iconPath)).toBe(true);
  });
});

describe('UI state coverage and Ask refusal card visibility', () => {
  it('renders Ask refusal responses visibly as normal grounded cards, not errors', () => {
    const refusalText =
      "I can only answer questions about this match's score, run rate, batters, overs, and wickets using recorded match data.";

    const html = renderToStaticMarkup(
      createElement(AskPanel, {
        connectionStatus: 'live',
        user: {
          id: 1,
          email: 'fan@example.com',
          name: 'Tester',
          role: 'fan',
          createdAt: '2026-12-25T13:00:00.000Z',
        },
        draft: '',
        onDraftChange: () => {},
        isAsking: false,
        noticeMessage: null,
        errorMessage: null,
        entries: [
          {
            id: 'q-1',
            question: 'Who will win the World Cup next year?',
            answer: refusalText,
            askedAt: '2026-12-25T13:40:00.000Z',
          },
        ],
        onAskQuestion: () => {},
        onOpenAuth: () => {},
        onLogout: () => {},
      }),
    );

    expect(html).toContain('Who will win the World Cup next year?');
    expect(html).toContain('recorded match data.');
    expect(html).not.toContain('role="alert"');
  });

  it('renders loading, empty, error, offline, and reconnecting states cleanly across components', () => {
    const loadingFeed = renderToStaticMarkup(
      createElement(BallFeed, {
        balls: [],
        totalInMemory: 0,
        isLoading: true,
        errorMessage: null,
        connectionStatus: 'connecting',
        pendingNewCount: 0,
        onJumpToLatest: () => {},
        onRetry: () => {},
        liveAnnouncement: '',
      }),
    );
    expect(loadingFeed).toContain('aria-busy="true"');
    expect(loadingFeed).toContain('motion-reduce:animate-none');

    const emptyFeed = renderToStaticMarkup(
      createElement(BallFeed, {
        balls: [],
        totalInMemory: 0,
        isLoading: false,
        errorMessage: null,
        connectionStatus: 'live',
        pendingNewCount: 0,
        onJumpToLatest: () => {},
        onRetry: () => {},
        liveAnnouncement: '',
      }),
    );
    expect(emptyFeed).toContain('Waiting for first delivery');

    const errorOfflineFeed = renderToStaticMarkup(
      createElement(BallFeed, {
        balls: [],
        totalInMemory: 0,
        isLoading: false,
        errorMessage: 'API unavailable',
        connectionStatus: 'offline',
        pendingNewCount: 0,
        onJumpToLatest: () => {},
        onRetry: () => {},
        liveAnnouncement: '',
      }),
    );
    expect(errorOfflineFeed).toContain('Unable to load match feed');
    expect(errorOfflineFeed).toContain('Browser is offline.');

    const reconnectingChat = renderToStaticMarkup(
      createElement(ChatPanel, {
        messages: [],
        loading: false,
        loadError: null,
        onRetryLoad: () => {},
        connectionStatus: 'reconnecting',
        user: null,
        draft: '',
        onDraftChange: () => {},
        isSending: false,
        noticeMessage: null,
        errorMessage: null,
        onSendMessage: () => {},
        onOpenAuth: () => {},
        onLogout: () => {},
      }),
    );
    expect(reconnectingChat).toContain('Reconnecting');
    expect(reconnectingChat).toContain('No messages yet.');

    const offlinePredict = renderToStaticMarkup(
      createElement(PredictPanel, {
        openOver: { innings: 1, overNo: 2 },
        ballsNewestFirst: [],
        connectionStatus: 'offline',
        user: null,
        selectedBucket: '6-10',
        onSelectBucket: () => {},
        userPredictions: [],
        isSubmitting: false,
        noticeMessage: null,
        errorMessage: null,
        onSubmitPrediction: () => {},
        onOpenAuth: () => {},
        onLogout: () => {},
        leaderboard: [],
        leaderboardLoading: false,
        leaderboardError: 'Leaderboard fetch failed',
        onRetryLeaderboard: () => {},
      }),
    );
    expect(offlinePredict).toContain('Browser offline');
    expect(offlinePredict).toContain('Leaderboard fetch failed');

    const headerHtml = renderToStaticMarkup(
      createElement(Scoreboard, {
        match: null,
        ballsNewestFirst: [],
        status: 'live',
        isLoading: false,
      }),
    );
    expect(headerHtml).toContain('<h1');
  });
});
