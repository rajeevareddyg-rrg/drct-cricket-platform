import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import './style.css';

type Player = { id:number; name:string; role:string };
type Fixture = { id:number; opponent:string; venue:string; startsAt:string; format:string; status:string; result:string|null };
type User = { username:string; roles:{authority:string}[] };
type PortalSection = 'live'|'team'|'finance'|'accounts';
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

function DataState({loading,error,empty}:{loading:boolean;error:boolean;empty:string}) {
  return <p className="muted">{loading ? 'Loading…' : error ? 'Could not load. Please try again.' : empty}</p>;
}

function App() {
  const [view,setView] = useState<'home'|'portal'>('home');
  const [portalSection,setPortalSection] = useState<PortalSection>('live');
  const [accountRole,setAccountRole] = useState('PLAYER');
  const [notice,setNotice] = useState('');
  const squad = useQuery({queryKey:['squad'],queryFn:() => api<Player[]>('/public/squad')});
  const fixtures = useQuery({queryKey:['fixtures'],queryFn:() => api<Fixture[]>('/public/fixtures')});
  const session = useQuery({queryKey:['session'],queryFn:() => api<User>('/session'),enabled:view==='portal'});
  const roles = session.data?.roles.map(role => role.authority) ?? [];
  const superAdmin = roles.includes('ROLE_SUPER_ADMIN');
  const teamAccess = roles.some(role => ['ROLE_SUPER_ADMIN','ROLE_ADMIN','ROLE_CAPTAIN'].includes(role));
  const financeAccess = roles.some(role => ['ROLE_SUPER_ADMIN','ROLE_ADMIN','ROLE_FINANCE_MANAGER'].includes(role));
  const team = useQuery({
    queryKey:['live-sheet',session.data?.username,'team'], queryFn:() => api<LiveSnapshot>('/team/live-sheet'),
    enabled:view==='portal' && teamAccess, refetchInterval:15000, refetchOnMount:'always',
  });
  const finance = useQuery({
    queryKey:['live-sheet',session.data?.username,'finance'], queryFn:() => api<LiveSnapshot>('/finance/live-sheet'),
    enabled:view==='portal' && financeAccess, refetchInterval:15000, refetchOnMount:'always',
  });
  const demoTeam = team.data?.configured === false && !team.isError;
  const demoFinance = finance.data?.configured === false && !finance.isError;
  const sections: {key:PortalSection; label:string}[] = [];
  if (demoTeam || demoFinance) sections.push({key:'live',label:'Live records'});
  if (teamAccess) sections.push({key:'team',label:demoTeam ? 'Team operations' : 'Squad & matches'});
  if (financeAccess) sections.push({key:'finance',label:demoFinance ? 'Finance operations' : 'Finance'});
  if (superAdmin) sections.push({key:'accounts',label:'Accounts'});
  const section = sections.find(item => item.key === portalSection)?.key ?? sections[0]?.key;
  const personal = useQuery({queryKey:['personal',session.data?.username],queryFn:() => api<Statement>('/me/statement'),enabled:view==='portal' && roles.includes('ROLE_PLAYER')});
  const [statement,setStatement] = useState<Statement>();
  const [paymentRequest,setPaymentRequest] = useState<{signature:string; id:string}>();
  const [pending,setPending] = useState(false);
  const schedule = (fixtures.data ?? []).filter(match => match.status === 'SCHEDULED').reverse();
  const results = (fixtures.data ?? []).filter(match => match.status === 'COMPLETED');
  const active = view === 'home';
  const navigate = (next:'home'|'portal') => {setNotice('');setView(next);};

  async function submit(event:FormEvent<HTMLFormElement>, action:(data:FormData)=>Promise<void>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setNotice('');
    try { await action(new FormData(form)); setNotice('Saved.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Request failed.'); }
    finally { setPending(false); }
  }

  async function logout() {
    await api('/session/logout',new URLSearchParams());
    client.removeQueries({queryKey:['personal']});
    client.removeQueries({queryKey:['live-sheet']});
    client.setQueryData(['session'],null);
    setStatement(undefined);
    setPaymentRequest(undefined);
    setPortalSection('live');
  }

  return <>
    <header><div className="wrap bar"><button className="brand" onClick={() => navigate('home')}><span>DR</span> Deccan Raisers</button>
      <nav aria-label="Main navigation">{active && <><a href="#fixtures">Fixtures</a><a href="#squad">Squad</a></>}<button onClick={() => navigate(active?'portal':'home')}>{active ? 'Team portal' : 'Public site'}</button></nav>
    </div></header>
    {active ? <main>
      <section className="hero"><div className="wrap"><p className="kicker">BENGALURU CRICKET</p><h1>Deccan<br/><em>Raisers.</em></h1><p>Follow the squad, check upcoming fixtures and see the latest results.</p><a className="primary" href="#fixtures">View fixtures</a></div></section>
      <div className="wrap stack">
        <section id="fixtures"><h2>Upcoming fixtures</h2>{schedule.length ? <div className="grid">{schedule.map(fixture => <Match key={fixture.id} fixture={fixture}/>)}</div> : <DataState loading={fixtures.isLoading} error={fixtures.isError} empty="No fixtures scheduled."/>}</section>
        <section><h2>Latest results</h2>{results.length ? <div className="grid">{results.slice(0,6).map(fixture => <Match key={fixture.id} fixture={fixture}/>)}</div> : <DataState loading={fixtures.isLoading} error={fixtures.isError} empty="No results published."/>}</section>
        <section id="squad"><h2>The squad</h2>{squad.data?.length ? <div className="grid">{squad.data.map(player => <article key={player.id}><h3>{player.name}</h3><p>{player.role}</p></article>)}</div> : <DataState loading={squad.isLoading} error={squad.isError} empty="No players listed."/>}</section>
      </div>
    </main> : <main className="wrap portal">
      <div className="bar portal-heading">
        <h1>Team portal</h1>
        {session.data && <div className="portal-account"><span>{session.data.username}</span><button onClick={() => void logout().catch(error => setNotice(error.message))}>Sign out</button></div>}
      </div>
      {notice && <p className="portal-notice" role="status">{notice}</p>}
      {session.isLoading ? <p>Checking session…</p> : !session.data ? <form onSubmit={event => void submit(event,async data => {
        await api('/session/login',new URLSearchParams({username:String(data.get('username')),password:String(data.get('password'))}));
        await session.refetch();
      })}><h2>Sign in</h2><label>Username<input name="username" required autoComplete="username"/></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password"/></label><button className="primary" disabled={pending}>Sign in</button></form> : <>
        {sections.length > 1 && <nav className="portal-navigation" aria-label="Portal sections">
          {sections.map(item => <button key={item.key} aria-pressed={section===item.key}
            onClick={() => {setPortalSection(item.key);setNotice('');}}>{item.label}</button>)}
        </nav>}
        {(section==='team' && demoTeam || section==='finance' && demoFinance) && <p className="portal-context">Demo operations use sample club records.</p>}
        {roles.includes('ROLE_PLAYER') && (personal.data ? <StatementView statement={personal.data}/> : <DataState loading={personal.isLoading} error={personal.isError} empty="No statement available."/>)}
        {section==='live' && <LiveSheet key="connection" query={demoTeam ? team : finance} title="Live Google Sheet"/>}
        {section==='team' && !demoTeam && <LiveSheet key="team" query={team} title="Squad & matches"/>}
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
        {section==='finance' && demoFinance && statement && <div className="portal-statement"><StatementView statement={statement}/></div>}
      </>}
    </main>}
    <footer><div className="wrap">Deccan Raisers Cricket Team · Bengaluru, India</div></footer>
  </>;
}

