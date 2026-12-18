import { useEffect, useRef, useState } from 'react';

import NavContext, { NavError } from '@/contexts/NavContext';
import ScreensContext, { Screens } from '@/contexts/ScreensContext';

let keyInc = 0;
const nextKey = () => ++keyInc;

const getHashPos = () => Number(location.hash.slice(1)) || 0;

let hashChanged = () => undefined as void;

export default function NavProvider({
  children,
}: {
  children: React.JSX.Element;
}) {
  const [screens, setScreens] = useState<Screens>({ activeScreen: children });
  const [activePos, setActivePos] = useState(0);
  const posRef = useRef(0);
  const stack = useRef<{ elem: React.JSX.Element; key: number }[]>([
    { elem: children, key: 0 },
  ]);
  const nav = useRef({
    goTo(elem: React.JSX.Element, options?: { replace?: boolean }) {
      const curPos = Math.max(getHashPos(), posRef.current);
      if (options?.replace) {
        const key = stack.current[curPos]?.key ?? nextKey();
        stack.current[curPos] = { elem, key };
        setScreens(screens => ({ ...screens, activeScreen: elem }));
      } else {
        const nextPos = curPos + 1;
        stack.current = stack.current.slice(0, nextPos);
        const key = nextKey();
        stack.current[nextPos] = { elem, key };
        posRef.current = nextPos;
        try {
          location.hash = `#${nextPos}`;
        } catch {
          // Ignore hash assignment failures in restricted contexts
        }
        setActivePos(nextPos);
        setScreens({
          activeScreen: elem,
          prevScreen: stack.current[nextPos - 1]?.elem,
        });
      }
    },
    goBack<P, C extends React.FC<P>>({
      screen: Screen,
      props,
    }: { screen?: C; props?: Partial<P> } = {}) {
      const promise = new Promise<void>(resolve => {
        hashChanged = () => {
          resolve();
          hashChanged = () => undefined;
        };
      });
      const curPos = Math.max(getHashPos(), posRef.current);
      if (!Screen) {
        if (getHashPos() === 0 && curPos > 0) {
          const prevPos = curPos - 1;
          posRef.current = prevPos;
          setActivePos(prevPos);
          setScreens({
            activeScreen: stack.current[prevPos]?.elem ?? <div />,
            prevScreen: stack.current[prevPos - 1]?.elem,
          });
          hashChanged();
          return promise;
        }
        history.back();
        return promise;
      }
      for (let i = curPos - 1; i >= 0; --i) {
        const item = stack.current[i];
        if (item?.elem.type === Screen) {
          if (props) {
            const newProps = { ...item.elem.props, ...props };
            item.elem = <Screen {...newProps} />;
          }
          if (getHashPos() === 0) {
            posRef.current = i;
            setActivePos(i);
            setScreens({
              activeScreen: item.elem,
              prevScreen: stack.current[i - 1]?.elem,
            });
            hashChanged();
            return promise;
          }
          history.go(i - curPos);
          return promise;
        }
      }
      throw new NavError(`No previous ${Screen.name} screen`);
    },
  });

  useEffect(() => {
    function onHashChange() {
      hashChanged();
      const hashPos = getHashPos();
      if (hashPos >= stack.current.length) {
        history.back();
      } else {
        posRef.current = hashPos;
        setActivePos(hashPos);
        setScreens({
          activeScreen: stack.current[hashPos]?.elem ?? <div />,
          prevScreen: stack.current[hashPos - 1]?.elem,
        });
      }
    }

    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }

    try {
      location.replace('#0');
    } catch {
      // Ignore replace failures
    }
    addEventListener('hashchange', onHashChange);
    addEventListener('beforeunload', onBeforeUnload);
    return () => {
      removeEventListener('hashchange', onHashChange);
      removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  const pos = Math.min(
    Math.max(getHashPos(), activePos),
    stack.current.length - 1
  );
  return (
    <NavContext value={nav.current}>
      <ScreensContext value={screens}>
        {stack.current.slice(0, pos + 1).map(({ elem, key }, idx) => {
          const hidden = idx !== pos;
          return (
            <article key={key} hidden={hidden}>
              {elem}
            </article>
          );
        })}
      </ScreensContext>
    </NavContext>
  );
}
