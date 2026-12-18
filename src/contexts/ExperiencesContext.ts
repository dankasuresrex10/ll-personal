import { createContext } from 'react';

import { Experience } from '@/api/ll';
import useDataLoader from '@/hooks/useDataLoader';
import useThrottleable from '@/hooks/useThrottleable';

export type RefreshStatus = 'ok' | 'rate_limited' | 'error';

interface ExperiencesState {
  experiences: Experience[];
  refreshExperiences: ReturnType<typeof useThrottleable>;
  pollExperiences?: (options?: {
    forceFresh?: boolean;
  }) => Promise<RefreshStatus>;
  loaderElem: ReturnType<typeof useDataLoader>['loaderElem'];
}

export default createContext<ExperiencesState>({
  experiences: [],
  refreshExperiences: () => undefined,
  loaderElem: null,
});