type LiveTable = {name:string; headers:string[]; rows:string[][]};
type LiveSnapshot = {configured:boolean; checkedAt:string|null; tables:LiveTable[]};

function LiveSheet({query,title}:{query:{data?:LiveSnapshot;isError:boolean;isPending:boolean};title:string}) {
  const [selection,setSelection] = useState('');
  const [search,setSearch] = useState('');
  const tables = query.data?.tables ?? [];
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
      <nav aria-label="Live sheet views" className="record-navigation">
        {tables.map(entry => <button key={entry.name} aria-pressed={entry === table}
          onClick={() => {setSelection(entry.name); setSearch('');}}>{entry.name}</button>)}
      </nav>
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
  </section>;
}

function FixtureField({fixtures}:{fixtures:Fixture[]}) {
  return <label>Fixture<select name="fixture" required><option value="">Choose a fixture</option>{fixtures.map(fixture => <option value={fixture.id} key={fixture.id}>{fixture.opponent} · {date.format(new Date(fixture.startsAt))}</option>)}</select></label>;
}

function PlayerField({players}:{players:Player[]}) {
  return <label>Player<select name="player" required><option value="">Choose a player</option>{players.map(player => <option value={player.id} key={player.id}>{player.name}</option>)}</select></label>;
}

function Match({fixture}:{fixture:Fixture}) {
  return <article><p className="kicker">{fixture.format}</p><h3>vs {fixture.opponent}</h3><p>{date.format(new Date(fixture.startsAt))} IST · {fixture.venue}</p>{fixture.result && <strong>{fixture.result}</strong>}</article>;
}

function StatementView({statement}:{statement:Statement}) {
  return <section><h2>Wallet statement</h2><p>Wallet {money(statement.balance.wallet)} · Dues {money(statement.balance.dues)}</p>
    <table><thead><tr><th>Entry</th><th>Wallet change</th><th>Dues change</th></tr></thead>
      <tbody>{statement.entries.map(entry => <tr key={entry.id}><td>{entry.kind.toLowerCase().replaceAll('_',' ')}</td><td>{money(entry.walletDelta)}</td><td>{money(entry.duesDelta)}</td></tr>)}</tbody></table></section>;
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);
