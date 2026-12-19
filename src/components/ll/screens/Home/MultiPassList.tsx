import { memo, use, useEffect, useRef, useState } from 'react';

import { AlertSoundPlayer, createAlertSoundPlayer } from '@/alertSound';
import { isLLMP } from '@/api/itinerary';
import { Experience, FlexExperience } from '@/api/ll';
import { Park } from '@/api/resort';
import Screen from '@/components/Screen';
import Tab from '@/components/Tab';
import { Time } from '@/components/Time';
import BookingDateContext from '@/contexts/BookingDateContext';
import ClientsContext from '@/contexts/ClientsContext';
import ExperiencesContext, {
  RefreshStatus,
} from '@/contexts/ExperiencesContext';
import NavContext from '@/contexts/NavContext';
import ParkContext from '@/contexts/ParkContext';
import PlansContext from '@/contexts/PlansContext';
import RebookingContext from '@/contexts/RebookingContext';
import ResortContext from '@/contexts/ResortContext';
import ThemeContext from '@/contexts/ThemeContext';
import { DateTime, formatTime, parkDate, upcomingTimes } from '@/datetime';
import useSavedParty from '@/hooks/useSavedParty';
import useScreenState from '@/hooks/useScreenState';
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

const LP_MIN_STANDBY = 30;
const LP_MAX_LL_WAIT = 60;
const WATCH_MIN_MS = 1000;
const WATCH_MAX_MS = 3500;
const BACKOFF_INITIAL_MS = 4000;
const BACKOFF_MAX_MS = 16000;
export const STARRED_KEY = 'bg1.genie.tipBoard.starred';
export const STAR_WINDOWS_KEY = 'bg1.genie.tipBoard.starWindows';
const LIGHTNING_PICK = 'Lightning Pick';
const BOOKED = 'Booked';

export type WatchWindow = 'any' | 30 | 45 | 60;

const WATCH_WINDOWS: { value: WatchWindow; label: string }[] = [
  { value: 'any', label: 'Anytime' },
  { value: 30, label: '30m' },
  { value: 45, label: '45m' },
  { value: 60, label: '1h' },
];

export interface ExtFlexExp extends FlexExperience {
  booked: boolean;
  lp: boolean;
  starred: boolean;
  starRank?: number;
  watchWindow: WatchWindow;
}

type AutoRefreshStatus = 'idle' | 'watching' | 'retrying';

const sortSoonestAvailable = (a: FlexExperience, b: FlexExperience) =>
  Number(b?.flex?.available) - Number(a?.flex?.available) ||
  +(a?.flex?.nextAvailableTime ?? 86400) -
    +(b?.flex?.nextAvailableTime ?? 86400) ||
  a.name.toLowerCase().localeCompare(b.name.toLowerCase());

const isExperienced = (exp: ExtFlexExp) => exp.experienced && !exp.starred;

function sanitizeWatchWindows(raw: unknown): Record<string, WatchWindow> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, WatchWindow> = {};
  for (const [id, win] of Object.entries(raw as Record<string, unknown>)) {
    if (win === 'any' || win === 30 || win === 45 || win === 60) {
      out[id] = win;
    }
  }
  return out;
}

