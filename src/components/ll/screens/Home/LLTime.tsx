import { FlexExperience } from '@/api/ll';
import { Time } from '@/components/Time';

import { Unavailable } from './StandbyTime';

export default function LLTime({ experience }: { experience: FlexExperience }) {
  const { flex, standby } = experience;

  const pillClass =
    'inline-block min-w-[4.5em] border-2 border-[#b83b00] rounded-sm px-1.5 py-0.5 bg-[#fce8dc] text-[#8f2d00] font-semibold text-center leading-tight';

  return standby.unavailableReason === 'CLOSED' ? (
    <span className={pillClass}>unknown</span>
  ) : flex.nextAvailableTime ? (
    <span className={pillClass}>
      <Time time={flex.nextAvailableTime} />
    </span>
  ) : (
    <Unavailable text="none" />
  );
}
