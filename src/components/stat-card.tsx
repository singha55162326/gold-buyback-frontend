import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/**
 * Headline KPI card. `value` containing " / " (e.g. "650 / 640") renders the
 * second half smaller and muted. Clean minimalist 60/30/10 styling with zero glow blobs.
 */
export function StatCard({
  label,
  value,
  sub,
  accent = false,
  danger = false,
}: {
  label: string;
  value: string;
  sub?: string;
  /** Burnished gold value text for precious / gold metrics. */
  accent?: boolean;
  /** Red value text for negative / deficit metrics. */
  danger?: boolean;
}) {
  const [main, rest] = value.includes(' / ') ? value.split(/ \/ (.*)/s) : [value, null];
  const isLong = main.length >= 13;
  const sizeClass = isLong
    ? 'text-[18px] sm:text-[20px] xl:text-[22px]'
    : 'text-[20px] sm:text-[22px] xl:text-[26px]';
  const valueTone = danger
    ? 'text-danger'
    : accent
    ? 'text-[var(--gold-text)]'
    : 'text-foreground';

  return (
    <Card
      data-fade
      className={cn(
        'min-w-0 transition-colors hover:border-[var(--border-hover)]',
        accent && 'border-t-2 border-t-[var(--gold)]',
        danger && 'border-t-2 border-t-[var(--danger-dot)]',
      )}
    >
      <CardContent className="p-5">
        <div className="text-xs font-semibold text-muted-foreground">{label}</div>
        <div
          title={value}
          className={cn(
            'num mt-2 whitespace-nowrap font-semibold leading-snug',
            sizeClass,
            valueTone,
          )}
        >
          {main}
          {rest !== null && rest !== undefined && (
            <span className="text-[14px] font-medium text-muted-foreground xl:text-[15px]">
              {' '}
              / {rest}
            </span>
          )}
        </div>
        {sub && <div className="num mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}