export default function MultiPassList({ ref }: HomeTabProps) {
  useSavedParty();
  const { ll } = use(ClientsContext);
  const { goTo } = use(NavContext);
  const { park } = use(ParkContext);
  const rebooking = use(RebookingContext);
  const { experiences, refreshExperiences, pollExperiences, loaderElem } =
    use(ExperiencesContext);
  const { bookingDate } = use(BookingDateContext);
  const initialTimeRef = useRef<Map<string, number | null>>(new Map());
  const scopeRef = useRef('');
  const prevExperiencesRef = useRef(experiences);
  const pollRef = useRef<
    (options?: { forceFresh?: boolean }) => Promise<RefreshStatus>
  >(async () => 'ok');
  const soundRef = useRef<AlertSoundPlayer | null>(null);
  const wakeLockRef = useRef<WakeLockController | null>(null);

  const getSound = () => (soundRef.current ??= createAlertSoundPlayer());
  const getWakeLock = () =>
    (wakeLockRef.current ??= createWakeLockController());

  const [starred, setStarred] = useState<Set<string>>(() => {
    const ids = kvdb.get<string[]>(STARRED_KEY) ?? [];
    return new Set(Array.isArray(ids) ? ids : []);
  });
  const [starWindows, setStarWindows] = useState<Record<string, WatchWindow>>(
    () =>
      sanitizeWatchWindows(
        kvdb.get<Record<string, WatchWindow>>(STAR_WINDOWS_KEY)
      )
  );
  const [isWatching, setIsWatching] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [pollPulseKey, setPollPulseKey] = useState(0);
  const [matchedRide, setMatchedRide] = useState<{
    message: string;
    experience: FlexExperience;
  } | null>(null);

  pollRef.current = async options => {
    if (pollExperiences) return pollExperiences(options);
    refreshExperiences();
    return 'ok';
  };

  useEffect(() => {
    return () => {
      void wakeLockRef.current?.release();
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, []);

  useEffect(() => {
    kvdb.set<string[]>(STARRED_KEY, [...starred]);
  }, [starred]);

  useEffect(() => {
    kvdb.set<Record<string, WatchWindow>>(STAR_WINDOWS_KEY, starWindows);
  }, [starWindows]);

  const today = parkDate();
  const isBookingToday = bookingDate === today;
  const { isActiveScreen } = useScreenState();
  const isModifying = !!rebooking.current;
  const modifiedBooking = rebooking.current;
  const dropTime = upcomingTimes(park.dropTimes)[0];
  const scopeKey = `${park.id}:${bookingDate}`;

  function snapshotStarred(ids: Iterable<string>, currentExps: Experience[]) {
    const expById = new Map(currentExps.map(e => [e.id, e]));
    const nextSnapshots = new Map<string, number | null>();
    for (const id of ids) {
      const exp = expById.get(id);
      const time = exp?.flex?.nextAvailableTime;
      nextSnapshots.set(id, time ? +time : null);
    }
    initialTimeRef.current = nextSnapshots;
  }

  function toggleStar(exp: { id: string; flex?: FlexExperience['flex'] }) {
    getSound().unlock();
    const removing = starred.has(exp.id);
    const next = new Set(starred);
    if (removing) {
      next.delete(exp.id);
      initialTimeRef.current.delete(exp.id);
    } else {
      next.add(exp.id);
      if (!isWatching) {
        snapshotStarred(next, experiences);
      }
      initialTimeRef.current.set(
        exp.id,
        exp.flex?.nextAvailableTime ? +exp.flex.nextAvailableTime : null
      );
    }
    setStarred(next);
    setMatchedRide(null);
    if (removing) {
      if (next.size === 0) {
        setIsWatching(false);
        setIsRetrying(false);
      }
    } else if (isBookingToday) {
      setIsRetrying(false);
      setIsWatching(true);
    }
  }

  function setWatchWindow(id: string, win: WatchWindow) {
    getSound().unlock();
    setStarWindows(prev => ({ ...prev, [id]: win }));
    setMatchedRide(null);
  }

  useEffect(() => {
    if (scopeRef.current !== scopeKey) {
      scopeRef.current = scopeKey;
      initialTimeRef.current = new Map();
      prevExperiencesRef.current = [];
      setIsWatching(false);
      setIsRetrying(false);
      setMatchedRide(null);
    }
  }, [scopeKey]);

  useEffect(() => {
    if (!isBookingToday || !isActiveScreen) {
      setIsWatching(false);
      setIsRetrying(false);
    }
  }, [isBookingToday, isActiveScreen]);

  useEffect(() => {
    if (!isWatching || !isBookingToday || !isActiveScreen) {
      setIsRetrying(false);
      return;
    }

    let cancelled = false;
    let timeoutId: number | undefined;
    let backoffMs = 0;
    let isInFlight = false;
    let pollGen = 0;

    const scheduleNext = (delayMs: number) => {
      if (cancelled || document.hidden) return;
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        void runPoll();
      }, delayMs);
    };

    const nextNormalDelay = () =>
      Math.floor(Math.random() * (WATCH_MAX_MS - WATCH_MIN_MS + 1)) +
      WATCH_MIN_MS;

    const runPoll = async (forceFresh = false) => {
      if (cancelled || document.hidden || (!forceFresh && isInFlight)) return;
      const gen = ++pollGen;
      isInFlight = true;
      setPollPulseKey(k => k + 1);
      const status = await pollRef.current({ forceFresh });
      if (cancelled || gen !== pollGen) return;
      isInFlight = false;

      if (status === 'ok') {
        backoffMs = 0;
        setIsRetrying(false);
        if (!document.hidden) {
          scheduleNext(nextNormalDelay());
        }
      } else {
        backoffMs =
          backoffMs === 0
            ? BACKOFF_INITIAL_MS
            : Math.min(backoffMs * 2, BACKOFF_MAX_MS);
        setIsRetrying(true);
        if (!document.hidden) {
          scheduleNext(backoffMs);
        }
      }
    };

    const onVisibilityChange = () => {
      if (cancelled) return;
      if (document.hidden) {
        window.clearTimeout(timeoutId);
        timeoutId = undefined;
        pollGen++;
        isInFlight = false;
      } else {
        backoffMs = 0;
        setIsRetrying(false);
        void runPoll(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) {
      void runPoll();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isWatching, isBookingToday, isActiveScreen]);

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

  // Evaluate starred rides on experience updates
  useEffect(() => {
    if (experiences.length === 0) return;
    const experiencesUpdated = prevExperiencesRef.current !== experiences;
    prevExperiencesRef.current = experiences;
    if (!experiencesUpdated || !isBookingToday || starred.size === 0) return;

    const now = +DateTime.now().time;
    const expById = new Map(experiences.map(e => [e.id, e]));
    const modifiedExpId = modifiedBooking?.experience.id;
    const modifiedStartSec = modifiedBooking
      ? +modifiedBooking.start.time
      : undefined;

    interface MatchCandidate {
      exp: FlexExperience;
      offeredSec: number;
      starRank: number;
      isCurrentModified: boolean;
      message: string;
    }

    const matches: MatchCandidate[] = [];
    let starRank = 0;

    for (const id of starred) {
      const exp = expById.get(id);
      if (!exp || !exp.flex) continue;
      starRank++;
      const flexExp = exp as FlexExperience;
      const nextTime = flexExp.flex.nextAvailableTime;
      const win = starWindows[id] ?? 'any';

      if (!nextTime) {
        // Sold-out rides become eligible for any subsequent drop
        initialTimeRef.current.set(id, null);
        continue;
      }

      const offeredSec = +nextTime;
      const isCurrentModified = isModifying && modifiedExpId === id;

      if (!initialTimeRef.current.has(id)) {
        initialTimeRef.current.set(id, offeredSec);
        // For Anytime on a non-modified open ride, initial arrival is only a snapshot
        if (win === 'any' && !isCurrentModified) continue;
      }

      if (win === 'any') {
        if (isCurrentModified && modifiedStartSec !== undefined) {
          if (offeredSec < modifiedStartSec) {
            matches.push({
              exp: flexExp,
              offeredSec,
              starRank,
              isCurrentModified: true,
              message: `${flexExp.name} improved to ${formatTime(nextTime)}!`,
            });
          }
        } else {
          const baseline = initialTimeRef.current.get(id);
          if (baseline === null) {
            matches.push({
              exp: flexExp,
              offeredSec,
              starRank,
              isCurrentModified: false,
              message: `${flexExp.name} just dropped ${formatTime(nextTime)}!`,
            });
          } else if (typeof baseline === 'number' && offeredSec < baseline) {
            matches.push({
              exp: flexExp,
              offeredSec,
              starRank,
              isCurrentModified: false,
              message: `${flexExp.name} moved earlier to ${formatTime(nextTime)}!`,
            });
          }
        }
      } else {
        const diff = offeredSec - now;
        if (diff >= -60 && diff <= win * 60) {
          matches.push({
            exp: flexExp,
            offeredSec,
            starRank,
            isCurrentModified,
            message: `${flexExp.name} is open at ${formatTime(nextTime)}!`,
          });
        }
      }
    }

    if (isWatching && isActiveScreen && matches.length > 0) {
      matches.sort(
        (a, b) =>
          +b.isCurrentModified - +a.isCurrentModified ||
          a.offeredSec - b.offeredSec ||
          a.starRank - b.starRank
      );
      const best = matches[0]!;
      setIsWatching(false);
      setIsRetrying(false);
      setMatchedRide({ message: best.message, experience: best.exp });
      void getSound().play();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);

      // Auto-open BookExperience whenever booking is enabled (never auto-submit)
      if (ll.rules.book) {
        goTo(<BookExperience experience={best.exp} />);
      }
    }
  }, [
    experiences,
    starred,
    starWindows,
    isBookingToday,
    isWatching,
    isActiveScreen,
    isModifying,
    modifiedBooking,
    ll,
    goTo,
  ]);

  function toggleWatching() {
    if (isWatching) {
      setIsWatching(false);
      setIsRetrying(false);
      void getWakeLock().release();
      return;
    }
    if (!isBookingToday) return;
    getSound().unlock();
    void getWakeLock().acquire();
    setMatchedRide(null);
    setIsRetrying(false);
    snapshotStarred(starred, experiences);
    setIsWatching(true);
  }

  const autoRefreshStatus: AutoRefreshStatus = !isWatching
    ? 'idle'
    : isRetrying
      ? 'retrying'
      : 'watching';

  return (
    <Tab
      title={<abbr title="Lightning Lane">LL</abbr>}
      buttons={
        <>
          {ll.rules.prebook && <BookingDateSelect />}
          <AutoRefreshPill
            status={autoRefreshStatus}
            pulseKey={pollPulseKey}
            disabled={!isBookingToday}
            onClick={toggleWatching}
          />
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
        starred={starred}
        starWindows={starWindows}
        toggleStar={toggleStar}
        setWatchWindow={setWatchWindow}
      />
      {matchedRide && (
        <div className="sticky bottom-2 z-10 mt-3 flex flex-col items-center gap-2 pointer-events-none">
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
        </div>
      )}
      {loaderElem}
    </Tab>
  );
}

function AutoRefreshPill({
  status,
  pulseKey,
  disabled,
  onClick,
}: {
  status: AutoRefreshStatus;
  pulseKey: number;
  disabled?: boolean;
  onClick: () => void;
}) {
  const isIdle = status === 'idle';
  const isRetrying = status === 'retrying';
  const label = isIdle ? 'Auto-Refresh' : isRetrying ? 'Retrying…' : 'Watching';
  const title = isIdle ? 'Start auto-refresh' : 'Stop auto-refresh';
  const pillColors = isIdle
    ? 'border-white/15 bg-[#1c1c1e]/90 text-neutral-300 hover:bg-[#262629]'
    : isRetrying
      ? 'border-[#ef4444]/65 bg-[#450a0a]/90 text-red-100'
      : 'border-[#22c55e]/55 bg-[#052e16]/90 text-emerald-100';

  return (
    <button
      type="button"
      data-testid="auto-refresh-pill"
      aria-pressed={!isIdle}
      disabled={disabled}
      onClick={onClick}
      title={title}
      style={{ minHeight: '42px', padding: '0 16px' }}
      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border text-sm font-semibold transition disabled:opacity-50 ${pillColors}`}
    >
      <span
        aria-hidden="true"
        data-testid="auto-refresh-dot"
        data-pulse-key={pulseKey}
        className="relative inline-flex h-3 w-3 shrink-0"
      >
        {isRetrying ? (
          <>
            <span className="animate-retry-pulse absolute inset-0 rounded-full bg-[#f87171] shadow-[0_0_12px_rgba(248,113,113,0.9)]" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[#ef4444] shadow-[0_0_12px_rgba(239,68,68,0.95)]" />
          </>
        ) : isIdle ? (
          <span className="relative inline-flex h-3 w-3 rounded-full bg-neutral-500" />
        ) : pulseKey > 0 ? (
          <>
            <span
              key={`ring-${pulseKey}`}
              className="animate-poll-ring absolute inset-0 rounded-full bg-[#4ade80] shadow-[0_0_12px_rgba(74,222,128,0.9)]"
            />
            <span
              key={`dot-${pulseKey}`}
              className="animate-poll-dot relative inline-flex h-3 w-3 rounded-full"
            />
          </>
        ) : (
          <span className="relative inline-flex h-3 w-3 rounded-full bg-[#22c55e]/60 shadow-[0_0_7px_rgba(34,197,94,0.5)]" />
        )}
      </span>
      <span>{label}</span>
    </button>
  );
}

const Experiences = memo(function Experiences({
  experiences,
  park,
  starred,
  starWindows,
  toggleStar,
  setWatchWindow,
}: {
  experiences: Experience[];
  park: Park;
  starred: Set<string>;
  starWindows: Record<string, WatchWindow>;
  toggleStar: (exp: { id: string; flex?: FlexExperience['flex'] }) => void;
  setWatchWindow: (id: string, win: WatchWindow) => void;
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
                {exp.starred && isBookingToday && (
                  <div
                    role="group"
                    aria-label={`Watch window for ${exp.name}`}
                    className="mt-2.5 flex flex-wrap items-center gap-1.5"
                  >
                    {WATCH_WINDOWS.map(({ value, label }) => {
                      const active = exp.watchWindow === value;
                      return (
                        <button
                          key={String(value)}
                          type="button"
                          aria-pressed={active}
                          onClick={e => {
                            e.stopPropagation();
                            setWatchWindow(exp.id, value);
                          }}
                          className={`rounded-full border px-2.5 py-0.5 text-xs transition ${
                            active
                              ? 'border-amber-400 bg-amber-400 text-black font-bold'
                              : 'border-white/15 bg-neutral-800/90 text-neutral-300 font-semibold hover:bg-neutral-700'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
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
        watchWindow: starWindows[exp.id] ?? 'any',
      };
    })
    .sort(
      (a, b) =>
        (a.starRank ?? Infinity) - (b.starRank ?? Infinity) ||
        sortSoonestAvailable(a, b)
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
