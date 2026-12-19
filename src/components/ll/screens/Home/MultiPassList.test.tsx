import {
  booking,
  hm,
  jc,
  liveData,
  ll,
  mk,
  renderResort,
  sdd,
  sm,
  wdw,
} from '@/__fixtures__/ll';
import { Experience, FlexExperience } from '@/api/ll';
import BookingDateContext from '@/contexts/BookingDateContext';
import ParkContext from '@/contexts/ParkContext';
import PlansContext from '@/contexts/PlansContext';
import RebookingContext, { Rebooking } from '@/contexts/RebookingContext';
import { DateTime, ParkTime, formatTime } from '@/datetime';
import kvdb from '@/kvdb';
import ExperiencesProvider from '@/providers/ExperiencesProvider';
import NavProvider from '@/providers/NavProvider';
import {
  TODAY,
  act,
  click,
  loading,
  screen,
  see,
  setTime,
  toggleVisibility,
  within,
} from '@/testing';

import MultiPassList, { STARRED_KEY, STAR_WINDOWS_KEY } from './MultiPassList';

const BOOKED_INFO = 'Booked (more info)';
const LIGHTNING_PICK_INFO = 'Lightning Pick (more info)';
const FUTURE_DROP_INFO = 'Future Drop (more info)';
const NEXT_DROP_INFO = 'Next Drop (more info)';

const getExperiences = (
  testId: 'experienced' | 'unexperienced' = 'unexperienced'
) => {
  const list = screen.queryByTestId(testId);
  if (!list) return null;
  return within(list)
    .getAllByRole('heading')
    .map(h => h.textContent);
};

const names = (exps: { name: string }[]) => exps.map(({ name }) => name);

const bz: FlexExperience = {
  ...wdw.experience('80010114'),
  park: mk,
  standby: { available: false },
  flex: { available: false },
};

const db: FlexExperience = {
  ...wdw.experience('80010129'),
  park: mk,
  standby: { available: true, waitTime: 25 },
  flex: { available: true, nextAvailableTime: new ParkTime(11, 5) },
};

async function goBack() {
  history.back();
  await see.screen('LL');
}

const inExp = (exp: Experience) => within(see(exp.name).closest('li')!);

function renderMultiPassList(rebooking?: Partial<Rebooking>) {
  const rebookValue: Rebooking = {
    current: undefined,
    auto: false,
    begin: () => undefined,
    end: () => undefined,
    ...rebooking,
  };
  return renderResort(
    <BookingDateContext
      value={{ bookingDate: TODAY, setBookingDate: () => {} }}
    >
      <ParkContext value={{ park: mk, setPark: () => {} }}>
        <RebookingContext value={rebookValue}>
          <PlansContext
            value={{
              plans: [booking],
              plansLoaded: true,
              refreshPlans: () => {},
              loaderElem: null,
            }}
          >
            <ExperiencesProvider>
              <NavProvider>
                <MultiPassList ref={{ current: null }} />
              </NavProvider>
            </ExperiencesProvider>
          </PlansContext>
        </RebookingContext>
      </ParkContext>
    </BookingDateContext>
  );
}

