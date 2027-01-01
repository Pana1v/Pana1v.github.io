import data from './contributions.json';

const STEP = 12;
const top = Math.max(...data.weeks.flat(), 1);
const radius = (n: number) => (n ? 1.9 + 3.3 * Math.sqrt(Math.min(1, n / (top * 0.6))) : 0.9); // area follows the count
const first = new Date(data.from + 'T00:00:00Z');
const day = (w: number, d: number) => new Date(first.getTime() + (w * 7 + d) * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// One dot per day, one column per week, as on a GitHub profile. Refreshed by .github/contributions.sh on every deploy.
export function Activity() {
  return (
    <a className="activity" href="https://github.com/Pana1v" target="_blank" rel="noopener">
      <svg viewBox={`0 0 ${data.weeks.length * STEP} ${7 * STEP}`} role="img" aria-label={`${data.total} GitHub contributions in the last year`}>
        {data.weeks.map((week, w) => week.map((n, d) => (
          // the first week can start midweek; GitHub lists only its real days, so push them to the bottom
          <circle key={`${w}-${d}`} cx={w * STEP + 6} cy={(d + (w === 0 ? 7 - week.length : 0)) * STEP + 6} r={radius(n)} opacity={n ? 1 : 0.35}>
            <title>{`${n} on ${day(w, d - (w > 0 ? 7 - data.weeks[0].length : 0))}`}</title>
          </circle>
        )))}
      </svg>
      <span>{data.total.toLocaleString('en-IN')} contributions on GitHub in the last year</span>
    </a>
  );
}
