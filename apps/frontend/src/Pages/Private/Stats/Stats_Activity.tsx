import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TimelineMetric, TimelineMonth } from '../../../Hooks/Games/useLibraryStats';
import { dateLocale } from '../../../i18n';
import * as Icon from '../../../Imports/icons';

// A column fits this many spines; past that it is one solid block with the number on top
const MAX_STACK = 14;
const METRICS: TimelineMetric[] = ['finished', 'started', 'added'];

type Period = 'month' | 'year';
interface Column { key: string; label: string; title: string; count: number; future?: boolean; current?: boolean }

/** The "Activity" panel: games finished, started or added, by month (one year at a time) or by year. */
const Stats_Activity = ({ timeline }: { timeline: TimelineMonth[] }) => {
  const { t } = useTranslation('stats');
  const [metric, setMetric] = useState<TimelineMetric>('finished');
  const [period, setPeriod] = useState<Period>('month');

  const now = new Date();
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth();

  // The years that have something for this metric, plus the current one
  const years = useMemo(() => {
    const found = new Set<number>([thisYear]);
    for (const row of timeline) if (row[metric] > 0) found.add(Number(row.month.slice(0, 4)));
    return [...found].sort((a, b) => a - b);
  }, [timeline, metric, thisYear]);

  const [year, setYear] = useState(thisYear);
  const yearIndex = years.indexOf(year);
  // A year with nothing for the new metric falls back to the closest one shown
  const shownYear = yearIndex >= 0 ? year : years[years.length - 1];

  const columns = useMemo<Column[]>(() => {
    const byMonth = new Map(timeline.map((row) => [row.month, row[metric]]));
    if (period === 'month') {
      const monthName = new Intl.DateTimeFormat(dateLocale(), { month: 'short' });
      const fullName = new Intl.DateTimeFormat(dateLocale(), { month: 'long', year: 'numeric' });
      return Array.from({ length: 12 }, (_, m) => {
        const key = `${shownYear}-${String(m + 1).padStart(2, '0')}`;
        const date = new Date(shownYear, m, 1);
        return {
          key,
          label: monthName.format(date).replace('.', ''),
          title: fullName.format(date),
          count: byMonth.get(key) ?? 0,
          future: shownYear > thisYear || (shownYear === thisYear && m > thisMonth),
          current: shownYear === thisYear && m === thisMonth,
        };
      });
    }
    // Every year from the first one with data to now, empty years included (at least five)
    const first = Math.min(years[0] ?? thisYear, thisYear - 4);
    return Array.from({ length: thisYear - first + 1 }, (_, i) => {
      const y = first + i;
      const count = timeline
        .filter((row) => row.month.startsWith(`${y}-`))
        .reduce((sum, row) => sum + row[metric], 0);
      return { key: String(y), label: String(y), title: String(y), count, current: y === thisYear };
    });
  }, [timeline, metric, period, shownYear, years, thisYear, thisMonth]);

  const total = columns.reduce((sum, c) => sum + c.count, 0);
  const allTime = timeline.reduce((sum, row) => sum + row[metric], 0);
  const max = Math.max(1, ...columns.map((c) => c.count));

  return (
    <section className={`Stats_Panel Stats_Activity metric-${metric}`}>
      <header className='Stats_Panel_Head'>
        <h2>{t('activity.title')}</h2>
        <span className='Stats_Panel_Aside'>
          {period === 'month' ? t('activity.inYear', { count: total, year: shownYear }) : t('activity.inTotal', { count: total })}
        </span>
      </header>

      <div className='Stats_Panel_Body'>
        <div className='Stats_Activity_Controls'>
          <div className='Stats_Segmented' role='radiogroup' aria-label={t('activity.metricLabel')}>
            {METRICS.map((m) => (
              <button key={m} type='button' role='radio' aria-checked={metric === m} className={`dot-${m}`} onClick={() => setMetric(m)}>
                {t(`activity.metric.${m}`)}
              </button>
            ))}
          </div>

          <div className='Stats_Activity_Right'>
            {period === 'month' && (
              <div className='Stats_Year_Stepper'>
                <button type='button' aria-label={t('activity.prevYear')} disabled={years.indexOf(shownYear) <= 0} onClick={() => setYear(years[years.indexOf(shownYear) - 1])}>
                  <Icon.Chevron />
                </button>
                <span aria-live='polite'>{shownYear}</span>
                <button type='button' aria-label={t('activity.nextYear')} disabled={years.indexOf(shownYear) >= years.length - 1} onClick={() => setYear(years[years.indexOf(shownYear) + 1])}>
                  <Icon.Chevron />
                </button>
              </div>
            )}
            <div className='Stats_Segmented' role='radiogroup' aria-label={t('activity.periodLabel')}>
              {(['month', 'year'] as Period[]).map((p) => (
                <button key={p} type='button' role='radio' aria-checked={period === p} onClick={() => setPeriod(p)}>
                  {t(`activity.period.${p}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {allTime === 0 ? (
          <p className='Stats_Activity_Empty'>{t(`activity.empty.${metric}`)}</p>
        ) : (
          <div className={`Stats_Activity_Chart ${period}`}>
            {columns.map((column) => (
              <div
                key={column.key}
                className={`Stats_Activity_Col${column.future ? ' future' : ''}${column.current ? ' current' : ''}`}
                title={`${column.title}: ${column.count}`}
              >
                <span className='Stats_Activity_Count'>{column.count || ''}</span>
                <span className='Stats_Activity_Stack' style={{ height: column.count ? `${(column.count / max) * 100}%` : undefined }}>
                  {column.count > 0 && column.count <= MAX_STACK
                    ? Array.from({ length: column.count }, (_, i) => <span key={i} />)
                    : column.count > 0 && <span />}
                </span>
                <span className='Stats_Activity_Label'>{column.label}</span>
              </div>
            ))}
            {period === 'month' && total === 0 && (
              <p className='Stats_Activity_Overlay'>{t('activity.emptyYear', { year: shownYear })}</p>
            )}
          </div>
        )}

        <p className='Stats_Activity_Note'>{t(`activity.note.${metric}`)}</p>
      </div>
    </section>
  );
};

export default Stats_Activity;
