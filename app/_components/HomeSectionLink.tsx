'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

export default function HomeSectionLink({ section, className, children }: {
  section: 'tuyen-pho-bien' | 'khuyen-mai';
  className?: string;
  children: ReactNode;
}) {
  return <Link prefetch={false} href={`/#${section}`} className={className} onNavigate={event => {
    const target = document.getElementById(section);
    if (window.location.pathname !== '/' || !target) return;
    event.preventDefault();
    if (window.location.hash !== `#${section}`) {
      window.history.pushState(null, '', `/#${section}`);
    }
    target.scrollIntoView({ block: 'start' });
  }}>{children}</Link>;
}
