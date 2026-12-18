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
import { ParkTime, formatTime } from '@/datetime';
import kvdb from '@/kvdb';
import ExperiencesProvider from '@/providers/ExperiencesProvider';
import NavProvider from '@/providers/NavProvider';
import {
  TODAY,
  act,
  click,
  fireEvent,
  loading,
  screen,
  see,
  setTime,
  toggleVisibility,
  within,
} from '@/testing';

import MultiPassList, { STARRED_KEY } from './MultiPassList';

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

function renderMultiPassList() {
  return renderResort(
    <BookingDateContext
      value={{ bookingDate: TODAY, setBookingDate: () => {} }}
    >
      <ParkContext value={{ park: mk, setPark: () => {} }}>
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
    expect(getExperiences()).toEqual(names([jc, sm, hm]));

    click(formatTime(sm.flex.nextAvailableTime));
    await see.screen('Lightning Lane');
    await loading();
    see(sm.name);
  });

  it('shows #1, #2, #3 priority badges for starred rides in the active park', async () => {
    setTime('09:00');
    // Include an off-park starred ID (sdd) to ensure active park ranks start at #1
    kvdb.set(STARRED_KEY, [sdd.id, hm.id, sm.id, jc.id]);
    renderMultiPassList();
    await loading();

    expect(getExperiences()).toEqual(names([hm, sm, jc]));
    inExp(hm).getByText('#1');
    inExp(sm).getByText('#2');
    inExp(jc).getByText('#3');
    expect(screen.getByTestId('watching-pill')).toHaveTextContent('★ 3');
  });

  it('controls auto-watch polling from the watching pill and stops on match', async () => {
    setTime('10:00');
    ll.nextBookTime = new ParkTime(11) as any;
    const lateHm: FlexExperience = {
      ...hm,
      flex: { available: true, nextAvailableTime: new ParkTime(14, 0) },
    };
    ll.experiences.mockResolvedValue([bz, lateHm]);
    kvdb.set(STARRED_KEY, [bz.id, lateHm.id]);

    renderMultiPassList();
    await loading();
    expect(ll.experiences).toHaveBeenCalledTimes(1);

    // Changing wait threshold alone does not fire an alert or extra fetch
    fireEvent.change(screen.getByLabelText('Alert within'), {
      target: { value: '15' },
    });
    expect(ll.experiences).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText(/just dropped a time|is available within/)
    ).not.toBeInTheDocument();

    // Start auto-watch from the compact watching pill
    click('Watch');
    await loading();
    expect(ll.experiences).toHaveBeenCalledTimes(2);
    see('Watching…');

    // Simulate a sold-out drop on the next polling tick
    const droppedBz: FlexExperience = {
      ...bz,
      standby: { available: true, waitTime: 35 },
      flex: { available: true, nextAvailableTime: new ParkTime(10, 30) },
    };
    ll.experiences.mockResolvedValueOnce([droppedBz, lateHm]);

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    await loading();

    expect(ll.experiences).toHaveBeenCalledTimes(3);
    see(`⚡ ${bz.name} just dropped a time!`);
    see('Watch');

    click('Dismiss');
    see.no(`⚡ ${bz.name} just dropped a time!`);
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

      click('Watch');
      await loading();
      expect(request).toHaveBeenCalledWith('screen');
      expect(release).not.toHaveBeenCalled();

      // Returning to foreground while still watching re-acquires if released
      released = true;
      await act(async () => {
        toggleVisibility();
        toggleVisibility();
      });
      expect(request).toHaveBeenCalledTimes(2);

      click('Watching…');
      expect(release).toHaveBeenCalled();
    } finally {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: undefined,
      });
    }
  });
});
