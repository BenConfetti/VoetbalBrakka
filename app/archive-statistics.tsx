import { useState } from 'react';
import archiveStyles from './historical-archive.module.css';
import styles from './competition-view.module.css';

export type ArchiveGoal = { name: string; count: number; route?: string };
export type ArchiveQuarter = {
  number: number | null;
  minutes: number;
  lineup: { name: string; line: string; position: string }[];
  goals: ArchiveGoal[] | null;
  for: number | null;
  against: number | null;
  formation?: string;
};
export type ArchiveMatch = {
  id: string;
  date: string;
  season: string;
  team: string;
  opponent: string;
  location: 'home' | 'away' | '';
  period?: string;
  for: number;
  against: number;
  completeRegistration: boolean;
  goalSteps?: { quarter: number; difference: number }[];
  competition?: string;
  unfinished?: boolean;
  quarters: ArchiveQuarter[];
};

export const playerKey = (name: string) => name.trim().toLocaleLowerCase('nl');
export const matchTitle = (match: ArchiveMatch) => match.location === 'away'
  ? `${match.opponent} – ${match.team}` : `${match.team} – ${match.opponent}`;
export const result = (match: ArchiveMatch) => match.location === 'away'
  ? `${match.against}–${match.for}` : `${match.for}–${match.against}`;

const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
const display = (value: number | null) => value === null ? '—' : number.format(value);
const sum = (values: (number | null)[]) => values.every(value => value === null)
  ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0);
const fieldLines = ['Verdediging', 'Middenveld', 'Aanval', 'Middenveld / aanval'];
const summaryLine = (line: string) => line.endsWith(' middenveld') ? 'Middenveld' : line;

const positionSeries = [
  ['Keeper', '#555'], ['Verdediging', '#3077c9'], ['Middenveld', '#39a86b'],
  ['Aanval', '#e0a916'], ['Middenveld / aanval', '#7845a5'], ['Onbekend', '#777'],
] as const;
const percent = new Intl.NumberFormat('nl-NL', { style: 'percent', maximumFractionDigits: 1 });

function PositionDevelopment({ matches, player }: { matches: ArchiveMatch[]; player: string }) {
  const seasons = new Map<string, Map<string, number>>();
  for (const match of matches) for (const quarter of match.quarters) {
    const position = quarter.lineup.find(entry => playerKey(entry.name) === player && entry.line !== 'Bank');
    if (!position || quarter.minutes <= 0) continue;
    const line = summaryLine(position.line);
    const label = positionSeries.some(([name]) => name === line) ? line : 'Onbekend';
    const minutes = seasons.get(match.season) ?? new Map<string, number>();
    minutes.set(label, (minutes.get(label) ?? 0) + quarter.minutes);
    seasons.set(match.season, minutes);
  }
  return <section className={archiveStyles.positionDevelopment}>
    <h3>Positieontwikkeling per seizoen</h3>
    <p>Verdeling van de geregistreerde speelminuten binnen de gekozen filters.</p>
    {!seasons.size && <p>Geen speelminuten met positie voor deze selectie.</p>}
    {[...seasons].sort(([a], [b]) => a.localeCompare(b)).map(([season, minutes]) => {
      const total = [...minutes.values()].reduce((sum, value) => sum + value, 0);
      const segments = positionSeries.flatMap(([label, color]) => {
        const value = minutes.get(label);
        return value ? [{ label, color, share: value / total }] : [];
      });
      return <div key={season}>
        <strong>{season} · {number.format(total)} min.</strong>
        <div className={archiveStyles.positionBar} aria-hidden="true">
          {segments.map(({ label, color, share }) => <span key={label} style={{ width: `${share * 100}%`, backgroundColor: color }} />)}
        </div>
        <ul className={archiveStyles.positionValues}>
          {segments.map(({ label, color, share }) => <li key={label}>
            <i aria-hidden="true" style={{ backgroundColor: color }} />{label} {percent.format(share)}
          </li>)}
        </ul>
      </div>;
    })}
  </section>;
}
const goalsForPlayer = (quarter: ArchiveQuarter, player: string) => quarter.goals?.reduce(
  (total, goal) => total + (playerKey(goal.name) === player ? goal.count : 0), 0
) ?? null;

