import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import crest from './assets/drct-crest.webp';
import jersey from './assets/drct-jersey.webp';
import './style.css';

type Player = { id:number; name:string; role:string };
type Fixture = { id:number; opponent:string; venue:string; startsAt:string; format:string; status:string; result:string|null };
type User = { username:string; roles:{authority:string}[] };
type PortalSection = 'match-day'|'fixtures'|'live'|'team'|'finance'|'accounts'|'kit'|'my-matches'|'my-wallet';
type Statement = { balance:{wallet:number; dues:number}; entries:{id:number; kind:string; walletDelta:number; duesDelta:number}[] };
const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
const inr = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const date = new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const money = (paise:number) => inr.format(paise / 100);

async function api<T>(path:string, body?:object|URLSearchParams):Promise<T> {
  const headers = new Headers();
  if (body) {
    const response = await fetch('/api/v1/session/csrf');
    if (!response.ok) throw new Error('Could not open your session.');
    const csrf = await response.json();
    headers.set(csrf.header, csrf.token);
    if (!(body instanceof URLSearchParams)) headers.set('Content-Type','application/json');
  }
  const response = await fetch('/api/v1' + path, {method:body ? 'POST' : 'GET', headers,
    body:body instanceof URLSearchParams ? body : body && JSON.stringify(body)});
  if (!response.ok) {
    const message = await response.json().catch(() => null);
    throw new Error(message?.detail || (response.status === 401 ? 'Sign-in required or credentials incorrect.' : 'Request failed.'));
  }
  const contents = await response.text();
  return (contents ? JSON.parse(contents) : undefined) as T;
}

type PublicMatch = {id:string;date:string;opponent:string;venue:string;competition:string;result:string;teamScore:string;opponentScore:string};
type PublicClub = {upcoming:PublicMatch[];results:PublicMatch[];
  squad:{name:string;role:string;matchesPlayed:string}[];
  lineups:{matchId:string;starters:string[];impact:string}[]};
type CricketPage = 'home'|'squad'|'matches'|'kit'|'balances';
type PublicBalance = {name:string;value:number};
type PublicBalanceSummary = {outstanding:PublicBalance[];wallets:PublicBalance[]};
type BalanceQuery = {data?:PublicBalanceSummary|null;isPending:boolean;isError:boolean};

type Leader = { player:string; total:number };
type ClubHighlights = {
  tournaments:{name:string;position:string;played:string;won:string;lost:string;points:string}[];
  batting:Leader[]; bowling:Leader[]; matchesWithStats:number; completedMatches:number;
};

