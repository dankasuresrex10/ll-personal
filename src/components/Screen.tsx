import { use } from 'react';

import ThemeContext, { Theme } from '@/contexts/ThemeContext';

import HeaderBar from './HeaderBar';

export interface ScreenProps {
  title: React.ReactNode;
  children: React.ReactNode;
  buttons?: React.ReactNode;
  subhead?: React.ReactNode;
  footer?: React.ReactNode;
  theme?: Theme;
  ref?: React.RefObject<HTMLDivElement | null>;
}

export interface ScreenRef {
  scroll: (x: number, y: number) => void;
}

export default function Screen({
  title,
  buttons,
  subhead,
  footer,
  theme,
  children,
  ref,
}: ScreenProps) {
  theme ??= use(ThemeContext);

  return (
    <ThemeContext value={theme}>
      <div className="fixed inset-0 flex flex-col dark:bg-[#121212]!">
        <HeaderBar title={title} buttons={buttons} subhead={subhead} />
        <div ref={ref} className="relative flex-1 overflow-auto px-3 pb-5">
          {children}
        </div>
        {footer && (
          <div
            className={`relative ${theme.bg} dark:bg-[#1c1c1c]! text-white font-semibold pb-[env(safe-area-inset-bottom)]`}
          >
            {footer}
          </div>
        )}
      </div>
    </ThemeContext>
  );
}
