import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

export function ArrowUpIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M10 15.5V4.5" />
      <path d="M5.5 9L10 4.5L14.5 9" />
    </svg>
  );
}

export function ArrowDownIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M10 4.5V15.5" />
      <path d="M5.5 11L10 15.5L14.5 11" />
    </svg>
  );
}

export function ArrowLeftIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M15.5 10H4.5" />
      <path d="M9 5.5L4.5 10L9 14.5" />
    </svg>
  );
}

export function ArrowRightIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M4.5 10H15.5" />
      <path d="M11 5.5L15.5 10L11 14.5" />
    </svg>
  );
}

export function RefreshIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M16.25 10A6.25 6.25 0 1 1 14.4 5.55" />
      <path d="M16.5 3.75V6.75H13.5" />
    </svg>
  );
}

export function AlertCircleIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6.5V10.5" />
      <circle cx="10" cy="13.5" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SendIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M3.5 10L16.5 4L12.5 16L9.5 11.5L3.5 10Z" />
    </svg>
  );
}

export function CloseIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M5.5 5.5L14.5 14.5" />
      <path d="M14.5 5.5L5.5 14.5" />
    </svg>
  );
}

export function CricketSignalIcon({
  className = 'h-4 w-4',
  ...props
}: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M6.5 4V16" />
      <path d="M10 4V16" />
      <path d="M5.5 4H11" />
      <circle cx="14.5" cy="8.5" r="2.25" />
    </svg>
  );
}

export function BoltIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M11 2.75L5 11H10L9 17.25L15 9H10L11 2.75Z" />
    </svg>
  );
}

export function UserIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="10" cy="6.75" r="3" />
      <path d="M4.25 16.5C4.8 13.7 7 12.25 10 12.25C13 12.25 15.2 13.7 15.75 16.5" />
    </svg>
  );
}

export function TargetIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="10" cy="10" r="7" />
      <circle cx="10" cy="10" r="3.75" />
      <circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TrophyIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M6.25 3.75H13.75V8.5C13.75 10.65 12.05 12.25 10 12.25C7.95 12.25 6.25 10.65 6.25 8.5V3.75Z" />
      <path d="M6.25 5.25H3.75V7.25C3.75 8.5 4.7 9.5 6.25 9.5" />
      <path d="M13.75 5.25H16.25V7.25C16.25 8.5 15.3 9.5 13.75 9.5" />
      <path d="M10 12.25V16" />
      <path d="M7 16.25H13" />
    </svg>
  );
}

export function SparklesIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M10 3.25L11.4 7.3L15.5 8.75L11.4 10.2L10 14.25L8.6 10.2L4.5 8.75L8.6 7.3L10 3.25Z" />
      <path d="M15.25 13V16" />
      <path d="M13.75 14.5H16.75" />
    </svg>
  );
}

export function MessageIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M4.25 5.25H15.75C16.3 5.25 16.75 5.7 16.75 6.25V12.75C16.75 13.3 16.3 13.75 15.75 13.75H8.5L5 16.5V13.75H4.25C3.7 13.75 3.25 13.3 3.25 12.75V6.25C3.25 5.7 3.7 5.25 4.25 5.25Z" />
    </svg>
  );
}

export function AudioWaveIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M4 8.25V11.75" />
      <path d="M7.5 5.25V14.75" />
      <path d="M11 3.5V16.5" />
      <path d="M14.5 6.75V13.25" />
      <path d="M17.5 9V11" />
    </svg>
  );
}

export function BroadcastIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="10" cy="10" r="1.75" fill="currentColor" stroke="none" />
      <path d="M6.75 13.25A4.6 4.6 0 0 1 6.75 6.75" />
      <path d="M13.25 6.75A4.6 4.6 0 0 1 13.25 13.25" />
      <path d="M4.25 15.75A8.1 8.1 0 0 1 4.25 4.25" />
      <path d="M15.75 4.25A8.1 8.1 0 0 1 15.75 15.75" />
    </svg>
  );
}

export function ShieldTeamIcon({ className = 'h-4 w-4', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M10 3.25L15.75 5.4V9.9C15.75 13.3 13.3 15.9 10 17C6.7 15.9 4.25 13.3 4.25 9.9V5.4L10 3.25Z" />
      <path d="M7.75 9.75L9.25 11.25L12.5 8" />
    </svg>
  );
}
