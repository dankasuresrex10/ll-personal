import { FlexExperience } from '@/api/ll';
import { Time } from '@/components/Time';

import { Unavailable } from './StandbyTime';

export default function LLTime({ experience }: { experience: FlexExperience }) {
  const { flex, standby } = experience;

  const pillClass =
    'inline-flex items-center justify-center min-w-[5.25rem] min-h-10 border-2 border-[#b83b00] rounded-lg px-3 py-1 bg-[#fce8dc] text-[#8f2d00] dark:bg-orange-500/20 dark:text-orange-200 dark:border-orange-400/75 font-semibold text-center leading-tight whitespace-nowrap';

  return standby.unavailableReason === 'CLOSED' ? (
    <span className={pillClass}>unknown</span>
  ) : flex.nextAvailableTime ? (
    <span className={pillClass}>
      <Time time={flex.nextAvailableTime} />
    </span>
  ) : (
    <span className="inline-flex min-w-[5.25rem] min-h-10 items-center justify-center">
      <Unavailable text="none" />
    </span>
  );
}
