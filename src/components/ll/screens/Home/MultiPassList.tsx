import { memo, use, useEffect, useRef, useState } from 'react';

import { isLLMP } from '@/api/itinerary';
import { Experience, FlexExperience } from '@/api/ll';
import { Park } from '@/api/resort';
import Screen from '@/components/Screen';
import Tab from '@/components/Tab';
import { Time } from '@/components/Time';
import BookingDateContext from '@/contexts/BookingDateContext';
import ClientsContext from '@/contexts/ClientsContext';
import ExperiencesContext from '@/contexts/ExperiencesContext';
import NavContext from '@/contexts/NavContext';
import ParkContext from '@/contexts/ParkContext';
import PlansContext from '@/contexts/PlansContext';
import RebookingContext from '@/contexts/RebookingContext';
import ResortContext from '@/contexts/ResortContext';
import ThemeContext from '@/contexts/ThemeContext';
import { DateTime, parkDate, upcomingTimes } from '@/datetime';
import useSavedParty from '@/hooks/useSavedParty';
import CheckmarkIcon from '@/icons/CheckmarkIcon';
import DropIcon from '@/icons/DropIcon';
import { IconProps } from '@/icons/Icon';
import LightningIcon from '@/icons/LightningIcon';
import StarIcon from '@/icons/StarIcon';
import kvdb from '@/kvdb';
import { WakeLockController, createWakeLockController } from '@/wakeLock';

import RebookingHeader from '../../RebookingHeader';
import BookExperience from '../BookExperience';
import { HomeTabProps } from '../Home';
import RefreshButton from '../RefreshButton';
import BookingDateSelect from './BookingDateSelect';
import LLButton from './LLButton';
import LLTime from './LLTime';
import Legend, { Symbol } from './Legend';
import ParkSelect from './ParkSelect';
import StandbyTime from './StandbyTime';
import TimeBanner from './TimeBanner';
import useSort, { Sorter } from './useSort';

const LP_MIN_STANDBY = 30;
const LP_MAX_LL_WAIT = 60;
const WATCH_MIN_MS = 2000;
const WATCH_MAX_MS = 5000;
export const STARRED_KEY = 'bg1.genie.tipBoard.starred';
const LIGHTNING_PICK = 'Lightning Pick';
const BOOKED = 'Booked';

export interface ExtFlexExp extends FlexExperience {
  booked: boolean;
  lp: boolean;
  starred: boolean;
  starRank?: number;
}

const isExperienced = (exp: ExtFlexExp) => exp.experienced && !exp.starred;

function getAudioContextClass(): typeof AudioContext | undefined {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  );
}

function unlockAlertAudio(existing: AudioContext | null): AudioContext | null {
  try {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return null;
    const ctx = existing ?? new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return existing;
  }
}

function playAlertBeep(existing: AudioContext | null) {
  try {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return;
    const ctx = existing ?? new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      if (!existing) ctx.close().catch(() => {});
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio errors if blocked by browser
  }
}