function HomeHighlights() {
  const highlights = useQuery({
    queryKey:['public-highlights'],
    queryFn:() => api<ClubHighlights>('/public/highlights'),
    refetchInterval:60000,
  });
  const data = highlights.data;
  if (!data) return <section><h2>Tournaments &amp; team leaders</h2>
    <DataState loading={highlights.isPending} error={highlights.isError} empty="No highlights recorded."/>
  </section>;
  return <>
    <section aria-labelledby="tournament-heading">
      <h2 id="tournament-heading">Active tournaments ({data.tournaments.length})</h2>
      {data.tournaments.length ? <div className="record-table" role="region" aria-label="Tournament standings" tabIndex={0}>
        <table><thead><tr>{['Tournament','Position / status','Played','Won','Lost','Points']
          .map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{data.tournaments.map(tournament => <tr key={tournament.name}>
            <th scope="row">{tournament.name}</th>
            <td>{!tournament.position || tournament.position.toLowerCase()==='ongoing'
              ? 'Rank unavailable' : tournament.position}</td>
            <td>{tournament.played || '—'}</td><td>{tournament.won || '—'}</td>
            <td>{tournament.lost || '—'}</td><td>{tournament.points || '—'}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="muted">No active tournaments recorded.</p>}
    </section>
    <section aria-labelledby="leader-heading">
      <h2 id="leader-heading">Top 5 team performers</h2>
      <p className="muted">Based on recorded stats from {data.matchesWithStats} of {data.completedMatches} completed matches.</p>
      <div className="club-fixtures">
        <Leaderboard title="Most runs" leaders={data.batting}/>
        <Leaderboard title="Most wickets" leaders={data.bowling}/>
      </div>
    </section>
  </>;
}

function Leaderboard({title,leaders}:{title:string;leaders:Leader[]}) {
  return <article className="club-match"><h3>{title}</h3>
    {leaders.length ? <ol className="leader-list">{leaders.map((leader,index) => <li key={leader.player+'-'+index}>
      <span>{leader.player}</span><strong>{leader.total.toLocaleString('en-IN')}</strong>
    </li>)}</ol> : <p className="muted">No recorded performances.</p>}
  </article>;
}

type PublicCricketData = {club?:PublicClub;loading:boolean;failed:boolean;openAvailability:()=>void};

function ClubHome({club,loading,failed,balances,openAvailability}:PublicCricketData & {balances:BalanceQuery}) {
  return <main className="wrap portal club-home">
    <div className="club-intro">
      <div><h1>Deccan Raisers</h1><p className="muted">Cricket team · Bengaluru</p></div>
    </div>
    {failed && <p role="status">Could not refresh club records.</p>}
    <section><div className="availability-heading"><h2>Upcoming fixtures</h2>
      {!!club?.upcoming.length && <button onClick={openAvailability}>Mark availability</button>}
    </div>
      {club?.upcoming.length ? <div className="club-fixtures">{club.upcoming.map(match => <ClubMatch key={match.id} match={match}/>)}</div>
        : <DataState loading={loading} error={failed} empty="No upcoming fixtures listed."/>}
    </section>
    <section><h2>Recent results</h2>
      {club?.results.length ? <div className="club-fixtures">{club.results.slice(0,6).map(match => <ClubMatch key={match.id} match={match}/>)}</div>
        : <DataState loading={loading} error={failed} empty="No results listed."/>}
    </section>
    <HomeHighlights/>
    <section><h2>Balance summary</h2><PublicBalances query={balances}/></section>
  </main>;
}

function ClubMatch({match}:{match:PublicMatch}) {
  return <article className="club-match">
    <p className="match-meta">{[match.date,match.competition].filter(Boolean).join(' · ')}</p>
    <h3>vs {match.opponent}</h3>
    {match.venue && <p>{match.venue}</p>}
    {(match.teamScore || match.opponentScore) && <dl className="match-score">
      <div><dt>DRCT</dt><dd>{match.teamScore || '—'}</dd></div>
      <div><dt>{match.opponent}</dt><dd>{match.opponentScore || '—'}</dd></div>
    </dl>}
    {match.result && <strong className="match-result">{match.result}</strong>}
    {match.result && <MatchPerformances matchId={match.id}/>} 
  </article>;
}

type PublicPerformance = {
  player:string; runs:string; balls:string; overs:string; conceded:string; wickets:string;
  catches:string; stumpings:string; runOuts:string; playerOfMatch:string;
};

function MatchPerformances({matchId}:{matchId:string}) {
  const [expanded,setExpanded] = useState(false);
  const stats = useQuery({
    queryKey:['public-performance',matchId],
    queryFn:() => api<PublicPerformance[]>('/public/matches/'+encodeURIComponent(matchId)+'/performances'),
    enabled:expanded,
  });
  const rows = stats.data ?? [];
  return <details onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Player performances</summary>
    {rows.length ? <>
      {rows[0].playerOfMatch && <p>Player of the Match · {rows[0].playerOfMatch}</p>}
      <div className="record-table" role="region" aria-label="Player performance statistics" tabIndex={0}>
        <table><thead><tr>{['Player','Batting (balls)','Bowling (overs)','Catches','Stumpings','Run-outs']
          .map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((row,index) => <tr key={row.player+'-'+index}>
            <th scope="row">{row.player}</th>
            <td>{row.runs ? row.runs+' ('+row.balls+')' : '—'}</td>
            <td>{row.overs ? row.wickets+'/'+row.conceded+' ('+row.overs+')' : '—'}</td>
            <td>{row.catches || '—'}</td><td>{row.stumpings || '—'}</td><td>{row.runOuts || '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </> : expanded && <DataState loading={stats.isPending} error={stats.isError} empty="No player statistics recorded."/>}
  </details>;
}

function TeamKit() {
  return <section className="live-records team-kit" aria-labelledby="team-kit-title">
    <h2 id="team-kit-title">Team Kit</h2>
    <img src={jersey} width="1122" height="1402" alt="Deccan Raisers orange and black cricket jersey, trousers and cap"/>
  </section>;
}

function PublicCricket({page,club,loading,failed,openAvailability}:PublicCricketData & {page:Exclude<CricketPage,'home'|'balances'>}) {
  const [search,setSearch] = useState('');
  const players = (club?.squad ?? []).filter(player => [player.name,player.role]
    .some(value => value.toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a,b) => a.name.localeCompare(b.name));
  if (page==='kit') return <main className="wrap portal"><TeamKit/></main>;
  if (page==='squad') return <main className="wrap portal">
    <h1>Squad</h1>
    <label>Find a player<input type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>
    {players.length ? <ul className="squad-grid">
      {players.map((player,index) => <li className="squad-card" key={player.name+'-'+index}>
        <div className="squad-player"><div><h3>{player.name}</h3><p>{player.role || 'Player'}</p></div></div>
        <div className="squad-card-footer"><span>{player.matchesPlayed || '0'} matches played</span></div>
      </li>)}
    </ul> : <DataState loading={loading} error={failed} empty={search ? 'No matching players.' : 'No players listed.'}/>}
  </main>;
  return <main className="wrap portal club-home">
    <h1>Fixtures &amp; Results</h1>
    <section><div className="availability-heading"><h2>Upcoming fixtures</h2>
      {!!club?.upcoming.length && <button onClick={openAvailability}>Mark availability</button>}
    </div>
      {club?.upcoming.length ? <div className="club-fixtures">{club.upcoming.map(match => {
        const lineup = club.lineups?.find(item => item.matchId===match.id);
        return <div key={match.id}><ClubMatch match={match}/>
          {lineup && <details><summary>Published playing XI</summary>
            <ol>{lineup.starters.map((name,index) => <li key={index}>{name}</li>)}</ol>
            {lineup.impact && <p>Impact · {lineup.impact}</p>}
          </details>}
        </div>;
      })}</div> : <DataState loading={loading} error={failed} empty="No upcoming fixtures listed."/>}
    </section>
    <section><h2>Results</h2>
      {club?.results.length ? <div className="club-fixtures">{club.results.map(match => <ClubMatch key={match.id} match={match}/>)}</div>
        : <DataState loading={loading} error={failed} empty="No results listed."/>}
    </section>
  </main>;
}

function DataState({loading,error,empty}:{loading:boolean;error:boolean;empty:string}) {
  return <p className="muted">{loading ? 'Loading…' : error ? 'Could not load. Please try again.' : empty}</p>;
}

function App() {
  const [showHome,setShowHome] = useState(true);
  const [cricketPage,setCricketPage] = useState<CricketPage>('home');
  const publicBalances = useQuery({queryKey:['public-balance-summary'],
    queryFn:async () => (await api<PublicBalanceSummary|undefined>('/public/balance-summary')) ?? null,
    enabled:showHome && (cricketPage==='home' || cricketPage==='balances'),refetchInterval:30000});
  const publicClub = useQuery({queryKey:['public-club'],queryFn:() => api<PublicClub>('/public/club'),
    enabled:showHome,refetchInterval:30000});
  const [portalSection,setPortalSection] = useState<PortalSection>('live');
  const [accountRole,setAccountRole] = useState('PLAYER');
  const [notice,setNotice] = useState('');
  const session = useQuery({queryKey:['session'],queryFn:() => api<User>('/session')});
  const roles = session.data?.roles.map(role => role.authority) ?? [];
  const superAdmin = roles.includes('ROLE_SUPER_ADMIN');
  const teamAccess = roles.some(role => ['ROLE_SUPER_ADMIN','ROLE_ADMIN','ROLE_CAPTAIN'].includes(role));
  const financeAccess = roles.some(role => ['ROLE_SUPER_ADMIN','ROLE_ADMIN','ROLE_FINANCE_MANAGER'].includes(role));
  const isPlayer = roles.includes('ROLE_PLAYER');
  const myPortal = useQuery({
    queryKey:['my-portal',session.data?.username], queryFn:() => api<PlayerPortal>('/me/live-player'),
    enabled:isPlayer, refetchInterval:15000,
  });
  const team = useQuery({
    queryKey:['live-sheet',session.data?.username,'team'], queryFn:() => api<LiveSnapshot>('/team/live-sheet'),
    enabled:teamAccess, refetchInterval:15000, refetchOnMount:'always',
  });
  const finance = useQuery({
    queryKey:['live-sheet',session.data?.username,'finance'], queryFn:() => api<LiveSnapshot>('/finance/live-sheet'),
    enabled:financeAccess, refetchInterval:15000, refetchOnMount:'always',
  });
  const demoTeam = team.data?.configured === false && !team.isError;
  const demoFinance = finance.data?.configured === false && !finance.isError;
  const matchDayEnabled = team.data?.tables.some(table => table.name==='Match Day');
  const sections: {key:PortalSection; label:string}[] = [];
  if (isPlayer) sections.push({key:'my-matches',label:'Availability'},{key:'my-wallet',label:'My Wallet'});
  if (demoTeam || demoFinance) sections.push({key:'live',label:'Live records'});
  if (teamAccess) sections.push({key:'team',label:'Cricket'});
  if (financeAccess) sections.push({key:'finance',label:demoFinance ? 'Finance operations' : 'Finance'});
  if (superAdmin) sections.push({key:'accounts',label:'Accounts'});
  sections.push({key:'kit',label:'Team Kit'});
  const cricketSubsection = teamAccess && (portalSection==='fixtures' || portalSection==='match-day' && matchDayEnabled);
  const availabilitySection = portalSection==='my-matches' && !isPlayer && matchDayEnabled;
  const section = availabilitySection ? 'match-day' : cricketSubsection ? portalSection : sections.find(item => item.key === portalSection)?.key ?? sections[0]?.key;
  const cricketOpen = section==='team' || section==='fixtures' || section==='match-day';
  const needsDemoOperations = section==='team' && demoTeam || section==='finance' && demoFinance;
  const squad = useQuery({queryKey:['squad'],queryFn:() => api<Player[]>('/public/squad'),enabled:needsDemoOperations || section==='accounts' && accountRole==='PLAYER'});
  const fixtures = useQuery({queryKey:['fixtures'],queryFn:() => api<Fixture[]>('/public/fixtures'),enabled:needsDemoOperations});
  const personal = useQuery({queryKey:['personal',session.data?.username],queryFn:() => api<Statement>('/me/statement'),enabled:isPlayer && section==='my-wallet' && myPortal.data?.configured===false});
  const [statement,setStatement] = useState<Statement>();
  const [paymentRequest,setPaymentRequest] = useState<{signature:string; id:string}>();
  const [pending,setPending] = useState(false);
  const schedule = (fixtures.data ?? []).filter(match => match.status === 'SCHEDULED').reverse();

  function openAvailability() {
    setPortalSection('my-matches');
    setShowHome(false);
    setNotice('');
  }

  async function submit(event:FormEvent<HTMLFormElement>, action:(data:FormData)=>Promise<void|false>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setNotice('');
    try { if (await action(new FormData(form)) !== false) setNotice('Saved.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Request failed.'); }
    finally { setPending(false); }
  }

  async function logout() {
    await api('/session/logout',new URLSearchParams());
    setNotice('');
    client.removeQueries({queryKey:['personal']});
    client.removeQueries({queryKey:['my-portal']});
    client.removeQueries({queryKey:['live-sheet']});
    client.setQueryData(['session'],null);
    setStatement(undefined);
    setPaymentRequest(undefined);
    setPortalSection('live');
    setCricketPage('home');
    setShowHome(true);
  }

  return <>
    <header><div className="wrap bar"><button className="brand" onClick={() => {setCricketPage('home');setShowHome(true);setNotice('');}} aria-label="Deccan Raisers home"><img className="club-crest" src={crest} alt="" width="48" height="48"/>Deccan Raisers</button>
      <nav aria-label="Main navigation">
        <button aria-current={showHome && cricketPage==='home' ? 'page' : undefined} onClick={() => {setCricketPage('home');setShowHome(true);setNotice('');}}>Home</button>
        {showHome && <button aria-label="Open Finance" onClick={() => {setPortalSection('finance');setShowHome(false);setNotice('');}}>Finance</button>}
        {showHome && <button onClick={() => {setPortalSection(teamAccess ? 'team' : 'my-matches');setShowHome(false);setNotice('');}}>{session.data ? 'Team portal' : 'Sign in'}</button>}
      </nav></div>
    {showHome && <nav className="wrap record-navigation" aria-label="Public cricket">
        {([['squad','Squad'],['matches','Fixtures & Results'],['kit','Team Kit'],['balances','Balance Summary']] as const).map(([key,label]) =>
          <button key={key} aria-current={showHome && cricketPage===key ? 'page' : undefined}
            onClick={() => {setCricketPage(key);setShowHome(true);setNotice('');}}>{label}</button>)}
    </nav>}
    </header>
    {showHome ? (cricketPage==='home' ?
      <ClubHome club={publicClub.data} loading={publicClub.isPending} failed={publicClub.isError} balances={publicBalances} openAvailability={openAvailability}/> :
      cricketPage==='balances' ? <main className="wrap portal club-home">
        <h1>Balance Summary</h1><PublicBalances query={publicBalances}/>
      </main> :
      <PublicCricket key={cricketPage} page={cricketPage} club={publicClub.data}
        loading={publicClub.isPending} failed={publicClub.isError} openAvailability={openAvailability}/>) : <main className="wrap portal">
      <div className="bar portal-heading">
        <h1>Team portal</h1>
        {session.data && <div className="portal-account"><span>{session.data.username}</span><button onClick={() => void logout().catch(error => setNotice(error.message))}>Sign out</button></div>}
      </div>
      {notice && <p className="portal-notice" role="status">{notice}</p>}
      {session.isLoading ? <p>Checking session…</p> : !session.data ? <form onSubmit={event => void submit(event,async data => {
        await api('/session/login',new URLSearchParams({username:String(data.get('username')),password:String(data.get('password'))}));
        await session.refetch();
        return false;
      })}><h2>Sign in</h2><label>Username<input name="username" required autoComplete="username"/></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password"/></label><button className="primary" disabled={pending}>Sign in</button></form> : <>
        {sections.length > 1 && <nav className="portal-navigation" aria-label="Portal sections">
          {sections.map(item => <button key={item.key} aria-pressed={item.key==='team' ? cricketOpen : section===item.key}
            onClick={() => {setPortalSection(item.key);setNotice('');}}>{item.label}</button>)}
        </nav>}
        {(section==='team' && demoTeam || section==='finance' && demoFinance) && <p className="portal-context">Demo operations use sample club records.</p>}
        {(section==='my-matches' || section==='my-wallet') && <PlayerView
          mode={section} portal={myPortal.data} failed={myPortal.isError} loading={myPortal.isPending}
          demoStatement={personal.data} refresh={async () => {await myPortal.refetch();}}/>}
        {section==='live' && <LiveSheet key="connection" query={demoTeam ? team : finance} title="Live Google Sheet"/>}
        {cricketOpen && !demoTeam && <nav className="record-navigation cricket-navigation" aria-label="Cricket sections">
          <button aria-pressed={section==='team'} onClick={() => setPortalSection('team')}>Squad</button>
          <button aria-pressed={section==='fixtures'} onClick={() => setPortalSection('fixtures')}>Fixtures &amp; Results</button>
          {matchDayEnabled && <button aria-pressed={section==='match-day'} onClick={() => setPortalSection('match-day')}>Match Day</button>}
        </nav>}
        {section==='match-day' && team.data && <MatchDay snapshot={team.data} refresh={async () => {await team.refetch();}}/>}
        {section==='team' && !demoTeam && <SquadView query={team} editable={Boolean(matchDayEnabled)}
          refresh={async () => {await team.refetch();}}/>}
        {section==='fixtures' && <LiveSheet key="fixtures" query={team} title="Fixtures & Results" only="Matches"/>}
        {section==='finance' && !demoFinance && <LiveSheet key="finance" query={finance} title="Finance"/>}
        {section==='team' && demoTeam && <div className="grid">
          <form onSubmit={event => void submit(event,async data => {
            await api('/team/players',Object.fromEntries(data)); await squad.refetch();
          })}><h2>Add player</h2><label>Name<input name="name" required maxLength={100}/></label><label>Playing role<input name="role" required maxLength={60}/></label><button className="primary" disabled={pending}>Add player</button></form>
          <form onSubmit={event => void submit(event,async data => {
            const format = String(data.get('format'));
            const costPaise = format === 'T30 Red Ball' ? 850000 : format === 'T30 Pink Ball' ? 800000 : 750000;
            await api('/team/fixtures',{...Object.fromEntries(data),startsAt:String(data.get('startsAt'))+':00+05:30',costPaise});
            await fixtures.refetch();
          })}><h2>Schedule match</h2><label>Opponent<input name="opponent" required maxLength={100}/></label>
            <label>Venue<input name="venue" required maxLength={150}/></label><label>Start time (IST)<input name="startsAt" type="datetime-local" required/></label>
            <label>Format<select name="format"><option>T30 Red Ball</option><option>T30 Pink Ball</option><option>T30 White Ball</option></select></label><button className="primary" disabled={pending}>Schedule</button></form>
          <form onSubmit={event => void submit(event,async data => {
            await api('/team/fixtures/'+Number(data.get('fixture'))+'/result',{result:data.get('result')}); await fixtures.refetch();
          })}><h2>Record result</h2><FixtureField fixtures={schedule}/><label>Result<input name="result" required maxLength={200}/></label><button className="primary" disabled={pending}>Record result</button></form>
        </div>}
        {section==='finance' && demoFinance && <div className="grid">
          <form onSubmit={event => void submit(event,async data => {
            const input = {playerId:Number(data.get('player')),amount:Number(data.get('amount')),fixtureId:data.get('fixture') ? Number(data.get('fixture')) : null};
            const signature = JSON.stringify(input);
            const id = paymentRequest?.signature === signature ? paymentRequest.id : crypto.randomUUID();
            setPaymentRequest({signature,id});
            await api('/finance/cash',{...input,requestId:id});
            setStatement(await api('/finance/players/'+input.playerId));
            setPaymentRequest(undefined);
          })}><h2>Record payment</h2><PlayerField players={squad.data ?? []}/><label>Amount (paise)<input name="amount" type="number" min="1" max="1000000000" required/></label>
            <label>Apply to<select name="fixture"><option value="">Wallet recharge</option>{(fixtures.data ?? []).map(match => <option key={match.id} value={match.id}>Dues · {match.opponent}</option>)}</select></label><button className="primary" disabled={pending}>Record payment</button></form>
          <form onSubmit={event => void submit(event,async data => {
            const players = data.getAll('starter').map(id => ({playerId:Number(id),playing:true,rate:'STANDARD',fixedPaise:0}));
            await api('/finance/fixtures/'+Number(data.get('fixture'))+'/allocate',players);
          })}><h2>Allocate XI fees</h2><FixtureField fixtures={schedule}/><fieldset><legend>Choose eleven starters</legend>{squad.data?.map(player => <label className="check" key={player.id}><input name="starter" type="checkbox" value={player.id}/>{player.name}</label>)}</fieldset><button className="primary" disabled={pending}>Allocate fees</button></form>
          <form onSubmit={event => void submit(event,async data => {
            await api('/finance/fixtures/'+Number(data.get('fixture'))+'/reverse?status='+String(data.get('status')),{}); await fixtures.refetch();
          })}><h2>Reverse match fees</h2><FixtureField fixtures={schedule}/><label>New status<select name="status"><option>POSTPONED</option><option>CANCELLED</option></select></label><button className="primary" disabled={pending}>Reverse fees</button></form>
          <form onSubmit={event => void submit(event,async data => {
            setStatement(await api('/finance/players/'+Number(data.get('player'))));
          })}><h2>Player statement</h2><PlayerField players={squad.data ?? []}/><button className="primary" disabled={pending}>View statement</button></form>
        </div>}
        {section==='kit' && <TeamKit/>}
        {section==='accounts' && <form onSubmit={event => void submit(event,async data => {
          const account = Object.fromEntries(data);
          await api('/users',{...account,playerId:accountRole==='PLAYER' ? Number(account.player) : null});
        })}><h2>Create account</h2><label>Username<input required name="username" autoComplete="off" minLength={3} maxLength={100}/></label>
          <label>Initial password<input type="password" required name="password" autoComplete="new-password" minLength={16} maxLength={72}/></label>
          <label>Access level<select name="role" value={accountRole} onChange={event => setAccountRole(event.target.value)}>
            <option value="PLAYER">Player</option><option value="CAPTAIN">Captain</option>
            <option value="FINANCE_MANAGER">Finance manager</option><option value="ADMIN">Admin</option>
          </select></label>{accountRole==='PLAYER' && <PlayerField players={squad.data ?? []}/>}
          <button className="primary" disabled={pending}>Create account</button>
        </form>}
        {section==='accounts' && team.data?.configured && <form onSubmit={event => void submit(event,async data => {
          await api('/users/live-player-link',Object.fromEntries(data));
          setNotice('Player account linked in Google Sheets.');
          return false;
        })}>
          <h2>Link a player account</h2>
          <label>Existing player username<input name="username" required autoComplete="off"/></label>
          <label>Squad player<select name="playerId" required><option value="">Choose a player</option>
            {team.data.tables.find(table => table.name==='Squad')?.rows.map(row => <option key={row[0]} value={row[0]}>{row[1]} · {row[0]}</option>)}
          </select></label>
          <button className="primary" disabled={pending}>Link account</button>
        </form>}
        {section==='finance' && demoFinance && statement && <div className="portal-statement"><StatementView statement={statement}/></div>}
      </>}
    </main>}
    <footer><div className="wrap">Deccan Raisers Cricket Team · Bengaluru, India</div></footer>
  </>;
}

type LiveTable = {name:string; headers:string[]; rows:string[][]};
type LiveSnapshot = {configured:boolean; checkedAt:string|null; tables:LiveTable[]; availabilityMatchIds?:string[]};

type PlayerFixture = {id:string;date:string;opponent:string;venue:string;competition:string;availability:string;selection:string;deadline:string;votingClosed:boolean};
type PlayerPortal = {configured:boolean;linked:boolean;fixtures:PlayerFixture[];wallet:LiveTable[]};

function PlayerView({mode,portal,failed,loading,demoStatement,refresh}:{
  mode:'my-matches'|'my-wallet';portal?:PlayerPortal;failed:boolean;loading:boolean;
  demoStatement?:Statement;refresh:()=>Promise<void>;
}) {
  const matches = mode==='my-matches';
  return <section className="live-records">
    <h2>{matches ? 'Match availability' : 'My Wallet'}</h2>
    {failed && <p role="status">The workbook could not be refreshed.</p>}
    {loading && <p>Loading your records…</p>}
    {portal && !portal.configured && (matches ? <p>The live workbook is awaiting setup.</p>
      : demoStatement ? <StatementView statement={demoStatement}/> : <p>No wallet statement available.</p>)}
    {portal?.configured && !portal.linked && <p>Ask a club administrator to link your username to your Squad player ID.</p>}
    {portal?.linked && (matches ? (portal.fixtures.length ? <div className="grid">
      {portal.fixtures.map(fixture => <PlayerMatch key={fixture.id} fixture={fixture} refresh={refresh}/>)}
    </div> : <p>No upcoming matches open for availability.</p>) : portal.wallet.map(table => (
      <section key={table.name} className="portal-statement">
        <h3>{table.name}</h3>
        {table.rows.length===0 ? <p className="muted">No records.</p> : <div className="record-table" role="region" aria-label={table.name} tabIndex={0}>
          <table><thead><tr>{table.headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
            <tbody>{table.rows.map((row,index) => <tr key={index}>{row.map((value,column) => <td key={table.headers[column]}>{value || '—'}</td>)}</tr>)}</tbody>
          </table>
        </div>}
      </section>
    )))}
  </section>;
}

function PlayerMatch({fixture,refresh}:{fixture:PlayerFixture;refresh:()=>Promise<void>}) {
  const [notice,setNotice] = useState('');
  const [saving,setSaving] = useState(false);
  const [request,setRequest] = useState<{availability:string;id:string}>();
  async function vote(availability:string) {
    if (availability===fixture.availability) return;
    const id = request?.availability===availability ? request.id : crypto.randomUUID();
    setRequest({availability,id});
    setSaving(true);
    setNotice('');
    try {
      await api('/me/live-player/availability',{matchId:fixture.id,availability,requestId:id});
      await refresh();
      setRequest(undefined);
      setNotice('Availability saved.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save availability.');
    } finally {
      setSaving(false);
    }
  }
  return <article>
    <h3>vs {fixture.opponent}</h3>
    <p>{[fixture.date,fixture.venue,fixture.competition].filter(Boolean).join(' · ')}</p>
    <p>Your response · <strong>{fixture.availability==='Unconfirmed' ? 'No response yet' : fixture.availability}</strong></p>
    {fixture.votingClosed ? <p>Responses closed.</p> : <>
      <div className="record-navigation availability-actions" role="group" aria-label="Your availability">
        <button type="button" disabled={saving} aria-pressed={fixture.availability==='Available'}
          onClick={() => void vote('Available')}>I can play</button>
        <button type="button" disabled={saving} aria-pressed={fixture.availability==='Unavailable'}
          onClick={() => void vote('Unavailable')}>I can’t play</button>
      </div>
      {fixture.deadline && <p>Respond by {formatDeadline(fixture.deadline)}</p>}
    </>}
    {fixture.selection!=='Lineup pending' && <p>Lineup · {fixture.selection}</p>}
    {saving || notice ? <p role="status">{saving ? 'Saving…' : notice}</p> : null}
  </article>;
}

function formatDeadline(value:string) {
  const deadline = new Date(value);
  if (Number.isNaN(deadline.getTime())) return 'Invalid deadline in Google Sheets';
  return deadline.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
}

function MatchDay({snapshot,refresh}:{snapshot:LiveSnapshot;refresh:()=>Promise<void>}) {
  const [matchId,setMatchId] = useState('');
  const [playerSelection,setPlayerSelection] = useState<{matchId:string;ids:string[]}>();
  const [availability,setAvailability] = useState('');
  const [lineupRole,setLineupRole] = useState('');
  const [notice,setNotice] = useState('');
  const [saving,setSaving] = useState(false);
  const [request,setRequest] = useState<{signature:string;id:string}>();
  const fixtures = new Map(snapshot.tables.find(table => table.name==='Matches')?.rows.map(row => [row[0],row] as const));
  const matches = (snapshot.availabilityMatchIds ?? []).flatMap(id => {
    const fixture = fixtures.get(id);
    return fixture ? [fixture] : [];
  });
  const roster = snapshot.tables.find(table => table.name==='Squad')?.rows ?? [];
  const squad = roster.filter(row => !inactiveSquadPlayer(row));
  const activeIds = new Set(squad.map(row => row[0]));
  const match = matches.find(row => row[0]===matchId) ?? matches[0];
  const players = new Map(roster.map(row => [row[0],row[1]]));
  const selected = playerSelection?.matchId===match?.[0]
    ? (playerSelection?.ids ?? []).filter(id => activeIds.has(id)) : [];
  const events = new Map<string,string[]>();
  const seen = new Set<string>();
  for (const row of snapshot.tables.find(table => table.name==='Match Day')?.rows ?? []) {
    if (seen.has(row[0])) continue;
    seen.add(row[0]);
    if (row[1]===match?.[0] && activeIds.has(row[2])) events.set(row[2],row);
  }
  const lineup = [...events.values()].filter(row => row[4]==='Playing XI');
  const impact = [...events.values()].find(row => row[4]==='Impact');
  const responses = [
    {label:'Available',status:'Available'},
    {label:'Unavailable',status:'Unavailable'},
    {label:'Maybe',status:'Maybe'},
    {label:'No response',status:'Unconfirmed'},
  ].map(({label,status}) => ({
    label, players:squad.filter(row => (events.get(row[0])?.[3] || 'Unconfirmed')===status),
  }));

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.length || (!availability && !lineupRole)) return;
    const selection = availability==='Unavailable' ? 'Unselected' : lineupRole || null;
    const entry = {matchId:match[0],playerIds:selected,availability:availability || null,selection};
    const signature = JSON.stringify(entry);
    const id = request?.signature===signature ? request.id : crypto.randomUUID();
    setRequest({signature,id});
    setNotice('');
    setSaving(true);
    try {
      await api('/team/live-sheet/match-day/bulk',{...entry,requestId:id});
      setRequest(undefined);
      setPlayerSelection(undefined);
      setAvailability('');
      setLineupRole('');
      await refresh();
      setNotice(selected.length===1 ? 'Updated 1 player.' : 'Updated '+selected.length+' players.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  const controls = snapshot.tables.find(table => table.name==='Match Control')?.rows.filter(row => row[1]===match?.[0]) ?? [];
  const control = controls[controls.length-1];
  const published = control?.[3]?.split(',').filter(Boolean) ?? [];
  const publishedImpact = control?.[4];
  async function saveControl(action:'deadline'|'publish',deadline?:string) {
    setSaving(true);
    setNotice('');
    try {
      await api('/team/live-sheet/match-control',{matchId:match[0],action,deadline,requestId:crypto.randomUUID()});
      await refresh();
      setNotice(action==='publish' ? 'Lineup published.' : 'Voting deadline saved.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save match settings.');
    } finally {
      setSaving(false);
    }
  }

  async function copyLineup() {
    const lines = ['Deccan Raisers vs '+match[2],[match[1],match[3]].filter(Boolean).join(' · '),
      'Playing XI',...published.map((id,index) => (index+1)+'. '+(players.get(id) ?? id))];
    if (publishedImpact) lines.push('Impact: '+(players.get(publishedImpact) ?? publishedImpact));
    try {await navigator.clipboard.writeText(lines.join('\n'));setNotice('Lineup copied.');}
    catch {setNotice('Could not copy the lineup.');}
  }

  if (!match) return <section><h2>Match Day</h2><p>No upcoming matches open for availability.</p></section>;
  return <section className="live-records">
    <h2>Match Day</h2>
    {matches.length>1 && <label>Match<select value={match[0]} disabled={saving} onChange={event => {setMatchId(event.target.value);setPlayerSelection(undefined);setAvailability('');setLineupRole('');setNotice('');}}>
      {matches.map(row => <option key={row[0]} value={row[0]}>{row[1]} · {row[2]}</option>)}
    </select></label>}
    <article className="availability-panel"><h3>vs {match[2]}</h3>
      <p>{[match[1],match[3],match[4]].filter(Boolean).join(' · ')}</p>
      <div className="availability-responses">
        {responses.filter(group => group.label!=='Maybe' || group.players.length>0).map(group =>
          <details key={group.label}><summary>{group.label} ({group.players.length})</summary>
            {group.players.length ? <ul>{group.players.map(row => <li key={row[0]}>{row[1]}</li>)}</ul>
              : <p>No players</p>}
          </details>)}
      </div>
    </article>
    {squad.length>0 && <details className="availability-panel" key={'picker-'+match[0]}>
      <summary>Select players</summary>
      <form onSubmit={event => void save(event)}>
        <fieldset className="match-player-picker" disabled={saving}>
          <legend>Squad players ({selected.length} selected)</legend>
          {squad.map(row => {
            const checked = selected.includes(row[0]);
            const response = events.get(row[0])?.[3];
            const role = events.get(row[0])?.[4];
            return <label className="check match-player-option" key={row[0]}>
              <input type="checkbox" checked={checked} onChange={event => {
                const ids = event.target.checked ? [...selected,row[0]] : selected.filter(id => id!==row[0]);
                setPlayerSelection({matchId:match[0],ids});
                setNotice('');
              }}/>
              <span>{row[1]}</span>
              <small>{[response && response!=='Unconfirmed' ? response : 'No response',
                role && role!=='Unselected' ? role : ''].filter(Boolean).join(' · ')}</small>
            </label>;
          })}
        </fieldset>
        <label>Availability<select value={availability} disabled={saving} onChange={event => setAvailability(event.target.value)}>
          <option value="">Keep current response</option><option value="Unconfirmed">No response</option>
          <option>Available</option><option>Maybe</option><option>Unavailable</option>
        </select></label>
        <label>Lineup role<select value={availability==='Unavailable' ? 'Unselected' : lineupRole}
          disabled={saving || availability==='Unavailable'} onChange={event => setLineupRole(event.target.value)}>
          <option value="">Keep current role</option><option>Playing XI</option><option>Unselected</option>
          <option disabled={selected.length>1}>Impact</option>
        </select></label>
        <button className="primary" disabled={saving || !selected.length || (!availability && !lineupRole)
            || (lineupRole==='Impact' && selected.length>1 && availability!=='Unavailable')}>
          {saving ? 'Saving…' : 'Apply to selected players'}
        </button>
      </form>
    </details>}
    <details className="availability-panel"><summary>Manage lineup</summary>
      <h3>Draft lineup</h3><p>{lineup.length}/11 starters selected</p>
      {lineup.length>0 && <ol>{lineup.map(row => <li key={row[2]}>{players.get(row[2]) ?? row[2]}</li>)}</ol>}
      {impact && <p>Impact · {players.get(impact[2]) ?? impact[2]}</p>}
      <button className="primary" disabled={saving || lineup.length!==11} onClick={() => void saveControl('publish')}>Publish lineup</button>
      <h3>Published lineup</h3>
      {published.length ? <><ol>{published.map(id => <li key={id}>{players.get(id) ?? id}</li>)}</ol>
        {publishedImpact && <p>Impact · {players.get(publishedImpact) ?? publishedImpact}</p>}
        <button onClick={() => void copyLineup()}>Copy published lineup</button></> : <p>Lineup pending</p>}
    </details>
    <details className="availability-panel" key={match[0]}>
      <summary>{control?.[2] ? 'Change response deadline' : 'Set response deadline'}</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get('deadline'));
        void saveControl('deadline',new Date(value+'+05:30').toISOString());
      }}>
        {control?.[2] && <p>Current deadline · {formatDeadline(control[2])}</p>}
        <label>Set deadline (Bengaluru time)<input type="datetime-local" name="deadline" required/></label>
        <button disabled={saving}>Save deadline</button>
      </form>
    </details>
    {notice && <p role="status" style={{marginTop:'.75rem'}}>{notice}</p>}
  </section>;
}

function sheetRupees(value:string|undefined):number|null {
  const normalized = value?.trim().replace(/[₹,\s]/g,'');
  if (!normalized || !/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized)*100);
}

function financeSum(table:LiveTable, column:string, rows=table.rows):number|null {
  const index = table.headers.indexOf(column);
  if (index<0) return null;
  let total = 0;
  for (const row of rows) {
    const amount = sheetRupees(row[index]);
    if (amount===null) return null;
    total += amount;
  }
  return total;
}

function FinanceSummary({matches,wallet,payments}:{matches:LiveTable;wallet:LiveTable;payments:LiveTable}) {
  const stages = matches.headers.indexOf('Account Stage');
  const tracked = matches.rows.filter(row => ['Accounts Open','Settled','Accounts Closed'].includes(row[stages]));
  const amount = (value:number|null) => value===null ? '—' : money(value);
  const balances = (column:string) => {
    const index = wallet.headers.indexOf(column);
    const playerIndex = wallet.headers.indexOf('Player');
    return wallet.rows.flatMap(row => {
      const value = sheetRupees(row[index]);
      return value!==null && value>0 ? [{id:row[0],name:row[playerIndex],value}] : [];
    }).sort((a,b) => b.value-a.value);
  };
  const verification = payments.headers.indexOf('Verification Status');
  const receiptReview = verification<0 ? null : payments.rows.filter(row => row[verification]?.trim().toLowerCase()!=='verified').length;
  const costs = matches.headers.indexOf('Cost Verified');
  const costReview = costs<0 ? null : tracked.filter(row => row[costs]?.trim().toLowerCase()!=='verified').length;
  const metrics = [
    ['Recorded match costs', financeSum(matches,'Match Cost',tracked)],
    ['Player fees charged', financeSum(matches,'Player Charges',tracked)],
    ['Fees covered', financeSum(matches,'Fees Covered',tracked)],
    ['Player dues', financeSum(wallet,'Total Outstanding')],
    ['Wallets applied to fees', financeSum(wallet,'Wallet Used')],
    ['Direct payments recorded', financeSum(wallet,'Direct Paid')],
    ['Current player wallets', financeSum(wallet,'Current Wallet')],
    ['Team funding gap', financeSum(matches,'Team Funding Gap',tracked)],
  ] as const;
  return <div className="finance-summary">
    <div className="grid">
      {metrics.map(([name,value]) => <article key={name}><p>{name}</p><h3>{amount(value)}</h3></article>)}
    </div>
    <p className="muted">Fees covered include wallet deductions and direct payments. Wallet balances are amounts held for players.</p>
    <div className="finance-detail-grid">
      <PlayerBalanceTable title="Positive wallet balances" amountLabel="Wallet balance" players={balances('Current Wallet')}/>
      <PlayerBalanceTable title="Outstanding by player" amountLabel="Outstanding" players={balances('Total Outstanding')}/>
    </div>
    <p className="muted">{tracked.length} matches with tracked accounts
      {costReview!==null && <> · {costReview} costs without verification</>}
      {receiptReview!==null && <> · {receiptReview} payment entries without verified receipts</>}
    </p>
  </div>;
}

function PublicBalances({query}:{query:BalanceQuery}) {
  if (!query.data) return <DataState loading={query.isPending} error={query.isError} empty="No balance summary is available."/>;
  const tables = [
    {title:'Outstanding dues',amountLabel:'Amount owed',rows:query.data.outstanding},
    {title:'Positive wallet balances',amountLabel:'Wallet balance',rows:query.data.wallets},
  ];
  return <>
    {query.isError && <p role="status">Could not refresh balances. Showing the last successful update.</p>}
    <div className="finance-detail-grid">
      {tables.map(({title,amountLabel,rows}) => <PlayerBalanceTable key={title} title={title} amountLabel={amountLabel}
        players={rows.map((player,index) => ({...player,id:String(index)}))}
        total={rows.reduce((sum,player) => sum+player.value,0)}/>)}
    </div>
  </>;
}

function PlayerBalanceTable({title,amountLabel,players,total}:{title:string;amountLabel:string;players:{id:string;name:string;value:number}[];total?:number}) {
  return <section>
    <h3>{title}</h3>
    {players.length || total!==undefined ? <div className="record-table player-balances" role="region" aria-label={title} tabIndex={0}>
      <table><thead><tr><th scope="col">Player</th><th scope="col">{amountLabel}</th></tr></thead>
        <tbody>{players.map(player => <tr key={player.id}><td>{player.name}</td><td>{money(player.value)}</td></tr>)}</tbody>
        {total!==undefined && <tfoot><tr><th scope="row">Total</th><td>{money(total)}</td></tr></tfoot>}
      </table>
    </div> : <p className="muted">No balances to show.</p>}
  </section>;
}

function inactiveSquadPlayer(row:string[]) {
  return row[2]?.trim().toLowerCase()==='inactive';
}

function SquadView({query,editable,refresh}:{query:{data?:LiveSnapshot;isError:boolean;isPending:boolean};editable:boolean;refresh:()=>Promise<void>}) {
  const [search,setSearch] = useState('');
  const [showInactive,setShowInactive] = useState(false);
  const [adding,setAdding] = useState(false);
  const [removeId,setRemoveId] = useState('');
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState('');
  const roster = query.data?.tables.find(table => table.name==='Squad')?.rows ?? [];
  const inactive = roster.filter(inactiveSquadPlayer).length;
  const term = search.trim().toLowerCase();
  const visible = roster.filter(row => inactiveSquadPlayer(row)===showInactive &&
    [row[0],row[1],row[3]].some(value => value?.toLowerCase().includes(term)))
    .sort((a,b) => a[1].localeCompare(b[1]));

  async function save(action:'add'|'remove'|'restore',fields:Record<string,unknown>,name:string) {
    setSaving(true);
    setMessage('');
    try {
      await api('/team/live-sheet/squad',{action,...fields});
      await refresh();
      setAdding(false);
      setRemoveId('');
      if (action==='add' || action==='restore') {
        setSearch('');
        setShowInactive(false);
      }
      setMessage(action==='remove' ? name+' moved to Inactive.' : name+' is on the active squad.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The squad change could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="live-records squad-view">
    <div className="squad-heading">
      <h2>Squad</h2>
      {editable && !query.isError && <button type="button" className="primary" aria-expanded={adding}
        onClick={() => {setAdding(!adding);setRemoveId('');}}> {adding ? 'Close form' : 'Add player'}</button>}
    </div>
    {query.isPending && <p role="status">Loading squad…</p>}
    {query.isError && <p role="status">Could not refresh the squad from Google Sheets.</p>}
    {message && <p role="status">{message}</p>}
    {adding && <form className="squad-form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const name = String(data.get('name')).trim();
      void save('add',{name,role:data.get('role')},name);
    }}>
      <label>Player name<input name="name" required maxLength={100}/></label>
      <label>Team role<input name="role" maxLength={60} placeholder="Optional"/></label>
      <button className="primary" disabled={saving || query.isError}>{saving ? 'Saving…' : 'Save player'}</button>
    </form>}
    {query.data?.configured && <>
      <div className="squad-toolbar">
        <div className="record-navigation" role="group" aria-label="Squad status">
          <button aria-pressed={!showInactive} onClick={() => {setShowInactive(false);setRemoveId('');}}>Active · {roster.length-inactive}</button>
          <button aria-pressed={showInactive} onClick={() => {setShowInactive(true);setRemoveId('');}}>Inactive · {inactive}</button>
        </div>
        <label>Find a player<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, role or ID"/></label>
      </div>
      {visible.length ? <ul className="squad-grid">
        {visible.map(([id,name,,role,matches]) => <li className="squad-card" key={id}>
          <div className="squad-player">
            <span className="squad-initials" aria-hidden="true">{name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('')}</span>
            <div><h3>{name}</h3><p>{role || 'Player'} · {id}</p></div>
          </div>
          <div className="squad-card-footer"><span>{matches || '0'} matches played</span>
            {editable && (showInactive ? <button disabled={saving || query.isError}
              aria-label={'Restore '+name} onClick={() => void save('restore',{playerId:id},name)}>Restore</button> :
              <button disabled={saving || query.isError} aria-label={'Remove '+name} aria-expanded={removeId===id}
                onClick={() => setRemoveId(removeId===id ? '' : id)}>Remove</button>)}
          </div>
          {removeId===id && <div className="squad-confirm">
            <p>Remove {name} from the active squad? Match and finance history will be kept.</p>
            <button disabled={saving || query.isError} onClick={() => void save('remove',{playerId:id},name)}>Confirm removal</button>
            <button disabled={saving} onClick={() => setRemoveId('')}>Cancel</button>
          </div>}
        </li>)}
      </ul> : <p>{term ? 'No players match your search.' : showInactive ? 'No inactive players.' : 'No active players.'}</p>}
    </>}
  </section>;
}

function LiveSheet({query,title,only}:{query:{data?:LiveSnapshot;isError:boolean;isPending:boolean};title:string;only?:string}) {
  const [selection,setSelection] = useState('');
  const [search,setSearch] = useState('');
  const tables = query.data?.tables.filter(table => only ? table.name===only : !['Match Day','Match Control'].includes(table.name)) ?? [];
  const matchFinance = tables.find(entry => entry.name==='Match finance');
  const wallet = tables.find(entry => entry.name==='Wallet balances');
  const payments = tables.find(entry => entry.name==='Payments');
  const showSummary = title==='Finance' && matchFinance && wallet && payments;
  const summaryActive = showSummary && (selection==='' || selection==='Summary');
  const table = tables.find(entry => entry.name === selection) ?? tables[0];
  const term = search.trim().toLowerCase();
  const rows = table?.rows.filter(row => row.some(value => value.toLowerCase().includes(term))) ?? [];
  const checkedAt = query.data?.checkedAt;
  const failed = query.isError;
  return <section className="live-records" aria-labelledby="live-sheet-title">
    <h2 id="live-sheet-title">{title}</h2>
    {failed && <p role="status">A live sheet read failed. Available records are from the last successful check.</p>}
    {!table && !failed && <p role="status">{query.isPending ? 'Connecting…' : 'Google Sheets connection is awaiting setup.'}</p>}
    {table && <>
      <p className="muted">Make changes in Google Sheets. This view refreshes automatically.</p>
      {!only && <nav aria-label="Live sheet views" className="record-navigation">
        {showSummary && <button aria-pressed={Boolean(summaryActive)} onClick={() => setSelection('Summary')}>Summary</button>}
        {tables.map(entry => <button key={entry.name} aria-pressed={!summaryActive && entry === table}
          onClick={() => {setSelection(entry.name); setSearch('');}}>{entry.name}</button>)}
      </nav>}
      {summaryActive && matchFinance && wallet && payments ? <FinanceSummary matches={matchFinance} wallet={wallet} payments={payments}/> : <>
      <div className="record-toolbar">
        <label>Search {table.name.toLowerCase()}
          <input type="search" value={search} onChange={event => setSearch(event.target.value)}/>
        </label>
        <p className="muted" role="status">{rows.length} of {table.rows.length} records
          {checkedAt && <> · Checked {new Date(checkedAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST</>}
        </p>
      </div>
      <div className="record-table" role="region" aria-label={table.name} tabIndex={0}>
        <table><thead><tr>{table.headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
          <tbody>{rows.length===0 && <tr><td colSpan={table.headers.length}>No matching records.</td></tr>}{rows.map(row => <tr key={row[0]}>{row.map((value,index) => <td key={table.headers[index]}>{value || '—'}</td>)}</tr>)}</tbody>
        </table>
      </div>
      </>}
    </>}
  </section>;
}

function FixtureField({fixtures}:{fixtures:Fixture[]}) {
  return <label>Fixture<select name="fixture" required><option value="">Choose a fixture</option>{fixtures.map(fixture => <option value={fixture.id} key={fixture.id}>{fixture.opponent} · {date.format(new Date(fixture.startsAt))}</option>)}</select></label>;
}

function PlayerField({players}:{players:Player[]}) {
  return <label>Player<select name="player" required><option value="">Choose a player</option>{players.map(player => <option value={player.id} key={player.id}>{player.name}</option>)}</select></label>;
}

function StatementView({statement}:{statement:Statement}) {
  return <section><h2>Wallet statement</h2><p>Wallet {money(statement.balance.wallet)} · Dues {money(statement.balance.dues)}</p>
    <table><thead><tr><th>Entry</th><th>Wallet change</th><th>Dues change</th></tr></thead>
      <tbody>{statement.entries.map(entry => <tr key={entry.id}><td>{entry.kind.toLowerCase().replaceAll('_',' ')}</td><td>{money(entry.walletDelta)}</td><td>{money(entry.duesDelta)}</td></tr>)}</tbody></table></section>;
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);