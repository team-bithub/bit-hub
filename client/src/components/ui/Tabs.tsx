import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { cx } from '../../lib/cx';

export interface TabLink {
  to: string;
  label: string;
  icon?: ReactNode;
}

/** Route-backed tabs: each tab is a link, so tabs are bookmarkable and work with Back. */
export function TabNav({ tabs, label }: { tabs: TabLink[]; label: string }) {
  const nav = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // On a narrow screen the tabs scroll sideways; keep the active one in view.
  useEffect(() => {
    nav.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <nav
      ref={nav}
      aria-label={label}
      className="flex gap-1 overflow-x-auto border-b border-ink-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            cx(
              'inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'border-accent-600 text-ink-900'
                : 'border-transparent text-ink-500 hover:border-ink-300 hover:text-ink-700',
            )
          }
        >
          {t.icon}
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