export function ArchiveScoreStatistics({ matches }: { matches: ArchiveMatch[] }) {
  const comebacks = new Map<number, [number, number]>();
  const lostLeads = new Map<number, [number, number]>();
  let byGoal = 0;
  let byQuarter = 0;
  for (const match of matches) {
    let scores: number[] = [];
    if (match.goalSteps) {
      scores = [...match.goalSteps].sort((a, b) => a.quarter - b.quarter).map(goal => goal.difference);
      byGoal++;
    } else {
      const quarters = [1, 2, 3, 4].map(number => match.quarters.find(quarter => quarter.number === number));
      if (!quarters.every(quarter => quarter && quarter.for !== null && quarter.against !== null)) continue;
      const totals = quarters.reduce(([gf, ga], quarter) => [gf + quarter!.for!, ga + quarter!.against!], [0, 0]);
      if (totals[0] !== match.for || totals[1] !== match.against) continue;
      scores = quarters.map(quarter => quarter!.for! - quarter!.against!);
      byQuarter++;
    }
    if (match.for < match.against) continue;
    let difference = 0;
    let deficit = 0;
    let lead = 0;
    let erasedLead = 0;
    for (const step of scores) {
      difference += step;
      deficit = Math.max(deficit, -difference);
      lead = Math.max(lead, difference);
      if (difference <= 0) {
        erasedLead = Math.max(erasedLead, lead);
        lead = 0;
      }
    }
    const outcome = match.for === match.against ? 0 : 1;
    for (const [table, size] of [[comebacks, deficit], [lostLeads, erasedLead]] as const) {
      if (!size) continue;
      const row = table.get(size) ?? [0, 0];
      row[outcome]++;
      table.set(size, row);
    }
  }
  const rows = (counts: Map<number, [number, number]>) => [...counts].sort(([a], [b]) => a - b)
    .map(([size, [draws, wins]]) => ({ key: String(size), cells: [size, draws, wins, draws + wins] }));
  return <div className="archive-score-statistics">
    <p>{byGoal + byQuarter} wedstrijden met bekend scoreverloop ({byGoal} per goal, {byQuarter} per kwart). Bij kwartstanden tellen alleen verschillen die aan het einde van een kwart zichtbaar zijn.</p>
    <h3>Teruggekomen van een achterstand</h3>
    <Table headers={['Grootste achterstand', 'Gelijk', 'Gewonnen', 'Totaal']} rows={rows(comebacks)} />
    <h3>Voorsprong uit handen gegeven</h3>
    <p>Per wedstrijd telt de grootste voorsprong die volledig verdween. Bij winst heeft het team daarna opnieuw de leiding genomen.</p>
    <Table headers={['Grootste verspeelde voorsprong', 'Gelijk', 'Gewonnen', 'Totaal']} rows={rows(lostLeads)} />
    <PositionScoreCharts matches={matches} />
  </div>;
}

