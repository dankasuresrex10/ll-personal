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

import RebookingHeader from '../../RebookingHeader';
import BookExperience from '../BookExperience';
import { HomeTabProps } from '../Home';
import RefreshButton from '../RefreshButton';
import BookingDateSelect from './BookingDateSelect';
import LLButton from './LLButton';
import LLTime from './LLTime';
import LabeledItem from './LabeledItem';
import Legend, { Symbol } from './Legend';
import ParkSelect from './ParkSelect';
import StandbyTime from './StandbyTime';
import TimeBanner from './TimeBanner';
import useSort, { Sorter } from './useSort';

const LP_MIN_STANDBY = 30;
const LP_MAX_LL_WAIT = 60;
export const STARRED_KEY = 'bg1.genie.tipBoard.starred';
const LIGHTNING_PICK = 'Lightning Pick';
const BOOKED = 'Booked';

export interface ExtFlexExp extends FlexExperience {
  booked: boolean;
  lp: boolean;
  starred: boolean;
}

const isExperienced = (exp: ExtFlexExp) => exp.experienced && !exp.starred;

function playAlertBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio errors if blocked by browser
  }
}

function DarkModeButton() {
  const [dark, setDark] = useState(() => {
    const saved = kvdb.get<boolean>('bg1.darkMode') ?? false;
    if (saved) document.documentElement.classList.add('dark');
    return saved;
  });

  function toggle() {
    const next = !dark;
    setDark(next);
    kvdb.set('bg1.darkMode', next);
    document.documentElement.classList.toggle('dark', next);
  }

  return (
    <button
      onClick={toggle}
      title={dark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className="px-2 py-1 rounded bg-white/20 text-white text-sm font-semibold"
    >
      {dark ? '☀️' : '🌙'}
    </button>
  );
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
  const armedRef = useRef(false);

  const [starred, setStarred] = useState<Set<string>>(() => {
    const ids = kvdb.get<string[]>(STARRED_KEY) ?? [];
    return new Set(Array.isArray(ids) ? ids : []);
  });
  const [maxWaitMin, setMaxWaitMin] = useState<number>(30);
  const [stopSignal, setStopSignal] = useState(0);
  const [matchedRide, setMatchedRide] = useState<string | null>(null);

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

  // Check starred rides on every experience update (in insertion/star order)
  useEffect(() => {
    if (!isBookingToday || starred.size === 0) return;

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

    if (hit) {
      setMatchedRide(
        wasSoldOutHit
          ? `${hit.name} just dropped a time!`
          : `${hit.name} is available within ${maxWaitMin} min!`
      );
      setStopSignal(s => s + 1); // Stop RefreshButton immediately
      playAlertBeep();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);

      // Auto-tap into the Offer/Confirm screen if eligible & refresh was armed
      const canBookNow =
        ll.rules.book &&
        (isModifying || !ll.nextBookTime || now >= +ll.nextBookTime);

      if (armedRef.current && canBookNow) {
        armedRef.current = false;
        goTo(<BookExperience experience={hit} />);
      }
    }
  }, [
    experiences,
    starred,
    maxWaitMin,
    isBookingToday,
    isModifying,
    ll,
    goTo,
  ]);

  return (
    <Tab
      title={<abbr title="Lightning Lane">LL</abbr>}
      buttons={
        <>
          {ll.rules.prebook && <BookingDateSelect />}
          <SortSelect />
          <ParkSelect />
          <DarkModeButton />
          <RefreshButton
            name="Experiences"
            onClick={() => {
              armedRef.current = true;
              setMatchedRide(null);
              refreshExperiences();
            }}
            stopSignal={stopSignal}
          />
        </>
      }
      subhead={
        <>
          <RebookingHeader />
          {bookingDate === today && (
            <TimeBanner bookTime={ll.nextBookTime} dropTime={dropTime} />
          )}
          {starred.size > 0 && isBookingToday && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-amber-100 text-amber-950 text-xs font-semibold border-b border-amber-300">
              <span>
                ★ Watching {starred.size} ride{starred.size > 1 ? 's' : ''}
              </span>
              <label className="flex items-center gap-1">
                <span>Alert within:</span>
                <select
                  value={maxWaitMin}
                  onChange={e => {
                    setMaxWaitMin(Number(e.target.value));
                    setMatchedRide(null);
                  }}
                  className="bg-white border border-amber-400 rounded px-1 py-0.5 text-xs"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                  <option value={90}>90 min</option>
                </select>
              </label>
            </div>
          )}
          {matchedRide && (
            <div className="flex items-center justify-between px-3 py-2 bg-green-600 text-white text-sm font-bold">
              <span>⚡ {matchedRide}</span>
              <button
                onClick={() => setMatchedRide(null)}
                className="ml-2 px-2 py-0.5 bg-white/20 rounded text-xs"
              >
                Dismiss
              </button>
            </div>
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
    <ul className="dividers" data-testid={type}>
      {experiences.map(exp => {
        const nextDropTime = isBookingToday
          ? upcomingTimes(exp.dropTimes ?? [])[0]
          : exp.dropTimes?.[0];
        return (
          <li key={exp.id + (exp.starred ? '*' : '')}>
            <div className="flex items-center gap-x-2">
              <StarButton experience={exp} toggleStar={toggleStar} />
              <h3 className="flex-1 mt-0 text-lg font-semibold leading-tight truncate">
                {exp.name}
              </h3>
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
            <div className="flex flex-wrap gap-1.5 mt-2">
              <StandbyTime experience={exp} average={!isBookingToday} />
              <LabeledItem label="LL">
                <LLButtonOrTime experience={exp} />
              </LabeledItem>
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
  const flexExps: ExtFlexExp[] = experiences
    .filter((exp): exp is FlexExperience => !!exp.flex)
    .map(exp => {
      const standby = exp.standby.waitTime || 0;
      const { nextAvailableTime } = exp.flex ?? {};
      const priorityLevel = Math.trunc(exp.priority || 4);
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
        starred: starred.has(exp.id),
      };
    })
    .sort(
      (a, b) => +!a.starred - +!b.starred || +!a.lp - +!b.lp || sorter(a, b)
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
            className={`-mx-3 px-3 py-1 text-sm uppercase text-center ${theme.bg} text-white`}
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
      className={`-mx-2 px-2 ${className ?? ''}`}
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
      className={`-m-2 p-2 ${experience.starred ? 'text-amber-400' : 'text-gray-300'}`}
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
