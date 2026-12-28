import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/font/google', () => ({
  Inter: () => ({ variable: '--font-sans' }),
  Bricolage_Grotesque: () => ({ variable: '--font-display' }),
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

describe('Fan Arena design tokens, WCAG AA contrast, reduced motion, and metadata', () => {
  it('defines exact Fan Arena CSS tokens in globals.css and keeps components free of hard-coded hex values', () => {
    const cssPath = path.resolve(process.cwd(), 'src/app/globals.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toContain('--night: #0A0F2C');
    expect(css).toContain('--panel: #171E45');
    expect(css).toContain('--raised: #252E63');
    expect(css).toContain('--violet: #3A2BD9');
    expect(css).toContain('--violet-deep: #2A1DB0');
    expect(css).toContain('--violet-line: #9C93F5');
    expect(css).toContain('--violet-text: #DAD6FF');
    expect(css).toContain('--lime: #C6F24E');
    expect(css).toContain('--amber: #FFD27A');
    expect(css).toContain('--red: #D11F3F');
    expect(css).toContain('--sky: #7FE3FF');
    expect(css).toContain('--white: #FFFFFF');
    expect(css).toContain('--muted: #B9C0E8');
    expect(css).toContain('--muted-ink: #4B5578');
    expect(css).toContain('--input-line: #8D96CC');

    // All UI components must use semantic CSS tokens only, with no hard-coded hex colors.
    const componentFiles = [
      'src/components/OverRing.tsx',
      'src/components/Scoreboard.tsx',
      'src/components/BallChip.tsx',
      'src/components/BallFeed.tsx',
      'src/components/MatchPulse.tsx',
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

  it('meets WCAG AA (>= 4.5:1) contrast across all Fan Arena token pairs', () => {
    const pairs: Array<[string, string, string]> = [
      ['white ink on night', '#FFFFFF', '#0A0F2C'],
      ['muted text on night', '#B9C0E8', '#0A0F2C'],
      ['white ink on panel', '#FFFFFF', '#171E45'],
      ['muted text on panel', '#B9C0E8', '#171E45'],
      ['white ink on raised', '#FFFFFF', '#252E63'],
      ['lime accent on raised', '#C6F24E', '#252E63'],
      ['sky accent on raised', '#7FE3FF', '#252E63'],
      ['white ink on violet', '#FFFFFF', '#3A2BD9'],
      ['violet-text on violet', '#DAD6FF', '#3A2BD9'],
      ['lime accent on violet', '#C6F24E', '#3A2BD9'],
      ['violet-text on violet-deep', '#DAD6FF', '#2A1DB0'],
      ['white ink on violet-deep', '#FFFFFF', '#2A1DB0'],
      ['night ink on lime', '#0A0F2C', '#C6F24E'],
      ['night ink on white', '#0A0F2C', '#FFFFFF'],
      ['muted-ink on white', '#4B5578', '#FFFFFF'],
      ['white ink on LIVE red / wicket', '#FFFFFF', '#D11F3F'],
      ['night ink on amber wide/nb', '#0A0F2C', '#FFD27A'],
      ['night ink on sky six', '#0A0F2C', '#7FE3FF'],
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
    expect(headerSignedOutHtml).toContain('Join the game');
    expect(headerSignedOutHtml).toContain('data-testid="striker-name"');
    expect(headerSignedOutHtml).toContain('R. Sharma');
    expect(headerSignedOutHtml).toContain('data-testid="non-striker-name"');
    expect(headerSignedOutHtml).toContain('S. Gill');
    expect(headerSignedOutHtml).toContain('Batting now');
    expect(headerSignedOutHtml).toContain('Other end');
    expect(headerSignedOutHtml).toContain('Extras: 2');
    expect(headerSignedOutHtml).toContain('data-testid="over-ring"');
    expect(headerSignedOutHtml).toContain('/brand/krikbuzz-icon.webp');

    const brandDir = path.resolve(process.cwd(), 'public/brand');
    expect(fs.existsSync(path.join(brandDir, 'krikbuzz-icon.webp'))).toBe(true);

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
    expect(feedChipHtml).toContain('>1<');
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
    expect(feedHtml).toContain('Ball by ball');
    expect(feedHtml).toContain('SINGLE');
    expect(feedHtml).toContain('15/1 (1.5)');
    expect(feedHtml).not.toContain('#1');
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
    const footnotePos = predictHtml.indexOf('data-testid="predict-footnote"');
    const recentPicksPos = predictHtml.indexOf('Your Recent Picks');
    const leaderboardPos = predictHtml.indexOf('Leaderboard');
    expect(footnotePos).toBeGreaterThan(-1);
    expect(recentPicksPos).toBeGreaterThan(footnotePos);
    expect(leaderboardPos).toBeGreaterThan(recentPicksPos);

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
    expect(css).toContain('outline: 3px solid var(--lime);');
    expect(css).toContain('outline: 3px solid var(--night);');
    expect(css).toContain("[data-scroll-pane]:focus-visible");
    expect(css).not.toMatch(/^\*:focus-visible/m);
  });

  it('renders static /about view with navigation links, disclaimer, and zero admin/secret details', () => {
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
    expect(aboutSrc).toContain('bg-[var(--night)]');
    expect(aboutSrc).toContain('bg-[var(--violet)]');
  });

  it('renders The stand Chat and Ask controls with visible spec labels and alternating chat author tones', () => {
    const chatHtml = renderToStaticMarkup(
      createElement(ChatPanel, {
        embedded: true,
        messages: [
          {
            id: 1,
            name: 'Fan One',
            text: 'What a shot!',
            createdAt: '2026-12-25T13:00:00.000Z',
          },
          {
            id: 2,
            name: 'Fan Two',
            text: 'Calling 11+ next over',
            createdAt: '2026-12-25T13:00:10.000Z',
          },
        ],
        loading: false,
        loadError: null,
        onRetryLoad: () => {},
        connectionStatus: 'live',
        user: null,
        draft: 'Draft cheer',
        onDraftChange: () => {},
        isSending: false,
        noticeMessage: null,
        errorMessage: null,
        onSendMessage: () => {},
      }),
    );
    expect(chatHtml).toContain('Your message');
    expect(chatHtml).toContain('Cheer for your team');
    expect(chatHtml).toContain('data-chat-author-tone="lime"');
    expect(chatHtml).toContain('data-chat-author-tone="sky"');
    expect(chatHtml).toContain('value="Draft cheer"');

    const askHtml = renderToStaticMarkup(
      createElement(AskPanel, {
        embedded: true,
        connectionStatus: 'live',
        user: null,
        draft: 'Unsent question',
        onDraftChange: () => {},
        isAsking: false,
        noticeMessage: null,
        errorMessage: null,
        entries: [],
        onAskQuestion: () => {},
      }),
    );
    expect(askHtml).toContain('Or type your own');
    expect(askHtml).toContain('Ask about this match');
    expect(askHtml).toContain('min-h-[48px] w-full');
    expect(askHtml).toContain('value="Unsent question"');

    const loadingScoreHtml = renderToStaticMarkup(
      createElement(Scoreboard, {
        match: null,
        ballsNewestFirst: [],
        status: 'connecting',
        isLoading: true,
      }),
    );
    expect(loadingScoreHtml).toContain('aria-busy="true"');
    expect(loadingScoreHtml).toContain('Loading live score');
    expect(loadingScoreHtml).toContain('motion-reduce:animate-none');

    const loadingPredictHtml = renderToStaticMarkup(
      createElement(PredictPanel, {
        openOver: { innings: 1, overNo: 1 },
        ballsNewestFirst: [],
        isLoading: true,
        user: null,
        selectedBucket: null,
        onSelectBucket: () => {},
        userPredictions: [],
        isSubmitting: false,
        noticeMessage: null,
        errorMessage: null,
        onSubmitPrediction: () => {},
        leaderboard: [],
        leaderboardLoading: false,
        leaderboardError: null,
        onRetryLeaderboard: () => {},
      }),
    );
    expect(loadingPredictHtml).toContain('aria-busy="true"');
    expect(loadingPredictHtml).toContain('Loading predictions');

    const inningsCompleteScoreHtml = renderToStaticMarkup(
      createElement(Scoreboard, {
        match: null,
        ballsNewestFirst: [
          {
            type: 'ball',
            seq: 500,
            innings: 2,
            over: 19,
            ball: 4,
            batter: 'K. Rahul',
            bowler: 'M. Starc',
            runs: 0,
            extras: 0,
            extraType: null,
            wicket: true,
            commentary: null,
            createdAt: '2026-12-28T12:00:00.000Z',
            score: { runs: 158, wickets: 10, overs: '18.4', runRate: 8.46 },
          },
        ],
        status: 'live',
        isLoading: false,
      }),
    );
    expect(inningsCompleteScoreHtml).toContain('Innings 2 complete');
    expect(inningsCompleteScoreHtml).toContain('Final over 19');
  });
});
