import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/font/google', () => ({
  Inter: () => ({ variable: '--font-sans' }),
  Barlow_Condensed: () => ({ variable: '--font-display' }),
}));

import { metadata } from '@/app/layout';
import { AboutView } from '@/components/AboutView';
import { AskPanel } from '@/components/AskPanel';
import { BallChip } from '@/components/BallChip';
import { BallFeed } from '@/components/BallFeed';
import { ChatPanel } from '@/components/ChatPanel';
import { PredictPanel } from '@/components/PredictPanel';
import { Scoreboard } from '@/components/Scoreboard';
import { resolvePredictNoticeText } from '@/lib/ballStore';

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

describe('Bright sports design tokens, WCAG AA contrast, reduced motion, and metadata', () => {
  it('defines exact bright palette CSS tokens in globals.css and keeps components free of hard-coded hex values', () => {
    const cssPath = path.resolve(process.cwd(), 'src/app/globals.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toContain('--bg-page: #F6F8FC');
    expect(css).toContain('--bg-card: #FFFFFF');
    expect(css).toContain('--border-default: #E2E8F0');
    expect(css).toContain('--text-primary: #0F172A');
    expect(css).toContain('--text-secondary: #475569');
    expect(css).toContain('--primary: #1D4ED8');
    expect(css).toContain('--four: #047857');
    expect(css).toContain('--six: #6D28D9');
    expect(css).toContain('--wicket: #DC2626');
    expect(css).toContain('--boundary-ink: #FFFFFF');
    expect(css).toContain('--extra-bg: #FDE68A');
    expect(css).toContain('--extra-text: #78350F');
    expect(css).toContain('--bg-nav: #0F172A');
    expect(css).toContain('--hero-bg: #0A1628');
    expect(css).toContain('--accent-lime: #A3E635');
    expect(css).toContain('--live-pill-bg: #DC2626');
    expect(css).toContain('--points-pill-bg: #F3E8FF');

    // All UI components must use semantic CSS tokens only, with no hard-coded hex colors.
    const componentFiles = [
      'src/components/Scoreboard.tsx',
      'src/components/BallChip.tsx',
      'src/components/BallFeed.tsx',
      'src/components/MatchCentre.tsx',
      'src/components/Icons.tsx',
      'src/components/AboutView.tsx',
      'src/components/PredictPanel.tsx',
      'src/components/ChatPanel.tsx',
      'src/components/AskPanel.tsx',
      'src/components/AuthModal.tsx',
    ];
    for (const relPath of componentFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      expect(content, `${relPath} must not hard-code hex colors`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('meets WCAG AA (>= 4.5:1) contrast across all bright token pairs', () => {
    const pairs: Array<[string, string, string]> = [
      ['primary text on page', '#0F172A', '#F6F8FC'],
      ['primary text on card', '#0F172A', '#FFFFFF'],
      ['secondary text on card', '#475569', '#FFFFFF'],
      ['secondary text on page', '#475569', '#F6F8FC'],
      ['secondary text on muted', '#475569', '#F1F5F9'],
      ['white ink on primary CTA', '#FFFFFF', '#1D4ED8'],
      ['white ink on Four chip', '#FFFFFF', '#047857'],
      ['white ink on Six chip', '#FFFFFF', '#6D28D9'],
      ['white ink on Wicket chip', '#FFFFFF', '#DC2626'],
      ['wide/no-ball text on extra bg', '#78350F', '#FDE68A'],
      ['live status text on live bg', '#047857', '#ECFDF5'],
      ['warn status text on warn bg', '#78350F', '#FFFBEB'],
      ['nav primary text on dark nav', '#F8FAFC', '#0F172A'],
      ['nav secondary text on dark nav', '#CBD5E1', '#0F172A'],
      ['hero primary ink on dark stadium', '#FFFFFF', '#0A1628'],
      ['hero muted text on dark stadium', '#CBD5E1', '#0A1628'],
      ['electric lime accent on stadium', '#A3E635', '#0A1628'],
      ['dark ink on electric lime button', '#0F172A', '#A3E635'],
      ['white ink on broadcast live pill', '#FFFFFF', '#DC2626'],
      ['purple points pill ink on soft tint', '#6D28D9', '#F3E8FF'],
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
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/favicon.ico'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/apple-icon.png'))).toBe(true);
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
      }),
    );

    expect(html).toContain('Who will win the World Cup next year?');
    expect(html).toContain('recorded match data.');
    expect(html).not.toContain('role="alert"');
    const answersPos = html.indexOf('data-testid="ask-answer-list"');
    const formPos = html.indexOf('<form');
    expect(answersPos).toBeGreaterThan(-1);
    expect(formPos).toBeGreaterThan(answersPos);
    expect(html).toContain('flex h-full min-h-0 min-w-0 flex-col');
    expect(html).toContain('min-h-0 flex-1 space-y-2 overflow-y-auto');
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
        leaderboard: [],
        leaderboardLoading: false,
        leaderboardError: 'Leaderboard fetch failed',
        onRetryLeaderboard: () => {},
      }),
    );
    expect(offlinePredict).toContain('Browser offline');
    expect(offlinePredict).toContain('Leaderboard fetch failed');

    const headerSignedOutHtml = renderToStaticMarkup(
      createElement(Scoreboard, {
        match: null,
        ballsNewestFirst: [],
        status: 'live',
        isLoading: false,
        strikerName: 'R. Sharma',
        nonStrikerName: 'S. Gill',
        extrasCount: 2,
        user: null,
        onOpenAuth: () => {},
        onLogout: () => {},
      }),
    );
    expect(headerSignedOutHtml).toContain('<h1');
    expect(headerSignedOutHtml).toContain('data-testid="header-auth-button"');
    expect(headerSignedOutHtml).toContain('>Sign in<');
    expect(headerSignedOutHtml).toContain('data-testid="striker-name"');
    expect(headerSignedOutHtml).toContain('R. Sharma');
    expect(headerSignedOutHtml).toContain('data-testid="non-striker-name"');
    expect(headerSignedOutHtml).toContain('S. Gill');
    expect(headerSignedOutHtml).toContain('Extras');
    expect(headerSignedOutHtml).toContain('/brand/krikbuzz-icon.webp');
    expect(headerSignedOutHtml).toContain('/brand/krikbuzz-wordmark.webp');
    expect(headerSignedOutHtml).toContain('/brand/stadium-hero.webp');

    const brandDir = path.resolve(process.cwd(), 'public/brand');
    expect(fs.existsSync(path.join(brandDir, 'krikbuzz-icon.webp'))).toBe(true);
    expect(fs.existsSync(path.join(brandDir, 'krikbuzz-wordmark.webp'))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(brandDir, 'stadium-hero.webp'))).toBe(true);

    const headerSignedInHtml = renderToStaticMarkup(
      createElement(Scoreboard, {
        match: null,
        ballsNewestFirst: [],
        status: 'live',
        isLoading: false,
        user: {
          id: 1,
          email: 'fan@example.com',
          name: 'TopCornerFan',
          role: 'fan',
          createdAt: '2026-12-25T13:00:00.000Z',
        },
        onOpenAuth: () => {},
        onLogout: () => {},
      }),
    );
    expect(headerSignedInHtml).toContain('>Sign out<');
    expect(headerSignedInHtml).toContain('TopCornerFan');
  });

  it('places Leaderboard above Your Recent Picks, eliminates duplicate chip numbers, scopes locked over notices, and keeps focus styling clean', () => {
    const sampleBall = {
      type: 'ball' as const,
      seq: 1,
      innings: 7,
      over: 2,
      ball: 5,
      batter: 'V. Kohli',
      bowler: 'P. Cummins',
      runs: 1,
      extras: 0,
      extraType: null,
      wicket: false,
      commentary: '1.5 P. Cummins to V. Kohli: 1 run, rotated the strike cleanly. (15/1, 1.5 ov)',
      createdAt: '2026-12-25T13:00:00.000Z',
      score: { runs: 15, wickets: 1, overs: '1.5', runRate: 8.18 },
    };

    const feedChipHtml = renderToStaticMarkup(
      createElement(BallChip, { ball: sampleBall, size: 'feed' }),
    );
    expect(feedChipHtml).toContain('>1 RUN<');
    expect(feedChipHtml).not.toContain('1 1 RUN');

    const compactChipHtml = renderToStaticMarkup(
      createElement(BallChip, { ball: sampleBall, size: 'compact' }),
    );
    expect(compactChipHtml).toContain('>1<');

    const feedHtml = renderToStaticMarkup(
      createElement(BallFeed, {
        balls: [sampleBall],
        totalInMemory: 1,
        isLoading: false,
        errorMessage: null,
        connectionStatus: 'live',
        pendingNewCount: 0,
        onJumpToLatest: () => {},
        onRetry: () => {},
        liveAnnouncement: '',
      }),
    );
    expect(feedHtml).toContain('15/1 (1.5)');
    expect(feedHtml).not.toContain('(15/1, 1.5 ov)');
    expect(feedHtml).toContain('min-h-[2.75rem]');
    expect(feedHtml.match(/P\. Cummins to V\. Kohli/g)).toHaveLength(1);

    const pendingFeedHtml = renderToStaticMarkup(
      createElement(BallFeed, {
        balls: [
          {
            ...sampleBall,
            bowler: 'J. Hazlewood',
            batter: 'J. Bumrah',
            commentary: null,
          },
        ],
        totalInMemory: 1,
        isLoading: false,
        errorMessage: null,
        connectionStatus: 'live',
        pendingNewCount: 0,
        onJumpToLatest: () => {},
        onRetry: () => {},
        liveAnnouncement: '',
      }),
    );
    expect(pendingFeedHtml).toContain('J. Hazlewood to J. Bumrah · 1 run');
    expect(pendingFeedHtml).toContain('min-h-[2.75rem]');
    expect(pendingFeedHtml.match(/J\. Hazlewood to J\. Bumrah/g)).toHaveLength(1);
    expect(pendingFeedHtml).not.toContain('Commentary pending for this delivery.');

    const predictHtml = renderToStaticMarkup(
      createElement(PredictPanel, {
        openOver: { innings: 7, overNo: 3 },
        ballsNewestFirst: [sampleBall],
        connectionStatus: 'live',
        user: {
          id: 1,
          email: 'fan@example.com',
          name: 'Tester',
          role: 'fan',
          createdAt: '2026-12-25T13:00:00.000Z',
        },
        selectedBucket: '0-5',
        onSelectBucket: () => {},
        userPredictions: [
          {
            innings: 7,
            over: 2,
            bucket: '0-5',
            submittedAt: '2026-12-25T13:00:00.000Z',
          },
        ],
        isSubmitting: false,
        noticeMessage: null,
        errorMessage: null,
        onSubmitPrediction: () => {},
        leaderboard: [{ name: 'Tester', points: 10 }],
        leaderboardLoading: false,
        leaderboardError: null,
        onRetryLeaderboard: () => {},
      }),
    );
    const leaderboardPos = predictHtml.indexOf('Leaderboard');
    const recentPicksPos = predictHtml.indexOf('Your Recent Picks');
    expect(leaderboardPos).toBeGreaterThan(-1);
    expect(recentPicksPos).toBeGreaterThan(leaderboardPos);

    const scopedNotice = {
      text: 'Locked 0-5 runs for Over 2 (Innings 7).',
      forOver: { innings: 7, overNo: 2 },
    };
    expect(
      resolvePredictNoticeText(scopedNotice, { innings: 7, overNo: 2 }),
    ).toBe('Locked 0-5 runs for Over 2 (Innings 7).');
    expect(
      resolvePredictNoticeText(scopedNotice, { innings: 7, overNo: 3 }),
    ).toBeNull();
    expect(
      resolvePredictNoticeText(scopedNotice, { innings: 8, overNo: 1 }),
    ).toBeNull();
    expect(
      resolvePredictNoticeText(
        { text: 'Signed in as Tester.' },
        { innings: 7, overNo: 3 },
      ),
    ).toBe('Signed in as Tester.');

    const cssPath = path.resolve(process.cwd(), 'src/app/globals.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('@layer base');
    expect(css).toContain('outline: 2px solid var(--primary);');
    expect(css).toContain("[data-scroll-pane]:focus-visible");
    expect(css).not.toMatch(/^\*:focus-visible/m);
  });

  it('renders static /about view with navigation links, disclaimer, and zero admin/secret details', () => {
    const scoreboardHtml = renderToStaticMarkup(
      createElement(Scoreboard, {
        match: null,
        ballsNewestFirst: [],
        status: 'live',
        isLoading: false,
        user: null,
        onOpenAuth: () => {},
      }),
    );
    expect(scoreboardHtml).toContain('href="/about"');
    expect(scoreboardHtml).toContain('>About<');

    const aboutHtml = renderToStaticMarkup(createElement(AboutView));
    expect(aboutHtml).toContain('Krikbuzz Live');
    expect(aboutHtml).toContain('Live demo uses a simulated match.');
    expect(aboutHtml).toContain('Watch the live demo');
    expect(aboutHtml).toContain('Back to match');
    expect(aboutHtml).toContain('href="/"');
    expect(aboutHtml).toContain('href="https://github.com/forex911/Krikbuzz"');
    expect(aboutHtml).toContain(
      'Demo project with a simulated match. Not affiliated with Cricbuzz or any cricket board.',
    );

    // Ensure /about module does not import API/WS clients or leak secrets/admin/unbuilt features
    const aboutSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/AboutView.tsx'),
      'utf8',
    );
    expect(aboutSrc).not.toMatch(/connectMatchSocket|fetchDemoMatch|\/simulate|ADMIN_|JWT_SECRET|DATABASE_URL|localhost:|onrender\.com|Redis|push notification|PWA/i);
  });
});