function PositionScoreCharts({ matches }: { matches: ArchiveMatch[] }) {
  const [balanceFilter, setBalanceFilter] = useState('all');
  const [excludedSeasons, setExcludedSeasons] = useState<string[]>([]);
  const [matchChoices, setMatchChoices] = useState<Record<string, boolean>>({});
  const seasons = [...new Set(matches.map(match => match.season))].sort().reverse();
  const availableMatches = matches.filter(match => !excludedSeasons.includes(match.season))
    .sort((a, b) => b.date.localeCompare(a.date));
  const isSelected = (match: ArchiveMatch) => matchChoices[match.id] ??
    !(match.date === '2026-09-05' && /de\s+treffers/i.test(match.opponent) &&
      Math.min(match.for, match.against) === 1 && Math.max(match.for, match.against) === 19);
  const selectedMatches = availableMatches.filter(isSelected);
  const lines = [
    ['Keeper', 'Keeper', '#555'],
    ['Verdediging', 'Verdediger', '#3077c9'],
    ['Middenveld', 'Middenvelder', '#23794d'],
    ['Aanval', 'Aanvaller', '#946500'],
  ] as const;
  type Point = { name: string; quarters: number; scored: number; conceded: number };
  const groups = new Map<string, Map<string, Point>>(lines.map(([line]) => [line, new Map()]));
  for (const match of selectedMatches) for (const quarter of match.quarters) {
    if (quarter.number === null || quarter.for === null || quarter.against === null) continue;
    const seen = new Set<string>();
    for (const entry of quarter.lineup) {
      const line = summaryLine(entry.line);
      const group = groups.get(line);
      const key = playerKey(entry.name);
      const assignment = `${line}:${key}`;
      if (!key || !group || seen.has(assignment)) continue;
      seen.add(assignment);
      const point = group.get(key) ?? { name: entry.name, quarters: 0, scored: 0, conceded: 0 };
      point.quarters++;
      point.scored += quarter.for;
      point.conceded += quarter.against;
      group.set(key, point);
    }
  }
  const charts = lines.map(([line, label, color]) => ({
    label, color,
    points: [...groups.get(line)!.values()].filter(point => point.quarters >= 10)
      .sort((a, b) => a.name.localeCompare(b.name, 'nl')),
  }));
  const allPoints = charts.flatMap(chart => chart.points);
  const xMax = Math.max(1, ...allPoints.map(point => Math.ceil(point.scored / point.quarters)));
  const yMax = Math.max(1, ...allPoints.map(point => Math.ceil(point.conceded / point.quarters)));
  const x = (value: number) => 63 + value / xMax * 329;
  const y = (value: number) => 20 + value / yMax * 116;
  const visible = (balance: number) => balanceFilter === 'all' ||
    (balanceFilter === 'positive' && balance > 0) ||
    (balanceFilter === 'zero' && balance === 0) ||
    (balanceFilter === 'negative' && balance < 0);
  return <section>
    <h3>Gemiddelde kwartscore per positie</h3>
    <p>Minimaal 10 kwarten per speler op die positie binnen de selectie, met doelpunten voor én tegen geregistreerd. De gecombineerde Excel-positie Middenveld / aanval telt hier niet mee.</p>
    <div className={archiveStyles.scatterFilters}>
      <details>
        <summary>Seizoenen ({seasons.length - excludedSeasons.length}/{seasons.length})</summary>
        <div className={archiveStyles.scatterOptions}>{seasons.map(season => <label key={season}>
          <input type="checkbox" checked={!excludedSeasons.includes(season)} onChange={event => {
            const checked = event.target.checked;
            setExcludedSeasons(previous => checked ? previous.filter(value => value !== season) : [...previous, season]);
          }} />{season}
        </label>)}</div>
      </details>
      <details>
        <summary>Wedstrijden ({selectedMatches.length}/{availableMatches.length})</summary>
        <div className={archiveStyles.scatterOptions}>
          {availableMatches.length === 0 && <p>Selecteer eerst een seizoen.</p>}
          {availableMatches.map(match => <label key={match.id}>
            <input type="checkbox" checked={isSelected(match)} onChange={event => {
              const checked = event.target.checked;
              setMatchChoices(previous => ({ ...previous, [match.id]: checked }));
            }} />{match.date} · {matchTitle(match)} · {result(match)}
          </label>)}
        </div>
      </details>
    <label>Doelsaldo <select value={balanceFilter} onChange={event => setBalanceFilter(event.target.value)}>
      <option value="all">Alle spelers</option>
      <option value="positive">Positief</option>
      <option value="zero">Gelijk aan nul</option>
      <option value="negative">Negatief</option>
    </select></label>
    </div>
    <div className={archiveStyles.scatterGrid}>{charts.map(({ label, color, points }) => {
      const filtered = points.filter(point => visible(point.scored - point.conceded))
        .sort((a, b) => (b.scored - b.conceded) / b.quarters - (a.scored - a.conceded) / a.quarters);
      const labels: { x: number; y: number; width: number }[] = [];
      return (
      <article key={label}>
        <h4>{label}</h4>
        <svg viewBox="0 0 425 175" role="img" aria-label={`Gemiddelde teamgoals voor en tegen per kwart als ${label.toLowerCase()}. Exacte waarden staan onder het diagram.`}>
          {[0, 1, 2, 3, 4].map(tick => {
            const gx = x(xMax * tick / 4), gy = y(yMax * tick / 4);
            return <g key={tick} fontSize="10" fill="currentColor">
              <path d={`M${gx} 20V136 M63 ${gy}H392`} stroke="var(--line)" />
              <text x={gx} y="150" textAnchor="middle">{number.format(xMax * tick / 4)}</text>
              <text x="54" y={gy + 3} textAnchor="end">{number.format(yMax * tick / 4)}</text>
            </g>;
          })}
          <text x="227" y="170" fontSize="11" textAnchor="middle">Doelpunten voor / kwart →</text>
          <text transform="translate(16 78) rotate(-90)" fontSize="11" textAnchor="middle">Doelpunten tegen / kwart</text>
          {filtered.map(point => {
            const px = x(point.scored / point.quarters), py = y(point.conceded / point.quarters);
            const width = Math.min(290, point.name.length * 6 + 4);
            const candidates = [0, -12, 12, -24, 24, -36, 36, -48, 48].flatMap(offset =>
              [px + 7, px - width - 7].map(left => ({
                x: Math.max(61, Math.min(414 - width, left)), y: Math.max(12, Math.min(134, py + offset)), width,
              })));
            const tag = candidates.find(candidate => labels.every(other =>
              Math.abs(candidate.y - other.y) >= 11 || candidate.x + width <= other.x || other.x + other.width <= candidate.x
            )) ?? candidates[0];
            labels.push(tag);
            return <g key={point.name}>
            <title>{point.name} · {point.quarters} kwarten · {number.format(point.scored / point.quarters)} voor · {number.format(point.conceded / point.quarters)} tegen</title>
            <line x1={px} y1={py} x2={tag.x > px ? tag.x : tag.x + width} y2={tag.y} stroke={color} opacity=".55" />
            <circle cx={px} cy={py} r="4" fill={color} stroke="white" />
            <text x={tag.x} y={tag.y + 3} fontSize="10" fontWeight="600" fill="currentColor"
              stroke="white" strokeWidth="2.5" paintOrder="stroke">{point.name}</text>
          </g>; })}
        </svg>
        <Table headers={['Speler', 'Kwarten', 'Gem. voor', 'Gem. tegen', 'Saldo/kw.']} rows={filtered.map(point => ({
          key: point.name,
          cells: [point.name, point.quarters, number.format(point.scored / point.quarters), number.format(point.conceded / point.quarters),
            number.format((point.scored - point.conceded) / point.quarters)],
        }))} />
      </article>
    ); })}</div>
  </section>;
}