export default function MultiPassList({ ref }: HomeTabProps) {
  useSavedParty();
  const { ll } = use(ClientsContext);
  const { goTo } = use(NavContext);
  const { park } = use(ParkContext);
  const rebooking = use(RebookingContext);
  const { experiences, refreshExperiences, loaderElem } =
    use(ExperiencesContext);
  const { bookingDate } = use(BookingDateContext);
  const { sortType, sorter, SortSelect } = useSort();
  const firstUpdate = useRef(true);
  const soldOutRef = useRef<Set<string>>(new Set());
  const scopeRef = useRef('');
  const prevExperiencesRef = useRef(experiences);
  const refreshRef = useRef(refreshExperiences);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<WakeLockController | null>(null);

  const getWakeLock = () =>
    (wakeLockRef.current ??= createWakeLockController());

  const [starred, setStarred] = useState<Set<string>>(() => {
    const ids = kvdb.get<string[]>(STARRED_KEY) ?? [];
    return new Set(Array.isArray(ids) ? ids : []);
  });
  const [maxWaitMin, setMaxWaitMin] = useState<number>(30);
  const [isWatching, setIsWatching] = useState(false);
  const [matchedRide, setMatchedRide] = useState<{
    message: string;
    experience: FlexExperience;
  } | null>(null);

  useEffect(() => {
    refreshRef.current = refreshExperiences;
  }, [refreshExperiences]);

  useEffect(() => {
    return () => {
      void wakeLockRef.current?.release();
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, []);

  useEffect(() => {
    kvdb.set<string[]>(STARRED_KEY, [...starred]);
  }, [starred]);

  function toggleStar({ id }: { id: string }) {
    setStarred(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setMatchedRide(null);
  }

  useEffect(() => {
    if (!firstUpdate.current) ref.current?.scroll(0, 0);
  }, [sortType, ref]);

  useEffect(() => {
    firstUpdate.current = false;
  }, []);

  const today = parkDate();
  const isBookingToday = bookingDate === today;
  const isModifying = !!rebooking.current;
  const dropTime = upcomingTimes(park.dropTimes)[0];
  const scopeKey = `${park.id}:${bookingDate}`;

  useEffect(() => {
    if (scopeRef.current !== scopeKey) {
      scopeRef.current = scopeKey;
      soldOutRef.current = new Set();
      prevExperiencesRef.current = [];
      setIsWatching(false);
      setMatchedRide(null);
    }
  }, [scopeKey]);

  useEffect(() => {
    if (starred.size === 0 || !isBookingToday) {
      setIsWatching(false);
    }
  }, [starred.size, isBookingToday]);

  useEffect(() => {
    if (!isWatching || !isBookingToday || starred.size === 0) return;

    let timeoutId: number;
    let cancelled = false;

    const scheduleNext = () => {
      const delay =
        Math.floor(Math.random() * (WATCH_MAX_MS - WATCH_MIN_MS + 1)) +
        WATCH_MIN_MS;
      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        refreshRef.current();
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [isWatching, isBookingToday, starred.size]);

  useEffect(() => {
    const wakeLock = getWakeLock();
    if (!isWatching) {
      void wakeLock.release();
      return;
    }
    void wakeLock.acquire();
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void wakeLock.acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isWatching]);

  // Evaluate starred rides on experience updates (in star priority order)
  useEffect(() => {
    if (experiences.length === 0) return;
    const experiencesUpdated = prevExperiencesRef.current !== experiences;
    prevExperiencesRef.current = experiences;
    if (!experiencesUpdated || !isBookingToday || starred.size === 0) return;

    const now = +DateTime.now().time;
    const maxWaitSec = maxWaitMin * 60;
    const expById = new Map(experiences.map(e => [e.id, e]));
    const nextSoldOut = new Set<string>();

    let hit: FlexExperience | undefined;
    let wasSoldOutHit = false;

    for (const id of starred) {
      const exp = expById.get(id);
      if (!exp || !exp.flex) continue;
      const flexExp = exp as FlexExperience;
      const nextTime = flexExp.flex.nextAvailableTime;

      if (!nextTime) {
        nextSoldOut.add(id);
        continue;
      }

      const wasSoldOut = soldOutRef.current.has(id);
      const diff = +nextTime - now;
      const inWindow = diff >= -60 && diff <= maxWaitSec;

      if (!hit && (inWindow || wasSoldOut)) {
        hit = flexExp;
        wasSoldOutHit = wasSoldOut && !inWindow;
      }
    }

    soldOutRef.current = nextSoldOut;

    if (isWatching && hit) {
      const message = wasSoldOutHit
        ? `${hit.name} just dropped a time!`
        : `${hit.name} is available within ${maxWaitMin} min!`;
      setIsWatching(false);
      setMatchedRide({ message, experience: hit });
      playAlertBeep(audioCtxRef.current);
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);

      // Auto-open BookExperience if eligible while watching
      const canBookNow =
        ll.rules.book &&
        (isModifying || !ll.nextBookTime || now >= +ll.nextBookTime);

      if (canBookNow) {
        goTo(<BookExperience experience={hit} />);
      }
    }
  }, [
    experiences,
    starred,
    maxWaitMin,
    isBookingToday,
    isWatching,
    isModifying,
    ll,
    goTo,
  ]);

  function toggleWatching() {
    if (isWatching) {
      setIsWatching(false);
      void getWakeLock().release();
      return;
    }
    audioCtxRef.current = unlockAlertAudio(audioCtxRef.current);
    void getWakeLock().acquire();
    setMatchedRide(null);
    const expById = new Map(experiences.map(e => [e.id, e]));
    const initialSoldOut = new Set<string>();
    for (const id of starred) {
      const exp = expById.get(id);
      if (exp?.flex && !exp.flex.nextAvailableTime) {
        initialSoldOut.add(id);
      }
    }
    soldOutRef.current = initialSoldOut;
    setIsWatching(true);
    refreshExperiences();
  }

  const parkStarredCount = experiences.filter(
    exp => !!exp.flex && starred.has(exp.id)
  ).length;
  const watchingCount = parkStarredCount || starred.size;

  return (
    <Tab
      title={<abbr title="Lightning Lane">LL</abbr>}
      buttons={
        <>
          {ll.rules.prebook && <BookingDateSelect />}
          <SortSelect />
          <ParkSelect />
          <RefreshButton
            name="Experiences"
            onClick={() => {
              setMatchedRide(null);
              refreshExperiences();
            }}
          />
        </>
      }
      subhead={
        <>
          <RebookingHeader />
          {bookingDate === today && (
            <TimeBanner bookTime={ll.nextBookTime} dropTime={dropTime} />
          )}
        </>
      }
      ref={ref}
    >
      <Experiences
        experiences={experiences}
        park={park}
        sorter={sorter}
        starred={starred}
        toggleStar={toggleStar}
      />
      {((starred.size > 0 && isBookingToday) || matchedRide) && (
        <div className="sticky bottom-2 z-10 mt-3 flex flex-col items-center gap-2 pointer-events-none">
          {matchedRide && (
            <div
              role="status"
              className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full border border-emerald-400 bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg dark:bg-emerald-950/95 dark:text-emerald-100"
            >
              <span className="truncate">⚡ {matchedRide.message}</span>
              {ll.rules.book && (
                <button
                  onClick={() =>
                    goTo(<BookExperience experience={matchedRide.experience} />)
                  }
                  className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-900"
                >
                  Book
                </button>
              )}
              <button
                onClick={() => setMatchedRide(null)}
                className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}
          {starred.size > 0 && isBookingToday && (
            <div
              data-testid="watching-pill"
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-100/95 px-3 py-1.5 text-xs font-semibold text-amber-950 shadow-lg backdrop-blur-md dark:border-amber-400/60 dark:bg-neutral-900/95 dark:text-amber-200"
            >
              <span
                aria-label={`Watching ${watchingCount} ride${watchingCount > 1 ? 's' : ''}`}
              >
                ★ {watchingCount}
              </span>
              {isModifying && (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900 dark:text-amber-300">
                  Mod
                </span>
              )}
              <label className="flex items-center gap-1">
                <span className="sr-only">Alert within</span>
                <select
                  aria-label="Alert within"
                  value={maxWaitMin}
                  onChange={e => {
                    setMaxWaitMin(Number(e.target.value));
                    setMatchedRide(null);
                  }}
                  className="rounded-full border border-amber-400/70 bg-white px-2 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-400/50 dark:bg-neutral-800 dark:text-amber-100"
                >
                  <option value={15}>≤ 15m</option>
                  <option value={30}>≤ 30m</option>
                  <option value={45}>≤ 45m</option>
                  <option value={60}>≤ 60m</option>
                  <option value={90}>≤ 90m</option>
                </select>
              </label>
              <button
                type="button"
                onClick={toggleWatching}
                title={isWatching ? 'Stop auto-watch' : 'Start auto-watch'}
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold transition ${
                  isWatching
                    ? 'bg-amber-400 text-black animate-pulse'
                    : 'bg-amber-400 text-black'
                }`}
              >
                {isWatching ? 'Watching…' : 'Watch'}
              </button>
            </div>
          )}
        </div>
      )}
      {loaderElem}
    </Tab>
  );
}

const Experiences = memo(function Experiences({
  experiences,
  park,
  sorter,
  starred,
  toggleStar,
}: {
  experiences: Experience[];
  park: Park;
  sorter: Sorter;
  starred: Set<string>;
  toggleStar: (exp: { id: string }) => void;
}) {
  const { ll } = use(ClientsContext);
  const { goTo } = use(NavContext);
  const theme = use(ThemeContext);
  const resort = use(ResortContext);
  const { plans } = use(PlansContext);
  const { bookingDate } = use(BookingDateContext);
  const today = parkDate();
  const isBookingToday = bookingDate === today;
  const dropTime = isBookingToday
    ? upcomingTimes(park.dropTimes)[0]
    : park.dropTimes[0];
  const now = +DateTime.now().time;

  const showLightningPickDesc = () => goTo(<LightningPickDesc />);
  const showDropTimeDesc = (exp?: Experience) =>
    goTo(
      <DropTimeDesc
        park={park}
        experience={exp}
        isBookingToday={isBookingToday}
      />
    );
  const showBookedDesc = () => goTo(<BookedDesc />);

  const LLButtonOrTime = ll.rules.book ? LLButton : LLTime;

  const ExperienceList = ({
    experiences,
    type,
  }: {
    experiences: ExtFlexExp[];
    type: string;
  }) => (
    <ul className="space-y-2.5 pt-2" data-testid={type}>
      {experiences.map(exp => {
        const nextDropTime = isBookingToday
          ? upcomingTimes(exp.dropTimes ?? [])[0]
          : exp.dropTimes?.[0];
        return (
          <li
            key={exp.id}
            className={
              exp.starred
                ? 'rounded-xl border-2 border-amber-400/80 bg-amber-50/40 p-3 shadow-xs dark:border-amber-400/75 dark:bg-amber-950/20'
                : 'rounded-xl border border-black/10 bg-white p-3 shadow-xs dark:border-white/10 dark:bg-[#1c1c1e]'
            }
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-x-2">
                  <StarButton experience={exp} toggleStar={toggleStar} />
                  {exp.starRank && (
                    <span
                      aria-label={`Priority ${exp.starRank}`}
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-xs font-bold leading-none ${
                        exp.starRank === 1
                          ? 'bg-amber-400 text-black'
                          : exp.starRank === 2
                            ? 'bg-amber-400/75 text-black dark:border dark:border-amber-400/60 dark:bg-amber-500/30 dark:text-amber-200'
                            : 'bg-amber-200/80 text-amber-950 dark:border dark:border-amber-400/40 dark:bg-neutral-800 dark:text-amber-300'
                      }`}
                    >
                      #{exp.starRank}
                    </span>
                  )}
                  <h3 className="flex-1 min-w-0 mt-0 text-base font-semibold leading-snug truncate text-black dark:text-[#fcf6e3]">
                    {exp.name}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2 pl-1">
                  <StandbyTime experience={exp} average={!isBookingToday} />
                  {exp.lp ? (
                    <InfoButton
                      name={LIGHTNING_PICK}
                      icon={LightningIcon}
                      onClick={showLightningPickDesc}
                    />
                  ) : nextDropTime ? (
                    nextDropTime.equals(dropTime) ? (
                      <InfoButton
                        name="Next Drop"
                        icon={DropIcon}
                        onClick={() => showDropTimeDesc(exp)}
                      />
                    ) : (
                      <InfoButton
                        name="Future Drop"
                        icon={DropIcon}
                        onClick={() => showDropTimeDesc(exp)}
                        className="opacity-50"
                      />
                    )
                  ) : null}
                  {exp.booked && (
                    <InfoButton
                      name={BOOKED}
                      icon={CheckmarkIcon}
                      onClick={showBookedDesc}
                    />
                  )}
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-end gap-1">
                <LLButtonOrTime experience={exp} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );

  const bookedIds = new Set(
    plans
      .filter(isLLMP)
      .filter(b => b.start.date === bookingDate)
      .map(b => b.experience.id)
  );
  const parkFlexExps = experiences.filter(
    (exp): exp is FlexExperience => !!exp.flex
  );
  const parkFlexIds = new Set(parkFlexExps.map(e => e.id));
  const starRankById = new Map<string, number>();
  let rank = 0;
  for (const id of starred) {
    if (parkFlexIds.has(id)) {
      starRankById.set(id, ++rank);
    }
  }

  const flexExps: ExtFlexExp[] = parkFlexExps
    .map(exp => {
      const standby = exp.standby.waitTime || 0;
      const { nextAvailableTime } = exp.flex ?? {};
      const priorityLevel = Math.trunc(exp.priority || 4);
      const starRank = starRankById.get(exp.id);
      return {
        ...exp,
        booked: bookedIds.has(exp.id),
        lp:
          isBookingToday &&
          !!nextAvailableTime &&
          standby >= LP_MIN_STANDBY &&
          priorityLevel < 3 &&
          +nextAvailableTime - now <=
            Math.min(LP_MAX_LL_WAIT, ((4 - priorityLevel) / 3) * standby) * 60,
        starred: starRank !== undefined,
        starRank,
      };
    })
    .sort(
      (a, b) =>
        (a.starRank ?? Infinity) - (b.starRank ?? Infinity) ||
        +!a.lp - +!b.lp ||
        sorter(a, b)
    );
  const unexperienced = flexExps.filter(exp => !isExperienced(exp));
  const experienced = flexExps
    .filter(isExperienced)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <ExperienceList experiences={unexperienced} type="unexperienced" />
      {experienced.length > 0 && (
        <>
          <h2
            className={`-mx-3 mt-4 px-3 py-1 text-sm uppercase text-center ${theme.bg} text-white`}
          >
            Experienced or Expired
          </h2>
          <ExperienceList experiences={experienced} type="experienced" />
        </>
      )}
      {flexExps.length > 0 && (
        <>
          <Legend title="Symbols">
            <Symbol
              sym={<LightningIcon themed />}
              def={LIGHTNING_PICK}
              onInfo={showLightningPickDesc}
            />
            {park.dropTimes.length > 0 && (
              <Symbol
                sym={
                  <div className="flex gap-x-1">
                    <DropIcon themed /> /{' '}
                    <DropIcon themed className="opacity-50" />
                  </div>
                }
                def="Next/Future Drop"
                onInfo={showDropTimeDesc}
              />
            )}
            <Symbol
              sym={<CheckmarkIcon themed />}
              def={BOOKED}
              onInfo={showBookedDesc}
            />
          </Legend>
          {!isBookingToday && (
            <p className="text-sm">
              Standby times for future dates are monthly averages (source:{' '}
              <a
                href={`https://www.thrill-data.com/waits/park/${resort.id.toLowerCase()}/${park.name.toLowerCase().replaceAll(' ', '-')}/`}
                target="_blank"
                rel="noreferrer"
                className="whitespace-nowrap"
              >
                Thrill Data
              </a>
              ) meant to assist you in selecting your initial{' '}
              <abbr title="Lightning Lanes">LLs</abbr>. They are not wait time
              estimates for this particular day.
            </p>
          )}
        </>
      )}
    </>
  );
});

function InfoButton({
  name,
  icon: Icon,
  onClick,
  className,
}: {
  name: string;
  icon: React.FunctionComponent<IconProps>;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      title={`${name} (more info)`}
      className={`p-1 ${className ?? ''}`}
      onClick={onClick}
    >
      <Icon themed />
    </button>
  );
}

function StarButton({
  experience,
  toggleStar,
}: {
  experience: ExtFlexExp;
  toggleStar: (exp: ExtFlexExp) => void;
}) {
  return (
    <button
      title={`${experience.starred ? 'Remove from' : 'Add to'} Favorites`}
      className={`-ml-1.5 -my-1.5 p-2 shrink-0 ${experience.starred ? 'text-amber-500 dark:text-amber-400' : 'text-gray-400 dark:text-neutral-600'}`}
      onClick={() => toggleStar(experience)}
    >
      <StarIcon />
    </button>
  );
}

function LightningPickDesc() {
  return (
    <Screen title={LIGHTNING_PICK}>
      <p>
        When an attraction with a long standby wait has a Lightning Lane return
        time in the near future, it's highlighted as a Lightning Pick. Book
        these quick before they're gone!
      </p>
    </Screen>
  );
}

function DropTimeDesc({
  park,
  experience,
  isBookingToday,
}: {
  park: Park;
  experience?: Experience;
  isBookingToday?: boolean;
}) {
  const resort = use(ResortContext);
  const dropTime = upcomingTimes(experience?.dropTimes ?? [])[0];
  const parks = resort.parks
    .filter(p => p.dropTimes.length > 0)
    .sort((a, b) => (a === park ? -1 : b === park ? 1 : 0));
  return (
    <Screen title="Upcoming Drop">
      <p>
        {experience ? <b>{experience.name}</b> : <>This attraction</>} may be
        part of{' '}
        {!isBookingToday ? (
          <>a day-of</>
        ) : dropTime ? (
          <>
            the <Time time={dropTime} className="font-semibold" />
          </>
        ) : (
          <>an upcoming</>
        )}{' '}
        drop of additional Lightning Lane inventory, with earlier return times
        than what's currently being offered. Availability varies but is always
        limited, so be sure you're ready to book when the drop time arrives!
      </p>
      {parks.map(park => {
        const [nextDropTime] = upcomingTimes(park.dropTimes);
        return (
          <div
            className={`mt-5 rounded-sm overflow-hidden ${park.theme.bg}`}
            key={park.id}
          >
            <h2
              className={`mt-0 py-1 ${park.theme.bg} text-white text-base text-center`}
            >
              {park.name}
            </h2>
            <div className="flex flex-col px-2 pb-3 bg-white/90">
              {resort.dropExperiences(park).map(exp => {
                const upcoming = new Set(upcomingTimes(exp.dropTimes ?? []));
                return (
                  <div key={exp.id}>
                    <h3 className="mt-3">{exp.name}</h3>
                    <ul className="flex flex-wrap gap-y-2 mt-1 leading-tight">
                      {exp.dropTimes?.map(time => {
                        const isNextDrop =
                          isBookingToday && time.equals(nextDropTime);
                        return (
                          <li className="min-w-[6em] text-center" key={+time}>
                            <div
                              className={`${isNextDrop ? `${park.theme.text} font-bold` : upcoming.has(time) || !isBookingToday ? 'font-semibold' : 'text-gray-500'}`}
                            >
                              <Time time={time} />
                            </div>
                            {isNextDrop ? (
                              <div
                                className={`rounded-xs ${park.theme.bg} text-white/90 text-xs font-semibold text-center uppercase`}
                              >
                                next
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </Screen>
  );
}

function BookedDesc() {
  return (
    <Screen title={BOOKED}>
      <p>
        You currently have a Lightning Lane reservation for this attraction.
      </p>
    </Screen>
  );
}
