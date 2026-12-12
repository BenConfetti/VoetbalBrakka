import { useState } from 'react';
import { ArchivePlayerStatistics, ArchiveScoreStatistics, ArchiveTeamStatistics, archivePlayers, matchTitle, result } from './archive-statistics';
import type { ArchiveMatch, ArchiveQuarter } from './archive-statistics';
import source from './historical-football.json';
import styles from './competition-view.module.css';
import archiveStyles from './historical-archive.module.css';

type MatchRow = [
  row: number, id: number | null, date: string, season: number | null,
  club: string, team: string, ownTeam: string, competition: string,
  opponent: string, opponentTeam: string, location: string | null, played: string,
  goalsFor: number, goalsAgainst: number, roles: (string | null)[],
  noudGoals: number | null, noudAgainst: number | null, penalty: string | null,
];

const archive = source as {
  matches: MatchRow[];
  positions: [number, number, string, string][];
  scorers: string[];
  goals: [number, number | null, (number | null)[], number | null][];
  against: [number, number, number][];
};
const roles: Record<string, string> = {
  GK: 'Keeper', D: 'Verdediging', M: 'Middenveld', F: 'Aanval',
  MF: 'Middenveld / aanval', R: 'Bank',
};
const dateFormat = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeZone: 'UTC' });

function seasonFor(date: string) {
  const [year, month] = date.split('-').map(Number);
  const start = month >= 8 ? year : year - 1;
  return `${start}/${start + 1}`;
}

function historicalMatch(match: MatchRow): ArchiveMatch {
  const [row, id, date, , club, team, , competition, opponent, opponentTeam, location, played, gf, ga, noudRoles, noudGoals] = match;
  const quarters = [1, 2, 3, 4, null].flatMap(number => {
    const positionRows = archive.positions.filter(([matchId, q]) => matchId === id && q === number);
    const goalRow = archive.goals.find(([matchId, q]) => matchId === id && q === number);
    const against = archive.against.find(([matchId, q]) => matchId === id && q === number)?.[2] ?? null;
    const lineup = positionRows.flatMap(([, , code, names]) => names.split('-').map(name => ({
      name: name.trim(), line: roles[code] ?? code, position: roles[code] ?? code,
    })));
    const noudRole = number && played === 'Ja' ? roles[noudRoles[number - 1] ?? ''] : undefined;
    if (noudRole && !lineup.some(entry => entry.name === 'Noud')) {
      lineup.push({ name: 'Noud', line: noudRole, position: noudRole });
    }
    const hasNoudTotal = number === null && !archive.goals.some(([matchId]) => matchId === id) && noudGoals !== null;
    const goals = goalRow ? goalRow[2].flatMap((count, index) =>
      count ? [{ name: archive.scorers[index], count }] : []
    ) : hasNoudTotal && noudGoals > 0 ? [{ name: 'Noud', count: noudGoals }] : null;
    if (!lineup.length && !goalRow && against === null && !goals) return [];
    return [{ number, minutes: number === null ? 0 : 10, lineup, goals, for: goalRow?.[3] ?? null, against }];
  });
  const completeRegistration = [1, 2, 3, 4].every(number => {
    const lines = archive.positions.filter(([matchId, q]) => matchId === id && q === number);
    const goals = archive.goals.find(([matchId, q]) => matchId === id && q === number);
    return ['GK', 'D', 'M', 'F'].every(line => lines.some(([, , code, names]) => code === line && names.trim())) &&
      goals?.[3] != null && goals[2].reduce<number>((total, count) => total + (count ?? 0), 0) === goals[3];
  }) && quarters.filter(quarter => quarter.number !== null)
    .reduce((total, quarter) => total + (quarter.for ?? 0), 0) === gf;
  return { id: `excel-${row}`, date, season: seasonFor(date), team: `${club} ${team}`, opponent: `${opponent} ${opponentTeam}`,
    location: location === 'Uit' ? 'away' : location === 'Thuis' ? 'home' : '', for: gf, against: ga, competition, completeRegistration, quarters };
}

