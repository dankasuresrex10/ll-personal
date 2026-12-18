import { use, useRef, useState } from 'react';

import { authStore } from '@/api/auth';
import Overlay from '@/components/Overlay';
import NavContext from '@/contexts/NavContext';
import { initDarkMode, setDarkMode } from '@/darkMode';
// import News from '@/components/screens/News';

import ExitIcon from '@/icons/ExitIcon';
// import NewsIcon from '@/icons/NewsIcon';
import SettingsIcon from '@/icons/SettingsIcon';
import UserIcon from '@/icons/UserIcon';

import PartySelector from '../PartySelector';

export default function SettingsButton() {
  const { goTo } = use(NavContext);
  const [dark, setDark] = useState(initDarkMode);
  const options = [
    {
      text: 'Party Selection',
      icon: <UserIcon />,
      action: () => goTo(<PartySelector />),
    },
    {
      text: dark ? 'Light Mode' : 'Dark Mode',
      icon: <span aria-hidden>{dark ? '☀️' : '🌙'}</span>,
      action: () => setDark(prev => setDarkMode(!prev)),
    },
    {
      text: 'Log Out',
      icon: <ExitIcon />,
      action: () => authStore.deleteData(),
    },
    // {
    //   text: 'BG1 News',
    //   icon: <NewsIcon />,
    //   action: () => goTo(<News />),
    // },
  ];
  const [showingMenu, showMenu] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  return (
    <>
      <button
        className="absolute top-0 right-0 h-full px-4"
        onClick={() => showMenu(true)}
        title="Settings Menu"
      >
        <SettingsIcon />
      </button>
      {showingMenu && (
        <Overlay
          onClick={event => {
            if (!listRef.current?.contains(event.target as Element)) {
              showMenu(false);
            }
          }}
          data-testid="shade"
        >
          <ul
            className="dividers overflow-auto min-w-[50%] max-h-[90%] rounded-lg bg-white text-black dark:bg-[#1c1c1e] dark:text-[#fcf6e3] dark:border dark:border-white/10 text-lg font-normal"
            ref={listRef}
          >
            {options.map(opt => {
              return (
                <li key={opt.text}>
                  <button
                    type="button"
                    className="flex items-center w-full px-4"
                    onClick={() => {
                      showMenu(false);
                      opt.action();
                    }}
                  >
                    <span
                      className="mr-2.5 text-gray-700 dark:text-neutral-300"
                      aria-hidden
                    >
                      {opt.icon}
                    </span>
                    {opt.text}
                  </button>
                </li>
              );
            })}
          </ul>
        </Overlay>
      )}
    </>
  );
}
