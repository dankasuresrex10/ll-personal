import { useEffect, useState } from 'react';
import Button from '@/components/Button';
import RefreshIcon from '@/icons/RefreshIcon';

interface Props extends Omit<React.HTMLProps<HTMLButtonElement>, 'type'> {
  name: string;
  onClick: () => void;
  stopSignal?: number;
  autoRefresh?: boolean;
}

const MIN_DELAY_MS = 2000; // 2 seconds
const MAX_DELAY_MS = 5000; // 5 seconds

export default function RefreshButton({
  name,
  onClick,
  stopSignal,
  autoRefresh,
  ...props
}: Props) {
  const allowAutoRefresh =
    autoRefresh ?? (name !== 'Plans' && name !== 'Your Plans');
  const [isAutoRefreshing, setIsAutoRefreshing] = useState(false);

  // Stop auto-refreshing whenever the parent triggers stopSignal
  useEffect(() => {
    if (stopSignal && stopSignal > 0) {
      setIsAutoRefreshing(false);
    }
  }, [stopSignal]);

  useEffect(() => {
    if (!allowAutoRefresh || !isAutoRefreshing) return;

    let timeoutId: number;

    const scheduleNext = () => {
      const delay =
        Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1)) +
        MIN_DELAY_MS;

      timeoutId = window.setTimeout(() => {
        onClick();
        scheduleNext();
      }, delay);
    };

    scheduleNext();

    return () => window.clearTimeout(timeoutId);
  }, [allowAutoRefresh, isAutoRefreshing, onClick]);

  const handleClick = () => {
    if (!allowAutoRefresh) {
      onClick(); // single manual refresh only
      return;
    }

    if (!isAutoRefreshing) {
      onClick(); // refresh immediately when turning it on
    }
    setIsAutoRefreshing(prev => !prev);
  };

  return (
    <Button
      {...props}
      title={
        !allowAutoRefresh
          ? `Refresh ${name}`
          : isAutoRefreshing
            ? `Stop auto-refreshing ${name}`
            : `Auto-refresh ${name}`
      }
      onClick={handleClick}
      className={`${props.className ?? ''} ${allowAutoRefresh && isAutoRefreshing ? 'ring-2 ring-amber-400 animate-pulse' : ''}`}
    >
      <RefreshIcon />
    </Button>
  );
}