function Table({ headers, rows }: { headers: string[]; rows: { key: string; cells: React.ReactNode[] }[] }) {
  return <div className={styles.tableScroll}>
    <table className={styles.standings}>
      <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.key}>{row.cells.map((cell, index) =>
        index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>
      )}</tr>)}</tbody>
    </table>
    {!rows.length && <div className="empty">Geen gegevens voor deze selectie.</div>}
  </div>;
}

export function ArchiveTeamStatistics({ matches, onPlayer }: { matches: ArchiveMatch[]; onPlayer: (key: string) => void }) {
  const [sort, setSort] = useState({ column: 1, descending: true });
  const columns = ['Speler', 'Goals', 'Minuten gespeeld', 'Keeper', ...fieldLines, 'Goals per 60 veldmin.'];
  const rows = archivePlayers(matches).map(([key, name]) => {
    const playerMatches = key === 'noud' ? matches.filter(match => match.completeRegistration) : matches;
    const quarters = playerMatches.flatMap(match => match.quarters);
    const played = quarters.flatMap(quarter => {
      const position = quarter.lineup.find(entry => playerKey(entry.name) === key);
      return position && position.line !== 'Bank' ? [{ quarter, line: summaryLine(position.line) }] : [];
    });
    const minutes = (lines: string[]) => played.length ? played.reduce((total, entry) =>
      total + (lines.includes(entry.line) ? entry.quarter.minutes : 0), 0) : null;
    const covered = played.filter(entry => fieldLines.includes(entry.line) && entry.quarter.goals !== null);
    const fieldMinutes = covered.reduce((total, entry) => total + entry.quarter.minutes, 0);
    const rate = fieldMinutes ? covered.reduce((total, entry) => total + (goalsForPlayer(entry.quarter, key) ?? 0), 0) * 60 / fieldMinutes : null;
    const goals = sum(playerMatches.filter(match => match.quarters.some(quarter =>
      quarter.lineup.some(entry => playerKey(entry.name) === key) ||
      quarter.goals?.some(goal => playerKey(goal.name) === key)
    )).flatMap(match => match.quarters.map(quarter => goalsForPlayer(quarter, key))));
    const values = [name, goals, sum(played.map(entry => entry.quarter.minutes)), minutes(['Keeper']),
      ...fieldLines.map(line => minutes([line])), rate];
    return { key, values };
  }).sort((a, b) => {
    const first = a.values[sort.column], second = b.values[sort.column];
    if (first === null || second === null) return Number(first === null) - Number(second === null);
    const difference = typeof first === 'string' ? first.localeCompare(String(second), 'nl') : first - Number(second);
    return (sort.descending ? -difference : difference) || String(a.values[0]).localeCompare(String(b.values[0]), 'nl');
  });
  return <>
    <div className={styles.tableScroll}><table className={styles.standings}>
      <thead><tr>{columns.map((label, index) => <th key={label} scope="col"
        aria-sort={sort.column === index ? (sort.descending ? 'descending' : 'ascending') : 'none'}>
        <button type="button" className="secondary small-button" onClick={() =>
          setSort({ column: index, descending: sort.column === index ? !sort.descending : index !== 0 })}>
          {label}{sort.column === index && (sort.descending ? ' ▼' : ' ▲')}
        </button>
      </th>)}</tr></thead>
      <tbody>{rows.map(({ key, values: [name, ...values] }) => <tr key={key}>
        <th scope="row"><button type="button" className="secondary small-button" onClick={() => onPlayer(key)}>{name}</button></th>
        {values.map((value, index) => <td key={index}>{display(value as number | null)}</td>)}
      </tr>)}</tbody>
    </table></div>
  </>;
}

