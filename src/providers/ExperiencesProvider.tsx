import {
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { Experience } from '@/api/ll';
import BookingDateContext from '@/contexts/BookingDateContext';
import ClientsContext from '@/contexts/ClientsContext';
import ExperiencesContext, {
  RefreshStatus,
} from '@/contexts/ExperiencesContext';
import ParkContext from '@/contexts/ParkContext';
import useDataLoader from '@/hooks/useDataLoader';
import useThrottleable from '@/hooks/useThrottleable';

function classifyError(error: any): RefreshStatus {
  const status = error?.response?.status ?? error?.status;
  if (status === 429 || error?.name === 'RateLimitExceeded') {
    return 'rate_limited';
  }
  return 'error';
}

export default function ExperiencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { ll, liveData } = use(ClientsContext);
  const { park } = use(ParkContext);
  const { bookingDate } = use(BookingDateContext);
  const { loadData, loaderElem } = useDataLoader();
  const [experiences, setExperiences] = useState<Experience[]>([]);

  const scopeKey = `${park.id}:${bookingDate}`;
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const inFlightPollRef = useRef<Promise<RefreshStatus> | null>(null);
  const pollEpochRef = useRef(0);

  const fetchExperiences = useCallback(
    async (requestScope: string, expectedPollEpoch?: number) => {
      const showsPromise = liveData.shows(park).catch(error => {
        console.error(error);
        return {};
      });
      const flexExps = await ll.experiences(park, bookingDate);
      const shows = await showsPromise;
      const exps = {
        ...shows,
        ...Object.fromEntries(flexExps.map(exp => [exp.id, exp])),
      };
      if (
        scopeRef.current === requestScope &&
        (expectedPollEpoch === undefined ||
          pollEpochRef.current === expectedPollEpoch)
      ) {
        setExperiences(Object.values(exps));
      }
    },
    [park, bookingDate, ll, liveData]
  );

  const refreshExperiences = useThrottleable(
    useCallback(() => {
      const requestScope = scopeKey;
      loadData(() => fetchExperiences(requestScope));
    }, [scopeKey, fetchExperiences, loadData])
  );

  const pollExperiences = useCallback(
    async ({ forceFresh = false } = {}): Promise<RefreshStatus> => {
      if (!forceFresh && inFlightPollRef.current) {
        return inFlightPollRef.current;
      }
      const requestScope = scopeKey;
      const myPollEpoch = ++pollEpochRef.current;
      if (forceFresh) {
        inFlightPollRef.current = null;
      }
      let promise: Promise<RefreshStatus> | null = null;
      promise = (async (): Promise<RefreshStatus> => {
        try {
          await fetchExperiences(requestScope, myPollEpoch);
          return 'ok';
        } catch (error) {
          return classifyError(error);
        } finally {
          if (inFlightPollRef.current === promise) {
            inFlightPollRef.current = null;
          }
        }
      })();
      inFlightPollRef.current = promise;
      return promise;
    },
    [scopeKey, fetchExperiences]
  );

  useLayoutEffect(() => {
    pollEpochRef.current++;
    inFlightPollRef.current = null;
    setExperiences([]);
  }, [park, bookingDate]);

  useEffect(refreshExperiences, [refreshExperiences]);

  return (
    <ExperiencesContext
      value={{
        experiences,
        refreshExperiences,
        pollExperiences,
        loaderElem,
      }}
    >
      {children}
    </ExperiencesContext>
  );
}
