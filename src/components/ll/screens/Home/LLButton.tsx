import { use } from 'react';

import { FlexExperience } from '@/api/ll';
import Button from '@/components/Button';
import { Time } from '@/components/Time';
import NavContext from '@/contexts/NavContext';

import BookExperience from '../BookExperience';

export default function LLButton({
  experience,
}: {
  experience: FlexExperience;
}) {
  const { goTo } = use(NavContext);
  const { flex, standby } = experience;

  const isSoldOut =
    standby.unavailableReason !== 'CLOSED' && !flex.nextAvailableTime;

  return (
    <Button
      className={`min-w-[5.25rem] min-h-10 px-3 rounded-lg border-2 font-semibold whitespace-nowrap ${
        isSoldOut
          ? 'bg-gray-100! text-gray-500! border-gray-400 dark:bg-neutral-800/80! dark:text-neutral-400! dark:border-neutral-600'
          : 'bg-[#fce8dc]! text-[#8f2d00]! border-[#b83b00] dark:bg-orange-500/20! dark:text-orange-200! dark:border-orange-400/75'
      }`}
      onClick={() => goTo(<BookExperience experience={experience} />)}
    >
      {standby.unavailableReason === 'CLOSED' ? (
        'Book'
      ) : flex.nextAvailableTime ? (
        <Time time={flex.nextAvailableTime} />
      ) : (
        'none'
      )}
    </Button>
  );
}
