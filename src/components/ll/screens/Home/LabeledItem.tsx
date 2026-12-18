export default function LabeledItem({
  label,
  children,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center whitespace-nowrap">
      <span className="mr-1.5 text-xs font-semibold uppercase text-gray-500 dark:text-neutral-400">
        {label}
      </span>{' '}
      <span>{children}</span>
    </div>
  );
}