export function archivePlayers(matches: ArchiveMatch[]) {
  const names = new Map<string, string>();
  for (const match of matches) for (const quarter of match.quarters) {
    for (const { name } of [...quarter.lineup, ...(quarter.goals ?? [])]) {
      if (name && name !== 'eigen doelpunt') names.set(playerKey(name), name);
    }
  }
  return [...names].sort((a, b) => a[1].localeCompare(b[1], 'nl'));
}

const initialFilters = { seizoen: '', locatie: '', tegenstander: '', periode: '', formatie: '', wedstrijden: '' };
const tabs = ['Wedstrijden', 'Posities', 'Combinaties', 'Goals'] as const;

export function ArchivePlayerStatistics({ matches, player }: { matches: ArchiveMatch[]; player: string }) {
  const [filters, setFilters] = useState(initialFilters);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Wedstrijden');
  const options = (values: (string | undefined)[]) => [...new Set(values.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'nl'));
  const fields = {
    seizoen: options(matches.map(match => match.season)).reverse(),
    locatie: ['Thuis', 'Uit'],
    tegenstander: options(matches.map(match => match.opponent)),
    periode: options(matches.map(match => match.period)),
    formatie: options(matches.flatMap(match => match.quarters.map(quarter => quarter.formation))),
    wedstrijden: ['Laatste 5', 'Laatste 10'],
  };
  const matching = matches.filter(match =>
    (!filters.seizoen || match.season === filters.seizoen) &&
    (!filters.locatie || match.location === (filters.locatie === 'Thuis' ? 'home' : 'away')) &&
    (!filters.tegenstander || match.opponent === filters.tegenstander) &&
    (!filters.periode || match.period === filters.periode)
  ).map(match => ({
    ...match,
    quarters: match.quarters.filter(quarter => !filters.formatie || quarter.formation === filters.formatie),
  })).filter(match => match.quarters.some(quarter =>
    quarter.lineup.some(entry => playerKey(entry.name) === player && entry.line !== 'Bank') ||
    (goalsForPlayer(quarter, player) ?? 0) > 0
  )).sort((a, b) => b.date.localeCompare(a.date));
  const selected = filters.wedstrijden ? matching.slice(0, Number(filters.wedstrijden.split(' ')[1])) : matching;
  const positions = new Map<string, ArchiveQuarter[]>();
  const combinations = new Map<string, ArchiveQuarter[]>();
  const append = (map: Map<string, ArchiveQuarter[]>, key: string, quarter: ArchiveQuarter) =>
    map.set(key, [...(map.get(key) ?? []), quarter]);
  for (const match of selected) for (const quarter of match.quarters) {
    const position = quarter.lineup.find(entry => playerKey(entry.name) === player && entry.line !== 'Bank');
    if (!position) continue;
    append(positions, position.position, quarter);
    const teammates = quarter.lineup.filter(entry => entry.line === position.line && playerKey(entry.name) !== player)
      .map(entry => entry.name).sort();
    if (teammates.length) append(combinations, `${position.line} · ${teammates.join(', ')}`, quarter);
  }
  const totals = (quarters: ArchiveQuarter[]) => [
    quarters.length, display(sum(quarters.map(quarter => quarter.minutes))),
    display(sum(quarters.map(quarter => goalsForPlayer(quarter, player)))),
    display(sum(quarters.map(quarter => quarter.for))), display(sum(quarters.map(quarter => quarter.against))),
  ];
  return <>
    <section className="stats-filters"><header><b>Filters</b>
      <button type="button" className="secondary" onClick={() => setFilters(initialFilters)}>Herstel</button>
    </header><div>{(Object.keys(fields) as (keyof typeof fields)[]).map(field =>
      <label key={field}>{field === 'locatie' ? 'Thuis/uit' : field}
        <select value={filters[field]} onChange={event => setFilters({ ...filters, [field]: event.target.value })}>
          <option value="">Alles</option>{fields[field].map(value => <option key={value}>{value}</option>)}
        </select>
      </label>)}</div></section>
    <div className="stats-tabs">{tabs.map(value => <button key={value} type="button"
      className={value === tab ? 'active' : ''} aria-pressed={value === tab} onClick={() => setTab(value)}>{value}</button>)}</div>
    {tab === 'Wedstrijden' && <Table headers={['Wedstrijd', 'Datum', 'Uitslag', 'Minuten', 'Goals']} rows={selected.map(match => ({
      key: match.id, cells: [matchTitle(match), match.date, result(match), display(sum(match.quarters.filter(quarter =>
        quarter.lineup.some(entry => playerKey(entry.name) === player && entry.line !== 'Bank')
      ).map(quarter => quarter.minutes))), display(sum(match.quarters.map(quarter => goalsForPlayer(quarter, player))))],
    }))} />}
    {tab === 'Posities' && <PositionDevelopment matches={selected} player={player} />}
    {(tab === 'Posities' || tab === 'Combinaties') && <>
      <p>Voor en tegen tellen de geregistreerde kwartscores bij deze positie of combinatie.</p>
      <Table headers={[tab === 'Posities' ? 'Positie' : 'Linie en medespelers', 'Kwarten', 'Minuten', 'Goals', 'Voor', 'Tegen']}
        rows={[...(tab === 'Posities' ? positions : combinations)].sort((a, b) => b[1].length - a[1].length)
          .map(([key, quarters]) => ({ key, cells: [key, ...totals(quarters)] }))} />
    </>}
    {tab === 'Goals' && <Table headers={['Wedstrijd', 'Datum', 'Kwart', 'Positie', 'Totstandkoming', 'Goals']}
      rows={selected.flatMap(match => match.quarters.flatMap(quarter =>
        (quarter.goals ?? []).filter(goal => playerKey(goal.name) === player && goal.count > 0).map((goal, index) => ({
          key: `${match.id}-${quarter.number}-${index}`, cells: [matchTitle(match), match.date,
            quarter.number ?? '—', quarter.lineup.find(entry => playerKey(entry.name) === player)?.position ?? '—',
            goal.route ?? '—', goal.count],
        }))
      ))} />}
  </>;
}