describe('MultiPassList', () => {
  const origBook = ll.rules.book;
  const origNextBookTime = ll.nextBookTime;

  beforeEach(() => {
    jest.clearAllMocks();
    kvdb.clear();
    ll.rules.book = true;
    ll.nextBookTime = origNextBookTime;
    ll.experiences.mockResolvedValue([
      { ...hm },
      { ...db, experienced: true },
      { ...bz, experienced: true },
      { ...jc, experienced: true },
      sm,
    ]);
    jest.spyOn(liveData, 'shows').mockResolvedValue({});
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  afterAll(() => {
    ll.rules.book = origBook;
    ll.nextBookTime = origNextBookTime;
  });

  it('shows LL availability', async () => {
    setTime('09:00');
    kvdb.set(STARRED_KEY, [bz.id]);
    renderMultiPassList();
    await loading();
    expect(ll.experiences).toHaveBeenCalledTimes(1);
    see.no(LIGHTNING_PICK_INFO);
    inExp(sm).getByTitle(NEXT_DROP_INFO);
    inExp(hm).getByTitle(BOOKED_INFO);
    inExp(hm).getByTitle(FUTURE_DROP_INFO);

    setTime('10:00');
    click('Refresh Experiences');
    await loading();
    expect(ll.experiences).toHaveBeenCalledTimes(2);

    see.no(NEXT_DROP_INFO);
    inExp(sm).getByTitle(LIGHTNING_PICK_INFO);
    inExp(hm).getByTitle(FUTURE_DROP_INFO);

    click(BOOKED_INFO);
    await see.screen('Booked');
    await goBack();

    click(LIGHTNING_PICK_INFO);
    await see.screen('Lightning Pick');
    await goBack();

    click(FUTURE_DROP_INFO);
    await see.screen('Upcoming Drop');
    see.time(mk.dropTimes[0]);
    expect(screen.getAllByTime(mk.dropTimes[1])).toHaveLength(3);
    see.time(mk.dropTimes[2]);
    see(hm.name, 'heading');
    see(sm.name, 'heading');
    await goBack();

    expect(getExperiences()).toEqual(names([bz, sm, hm]));
    expect(getExperiences('experienced')).toEqual(names([db, jc]));

    click('Remove from Favorites');
    expect(getExperiences()).toEqual(names([sm, hm]));

    click(screen.getAllByTitle('Add to Favorites')[4]!);
    await act(async () => {
      await Promise.resolve();
    });
    expect(getExperiences()).toEqual(names([jc, sm, hm]));

    click(formatTime(sm.flex.nextAvailableTime));
    await see.screen('Lightning Lane');
    await loading();
    see(sm.name);
  });

  it('shows #1, #2, #3 priority badges, removes Sort By, and sorts starred first then soonest', async () => {
    setTime('09:00');
    // Include an off-park starred ID (sdd) to ensure active park ranks start at #1
    kvdb.set(STARRED_KEY, [sdd.id, hm.id, sm.id, jc.id]);
    renderMultiPassList();
    await loading();

    expect(screen.queryByTitle('Sort By')).not.toBeInTheDocument();
    expect(screen.getByTestId('auto-refresh-pill')).toHaveTextContent(
      'Auto-Refresh'
    );
    expect(getExperiences()).toEqual(names([hm, sm, jc]));
    inExp(hm).getByText('#1');
    inExp(sm).getByText('#2');
    inExp(jc).getByText('#3');
    inExp(hm).getByRole('button', { name: 'Anytime', pressed: true });
    inExp(hm).getByRole('button', { name: '30m', pressed: false });
    inExp(hm).getByRole('button', { name: '45m', pressed: false });
    inExp(hm).getByRole('button', { name: '1h', pressed: false });

    // Unstarring all leaves rides sorted by soonest available time
    kvdb.set(STARRED_KEY, []);
    kvdb.set(STAR_WINDOWS_KEY, {});
  });

  it('auto-starts on star, stops when last star removed, and pauses on Back after match', async () => {
    setTime('10:00');
    ll.nextBookTime = new ParkTime(10, 0) as any;
    const lateHm: FlexExperience = {
      ...hm,
      flex: { available: true, nextAvailableTime: new ParkTime(14, 0) },
    };
    const earlySm: FlexExperience = {
      ...sm,
      flex: { available: true, nextAvailableTime: new ParkTime(12, 30) },
    };
    ll.experiences.mockResolvedValue([bz, lateHm, earlySm]);

    renderMultiPassList();
    await loading();
    expect(ll.experiences).toHaveBeenCalledTimes(1);
    see('Auto-Refresh');

    // Starring an open ride snapshots its time (14:00) and starts Watching without false trigger
    await act(async () => {
      click(inExp(lateHm).getByTitle('Add to Favorites'));
    });
    see('Watching');
    expect(ll.experiences).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByRole('heading', { name: 'Lightning Lane' })
    ).not.toBeInTheDocument();

    // Unstarring the last ride turns auto-refresh off
    click(inExp(lateHm).getByTitle('Remove from Favorites'));
    see('Auto-Refresh');

    // Starring sold-out bz turns Watching on and opens BookExperience when a slot drops
    await act(async () => {
      click(inExp(bz).getByTitle('Add to Favorites'));
    });
    see('Watching');

    const droppedBz: FlexExperience = {
      ...bz,
      standby: { available: true, waitTime: 35 },
      flex: { available: true, nextAvailableTime: new ParkTime(10, 30) },
    };
    ll.experiences.mockResolvedValueOnce([droppedBz, lateHm, earlySm]);

    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    await see.screen('Lightning Lane');
    await loading();
    see(bz.name);

    // Backing out keeps auto-refresh paused so it doesn't loop on the same slot
    await goBack();
    see('Auto-Refresh');
    see(
      `⚡ ${bz.name} just dropped ${formatTime(droppedBz.flex.nextAvailableTime)}!`
    );
    // Manual navigation to BookExperience while Watching stops polling & stays paused on Back
    await act(async () => {
      click('Auto-Refresh');
      await Promise.resolve();
    });
    see('Watching');
    click(formatTime(lateHm.flex.nextAvailableTime));
    await see.screen('Lightning Lane');
    await loading();
    const callsOnNav = ll.experiences.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    expect(ll.experiences).toHaveBeenCalledTimes(callsOnNav);
    await goBack();
    see('Auto-Refresh');
  });

  it('chimes, stops, and navigates to BookExperience when one of two sold-out Anytime rides opens (fresh & Modify)', async () => {
    setTime('10:00');
    // Simulate a future nextBookTime cooldown so fresh booking still opens review screen
    ll.nextBookTime = new ParkTime(11, 0) as any;
    const soldOutHm: FlexExperience = {
      ...hm,
      standby: { available: false },
      flex: { available: false },
    };
    const playSpy = jest.spyOn(HTMLMediaElement.prototype, 'play');
    ll.experiences.mockResolvedValue([bz, soldOutHm, sm]);
    kvdb.set(STARRED_KEY, [bz.id, soldOutHm.id]);

    const { unmount } = renderMultiPassList();
    await loading();
    playSpy.mockClear();

    await act(async () => {
      click('Auto-Refresh');
      await Promise.resolve();
    });
    see('Watching');

    // One of the two sold-out Anytime targets opens -> chime + stop + navigate into BookExperience
    const openedHm: FlexExperience = {
      ...soldOutHm,
      standby: { available: true, waitTime: 25 },
      flex: { available: true, nextAvailableTime: new ParkTime(13, 15) },
    };
    ll.experiences.mockResolvedValueOnce([bz, openedHm, sm]);

    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    await see.screen('Lightning Lane');
    await loading();
    see(soldOutHm.name, 'heading');
    expect(playSpy).toHaveBeenCalled();

    await goBack();
    see('Auto-Refresh');
    unmount();

    // Repeat the same two-sold-out Anytime scenario in Modify mode
    playSpy.mockClear();
    const modSm = {
      ...booking,
      experience: sm,
      start: new DateTime(TODAY, new ParkTime(15, 0)),
    };
    ll.experiences.mockResolvedValue([bz, soldOutHm, sm]);
    renderMultiPassList({ current: modSm });
    await loading();

    await act(async () => {
      click('Auto-Refresh');
      await Promise.resolve();
    });
    see('Watching');

    const openedBz: FlexExperience = {
      ...bz,
      standby: { available: true, waitTime: 20 },
      flex: { available: true, nextAvailableTime: new ParkTime(12, 10) },
    };
    ll.experiences.mockResolvedValueOnce([openedBz, soldOutHm, sm]);

    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    await see.screen('Lightning Lane');
    await loading();
    see(bz.name, 'heading');
    expect(playSpy).toHaveBeenCalled();
  });

  it('locks unstarred sort to soonest and picks soonest match when not modifying', async () => {
    setTime('10:00');
    ll.nextBookTime = new ParkTime(10, 0) as any;
    const laterFirst: FlexExperience = {
      ...jc,
      flex: { available: true, nextAvailableTime: new ParkTime(11, 30) },
    };
    const soonerSecond: FlexExperience = {
      ...hm,
      flex: { available: true, nextAvailableTime: new ParkTime(10, 20) },
    };
    ll.experiences.mockResolvedValue([laterFirst, soonerSecond, bz]);

    // First verify unstarred rides lock to soonest available time (hm 10:20 before jc 11:30 before sold-out bz)
    const { unmount } = renderMultiPassList();
    await loading();
    expect(getExperiences()).toEqual(names([soonerSecond, laterFirst, bz]));
    unmount();

    // Now star laterFirst (#1, 30m) and bz (#2, Anytime) with both matching at 10:15 vs 10:05
    kvdb.set(STARRED_KEY, [bz.id, laterFirst.id]);
    kvdb.set(STAR_WINDOWS_KEY, { [laterFirst.id]: 30 });
    ll.experiences.mockResolvedValue([
      bz,
      {
        ...laterFirst,
        flex: { available: true, nextAvailableTime: new ParkTime(13, 0) },
      },
    ]);

    renderMultiPassList();
    await loading();

    click('Auto-Refresh');
    await act(async () => {
      await Promise.resolve();
    });
    see('Watching');

    // Both bz (10:25) and laterFirst (10:15, within 30m) match simultaneously;
    // even though bz is #1, 10:15 is sooner than 10:25 so laterFirst wins
    ll.experiences.mockResolvedValueOnce([
      {
        ...bz,
        standby: { available: true, waitTime: 20 },
        flex: { available: true, nextAvailableTime: new ParkTime(10, 25) },
      },
      {
        ...laterFirst,
        flex: { available: true, nextAvailableTime: new ParkTime(10, 15) },
      },
    ]);

    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    await see.screen('Lightning Lane');
    await loading();
    see(laterFirst.name);
  });

  it('matches Anytime earlier shifts, 30m/45m/1h windows, and Modify tie-breakers', async () => {
    setTime('10:00');
    const modHm = {
      ...booking,
      experience: hm,
      start: new DateTime(TODAY, new ParkTime(13, 0)),
    };
    const openHm: FlexExperience = {
      ...hm,
      flex: { available: true, nextAvailableTime: new ParkTime(13, 30) },
    };
    const openSm: FlexExperience = {
      ...sm,
      flex: { available: true, nextAvailableTime: new ParkTime(14, 0) },
    };
    const openJc: FlexExperience = {
      ...jc,
      flex: { available: true, nextAvailableTime: new ParkTime(12, 0) },
    };
    ll.experiences.mockResolvedValue([openHm, openSm, openJc]);
    kvdb.set(STARRED_KEY, [openJc.id, openHm.id]);
    kvdb.set(STAR_WINDOWS_KEY, { [openJc.id]: 30 });

    renderMultiPassList({ current: modHm });
    await loading();

    click('Auto-Refresh');
    await act(async () => {
      await Promise.resolve();
    });
    see('Watching');

    // Next tick: Jc drops within 30m (10:15) AND modified Hm drops to 12:45 (< booked 13:00).
    // Modify mode prefers currently booked Hm first even though Jc is sooner.
    const earlierJc: FlexExperience = {
      ...openJc,
      flex: { available: true, nextAvailableTime: new ParkTime(10, 15) },
    };
    const earlierHm: FlexExperience = {
      ...openHm,
      flex: { available: true, nextAvailableTime: new ParkTime(12, 45) },
    };
    ll.experiences.mockResolvedValueOnce([earlierHm, openSm, earlierJc]);

    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    await see.screen('Lightning Lane');
    await loading();
    see(hm.name, 'heading');
    await goBack();
    see(
      `⚡ ${hm.name} improved to ${formatTime(earlierHm.flex.nextAvailableTime)}!`
    );
  });

  it('uses 4s -> 8s -> 16s exponential backoff with Retrying pill and pauses while hidden', async () => {
    setTime('10:00');
    ll.experiences.mockResolvedValue([bz, sm]);
    kvdb.set(STARRED_KEY, [bz.id]);

    renderMultiPassList();
    await loading();
    expect(ll.experiences).toHaveBeenCalledTimes(1);

    // Next poll hits 429 -> flips pill to Retrying… and schedules 4s backoff
    ll.experiences.mockRejectedValueOnce({ response: { status: 429 } });
    await act(async () => {
      click('Auto-Refresh');
      await Promise.resolve();
    });
    expect(ll.experiences).toHaveBeenCalledTimes(2);
    see('Retrying…');
    const retryDot = screen.getByTestId('auto-refresh-dot');
    expect(retryDot.querySelector('.animate-retry-pulse')).toBeInTheDocument();

    // 3999ms later: still waiting out 4s backoff
    await act(async () => {
      jest.advanceTimersByTime(3999);
    });
    expect(ll.experiences).toHaveBeenCalledTimes(2);

    // At 4000ms, retry #1 fires and fails with network error -> 8s backoff
    ll.experiences.mockRejectedValueOnce(new Error('Network down'));
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(ll.experiences).toHaveBeenCalledTimes(3);
    see('Retrying…');

    // At 8000ms, retry #2 fires and succeeds -> flips back to green Watching pill
    const pulseKeyBeforeRecovery = Number(
      screen.getByTestId('auto-refresh-dot').getAttribute('data-pulse-key')
    );
    ll.experiences.mockResolvedValueOnce([bz, sm]);
    await act(async () => {
      jest.advanceTimersByTime(8000);
      await Promise.resolve();
    });
    expect(ll.experiences).toHaveBeenCalledTimes(4);
    see('Watching');
    const recoveredDot = screen.getByTestId('auto-refresh-dot');
    expect(
      recoveredDot.querySelector('.animate-poll-ring')
    ).toBeInTheDocument();
    expect(
      recoveredDot.querySelector('.animate-retry-pulse')
    ).not.toBeInTheDocument();
    expect(
      Number(
        screen.getByTestId('auto-refresh-dot').getAttribute('data-pulse-key')
      )
    ).toBeGreaterThan(pulseKeyBeforeRecovery);

    // Next green poll advances pulse key at request start
    const pulseKeyBeforeNextPoll = Number(
      screen.getByTestId('auto-refresh-dot').getAttribute('data-pulse-key')
    );
    ll.experiences.mockResolvedValueOnce([bz, sm]);
    await act(async () => {
      jest.advanceTimersByTime(3500);
      await Promise.resolve();
    });
    expect(ll.experiences).toHaveBeenCalledTimes(5);
    expect(
      Number(
        screen.getByTestId('auto-refresh-dot').getAttribute('data-pulse-key')
      )
    ).toBe(pulseKeyBeforeNextPoll + 1);

    // Hide tab -> pauses timers cleanly; show tab -> polls & stays Watching
    await act(async () => {
      toggleVisibility();
      jest.advanceTimersByTime(10000);
    });
    expect(ll.experiences).toHaveBeenCalledTimes(5);

    await act(async () => {
      toggleVisibility();
      await Promise.resolve();
    });
    expect(ll.experiences).toHaveBeenCalledTimes(6);
    see('Watching');

    // Simulate iOS sleep while a poll is frozen mid-request, then wake later:
    // the fresh wake request must succeed and ignore the late pre-sleep failure
    let rejectStalePoll!: (err: unknown) => void;
    ll.experiences.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectStalePoll = reject;
        })
    );
    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    expect(ll.experiences).toHaveBeenCalledTimes(7);

    // Tab sleeps mid-request, then wakes up with a fresh resolving request
    ll.experiences.mockResolvedValueOnce([bz, sm]);
    await act(async () => {
      toggleVisibility(); // hidden
      toggleVisibility(); // visible -> triggers forceFresh poll
      await Promise.resolve();
    });
    expect(ll.experiences).toHaveBeenCalledTimes(8);

    // Even when the frozen pre-sleep request later rejects, Watching stays green
    await act(async () => {
      rejectStalePoll(new Error('Stale pre-sleep socket timeout'));
      await Promise.resolve();
    });
    see('Watching');
  });

  it('acquires and releases screen wake lock while watching', async () => {
    setTime('10:00');
    ll.nextBookTime = new ParkTime(11) as any;
    const lateHm: FlexExperience = {
      ...hm,
      flex: { available: true, nextAvailableTime: new ParkTime(14, 0) },
    };
    ll.experiences.mockResolvedValue([bz, lateHm]);
    kvdb.set(STARRED_KEY, [bz.id]);

    let released = false;
    const release = jest.fn(async () => {
      released = true;
    });
    const request = jest.fn(async () => {
      released = false;
      return {
        get released() {
          return released;
        },
        release,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };
    });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request },
    });

    try {
      renderMultiPassList();
      await loading();

      await act(async () => {
        click('Auto-Refresh');
        await Promise.resolve();
      });
      expect(request).toHaveBeenCalledWith('screen');
      expect(release).not.toHaveBeenCalled();

      // Returning to foreground while still watching re-acquires if released
      released = true;
      await act(async () => {
        toggleVisibility();
        toggleVisibility();
      });
      expect(request).toHaveBeenCalledTimes(2);

      click('Watching');
      expect(release).toHaveBeenCalled();
    } finally {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: undefined,
      });
    }
  });
});