function MatchDetails({ match }: { match: ArchiveMatch }) {
  const [quarter, setQuarter] = useState(1);
  const away = match.location === 'away';
  const left = away ? match.opponent : match.team;
  const right = away ? match.team : match.opponent;
  const lineup = match.quarters.find(entry => entry.number === quarter)?.lineup ?? [];
  const lines = [...new Set(lineup.map(entry => entry.line))].filter(line => line !== 'Bank');
  const goals = (entry: ArchiveQuarter) => entry.goals?.map(goal => `${goal.name} (${goal.count})`).join(', ');
  return <>
    <div className="score-card">
      <div className="score-meta">{dateFormat.format(new Date(match.date))}{!match.location && ' · Thuis/uit onbekend'}</div>
      <div className="score-main"><div className="team-badge"><strong>{left}</strong></div>
        <div className="score-center"><b>{result(match)}</b></div>
        <div className="team-badge"><strong>{right}</strong></div>
      </div>
      <div className="score-timeline">{match.quarters.filter(entry => entry.for !== null || entry.against !== null || entry.goals !== null).map(entry =>
        <section key={entry.number ?? 'match'} className="score-quarter">
          <div className="score-quarter-label"><span>{entry.number ? `Kwart ${entry.number}` : 'Goals zonder kwartverdeling'}</span></div>
          <div className={archiveStyles.scoreRow}><span>{away ? null : goals(entry)}</span>
            <strong>{(away ? entry.against : entry.for) ?? '—'}–{(away ? entry.for : entry.against) ?? '—'}</strong>
            <span>{away ? goals(entry) : null}</span>
          </div>
        </section>)}</div>
    </div>
    <nav className="quarter-tabs" aria-label="Opstelling per kwart">{[1, 2, 3, 4].map(value =>
      <button key={value} type="button" className={quarter === value ? 'active' : ''} aria-pressed={quarter === value}
        onClick={() => setQuarter(value)}>{value}e kwart</button>)}</nav>
    <section className="panel lineup-panel">
      <div className="panel-head"><h2>Opstelling</h2></div>
      {lines.length ? <div className={`pitch ${archiveStyles.pitch}`}>
        <div className="halfway" /><div className="center-circle" />
        {['Aanval', 'Middenveld / aanval', 'Middenveld', 'Verdediging', 'Keeper'].filter(line => lines.includes(line)).map(line =>
          <div key={line} className={archiveStyles.line}>{lineup.filter(entry => entry.line === line).map(entry =>
            <div className="player" key={entry.name}>
              <b className={line === 'Middenveld / aanval' ? archiveStyles.mixedPosition : `position-${line.toLowerCase()}`}>{entry.name[0]}</b>
              <span>{entry.name}</span><small>{entry.line}</small>
            </div>
          )}</div>)}
      </div> : <div className="empty">Geen veldposities geregistreerd voor dit kwart.</div>}
      {lineup.some(entry => entry.line === 'Bank') && <div className={archiveStyles.details}>Bank: {lineup.filter(entry => entry.line === 'Bank').map(entry => entry.name).join(', ')}</div>}
    </section>
  </>;
}


export default function HistoricalArchive({ currentMatches, currentSeason }: { currentMatches: ArchiveMatch[]; currentSeason: string }) {
  const allMatches = [...archive.matches.map(historicalMatch), ...currentMatches];
  const finishedMatches = allMatches.filter(match => !match.unfinished);
  const seasons = [...new Set([currentSeason, ...allMatches.map(match => match.season)])].sort().reverse();
  const [season, setSeason] = useState(currentSeason);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [tab, setTab] = useState('Wedstrijden');
  const [player, setPlayer] = useState('');
  const players = archivePlayers(finishedMatches);
  const activeMatch = allMatches.find(match => match.id === openRow);
  const matches = allMatches.filter(match => !season || match.season === season).sort((a, b) => b.date.localeCompare(a.date));
  const finished = matches.filter(match => !match.unfinished);
  const wins = finished.filter(match => match.for > match.against).length;
  const draws = finished.filter(match => match.for === match.against).length;
  const goalsFor = finished.reduce((total, match) => total + match.for, 0);
  const goalsAgainst = finished.reduce((total, match) => total + match.against, 0);
  return <section className={`dashboard-card ${archiveStyles.archive}`}>
    <header><h2>Data uit vorige seizoenen</h2></header>
    <nav className="stats-tabs" aria-label="Historisch archief">{['Wedstrijden', 'Spelersoverzicht', 'Spelerstatistieken', 'Overige statistieken'].map(value =>
      <button type="button" key={value} className={tab === value ? 'active' : ''} aria-pressed={tab === value}
        onClick={() => { setTab(value); setOpenRow(null); }}>{value}</button>)}</nav>
    {tab === 'Spelersoverzicht' && <ArchiveTeamStatistics matches={finishedMatches} onPlayer={key => {
      setPlayer(key); setTab('Spelerstatistieken');
    }} />}
    {tab === 'Spelerstatistieken' && <div className={archiveStyles.details}>
      <label>Speler <select value={player || players[0]?.[0] || ''} onChange={event => setPlayer(event.target.value)}>
        {players.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <ArchivePlayerStatistics key={player || players[0]?.[0]} matches={finishedMatches} player={player || players[0]?.[0] || ''} />
    </div>}
    {tab === 'Overige statistieken' && <div className={archiveStyles.details}>
      <ArchiveScoreStatistics matches={finishedMatches} />
    </div>}
    {tab === 'Wedstrijden' && (activeMatch ? <div className={archiveStyles.details}>
      <button type="button" className="secondary" onClick={() => setOpenRow(null)}>← Terug naar wedstrijden</button>
      <MatchDetails match={activeMatch} />
    </div> : <>
    <div className={archiveStyles.details}>
      <label>Seizoen <select value={season} onChange={event => setSeason(event.target.value)}>
        <option value="">Alle wedstrijden</option>
        {seasons.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <p>{finished.length} afgelopen wedstrijden · {wins} gewonnen · {draws} gelijk · {finished.length - wins - draws} verloren · {goalsFor} voor · {goalsAgainst} tegen</p>
    </div>
    <div className={styles.tableScroll} role="region" aria-label="Historische uitslagen" tabIndex={0}>
      <table className={styles.standings}>
        <thead><tr>{['Datum', 'Wedstrijd', 'Thuis/uit', 'Klasse / type', 'Uitslag', 'Details'].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{matches.map(game => {
          return <tr key={game.id}>
            <td><time dateTime={game.date}>{dateFormat.format(new Date(game.date))}</time></td>
            <th scope="row">{matchTitle(game)}</th>
            <td>{game.location === 'home' ? 'Thuis' : game.location === 'away' ? 'Uit' : '—'}</td><td>{game.competition ?? '—'}</td><td><strong>{game.unfinished ? '—' : result(game)}</strong></td>
            <td><button type="button" className="secondary small-button"
              onClick={() => setOpenRow(game.id)}>Open</button></td>
          </tr>;
        })}</tbody>
      </table>
    </div></>)}
  </section>;
}
