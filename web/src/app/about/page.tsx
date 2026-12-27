import type { Metadata } from 'next';
import { AboutView } from '@/components/AboutView';

export const metadata: Metadata = {
  title: 'About — Krikbuzz Live',
  description:
    'Architecture, engineering decisions, and live feature guide for the Krikbuzz Live cricket match centre.',
};

export default function AboutPage() {
  return <AboutView />;
}
