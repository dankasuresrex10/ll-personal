import Button from '@/components/Button';
import RefreshIcon from '@/icons/RefreshIcon';

export default function RefreshButton({
  name,
  onClick,
  ...props
}: Omit<React.HTMLProps<HTMLButtonElement>, 'type' | 'onClick'> & {
  name: string;
  onClick: () => void;
}) {
  return (
    <Button {...props} title={`Refresh ${name}`} onClick={onClick}>
      <RefreshIcon />
    </Button>
  );
}
