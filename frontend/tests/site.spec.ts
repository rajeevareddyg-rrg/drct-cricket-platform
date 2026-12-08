import { test, expect } from '@playwright/test';

test('public homepage and team sign-in work on mobile', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/v1/public/club', route => route.fulfill({json:{
    upcoming:[{id:'M1',date:'10-Feb-27',opponent:'Public Opponent',venue:'Ground',competition:'League'}],
    results:[],squad:[{name:'Public Player',role:'Bowler',matchesPlayed:'5'}],
    lineups:[{matchId:'M1',starters:['Public Player'],impact:''}],
  }}));
  await page.route('**/api/v1/public/balance-summary', route => route.fulfill({json:{
    outstanding:[{name:'Public Dues Player',value:35000},{name:'Other Dues Player',value:15000}],
    wallets:[{name:'Public Wallet Player',value:42500}],
  }}));
  await page.goto('/');
  await expect(page.getByRole('region',{name:'Outstanding dues'}).getByRole('row',{name:'Total ₹500.00'})).toBeVisible();
  await page.getByRole('button',{name:'Balance Summary',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Balance Summary',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Positive wallet balances'}).getByRole('row',{name:'Public Wallet Player ₹425.00'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Positive wallet balances'}).getByRole('row',{name:'Total ₹425.00'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Squad',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Public Player'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Add player',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Fixtures & Results',exact:true}).click();
  await page.getByText('Published playing XI',{exact:true}).click();
  await expect(page.getByRole('listitem').filter({hasText:'Public Player'})).toBeVisible();
  await page.getByRole('button',{name:'Team Kit',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Team Kit'})).toBeVisible();
  await page.getByRole('button',{name:'Open Finance',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Team portal'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.DRCT_ADMIN_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Cricket'}).click();
  await expect(page.getByRole('heading',{name:'Schedule match'})).toBeVisible();
  await page.getByRole('button',{name:'Finance operations'}).click();
  await expect(page.getByRole('heading',{name:'Allocate XI fees'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
});

test('administrator can schedule, collect wallet funds and reverse match fees', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.DRCT_ADMIN_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Cricket'}).click();
  const fixtureForm = page.locator('form').filter({has:page.getByRole('heading',{name:'Schedule match'})});
  const playerForm = page.locator('form').filter({has:page.getByRole('heading',{name:'Add player'})});
  await playerForm.getByLabel('Name').fill('Browser Test Bowler');
  await playerForm.getByLabel('Playing role').fill('Bowler');
  await playerForm.getByRole('button',{name:'Add player'}).click();
  await expect(page.getByText('Saved.',{exact:true})).toBeVisible();
  await fixtureForm.getByLabel('Opponent').fill('Browser Test XI');
  await fixtureForm.getByLabel('Venue').fill('Browser Test Ground');
  await fixtureForm.getByLabel('Start time (IST)').fill('2027-02-10T12:30');
  await fixtureForm.getByRole('button',{name:'Schedule',exact:true}).click();
  await expect(page.getByText('Saved.',{exact:true})).toBeVisible();

  await page.getByRole('button',{name:'Finance operations'}).click();
  const payment = page.locator('form').filter({has:page.getByRole('heading',{name:'Record payment'})});
  await payment.getByRole('combobox',{name:'Player',exact:true}).selectOption({label:'Browser Test Bowler'});
  await payment.getByLabel('Amount (paise)').fill('100000');
  await payment.getByRole('button',{name:'Record payment'}).click();
  const wallet = page.getByRole('heading',{name:'Wallet statement'});
  await expect(wallet).toBeVisible();

  const allocate = page.locator('form').filter({has:page.getByRole('heading',{name:'Allocate XI fees'})});
  const fixture = await allocate.locator('option').filter({hasText:'Browser Test XI'}).getAttribute('value');
  expect(fixture).toBeTruthy();
  await allocate.getByRole('combobox',{name:'Fixture',exact:true}).selectOption(fixture!);
  await allocate.getByLabel('Browser Test Bowler',{exact:true}).check();
  const candidates = await allocate.getByRole('checkbox').all();
  expect(candidates.length).toBeGreaterThanOrEqual(11);
  let selected = 0;
  for (const candidate of candidates) {
    if (await candidate.isChecked()) continue;
    await candidate.check();
    if (++selected === 10) break;
  }
  await allocate.getByRole('button',{name:'Allocate fees'}).click();
  await expect(page.getByText('Saved.',{exact:true})).toBeVisible();

  const reverse = page.locator('form').filter({has:page.getByRole('heading',{name:'Reverse match fees'})});
  await reverse.getByRole('combobox',{name:'Fixture',exact:true}).selectOption(fixture!);
  await reverse.getByRole('combobox',{name:'New status'}).selectOption('CANCELLED');
  await reverse.getByRole('button',{name:'Reverse fees'}).click();
  await expect(page.getByText('Saved.',{exact:true})).toBeVisible();

  const statement = page.locator('form').filter({has:page.getByRole('heading',{name:'Player statement'})});
  await statement.getByRole('combobox',{name:'Player',exact:true}).selectOption({label:'Browser Test Bowler'});
  await statement.getByRole('button',{name:'View statement'}).click();
  await expect(page.getByRole('cell',{name:'match reversal'})).toBeVisible();
  await expect(page.getByText(/Wallet ₹1,000\.00 · Dues ₹0\.00/)).toBeVisible();
});

test('live finance uses workbook records and hides demo payment forms', async ({page}) => {
  const checkedAt = '2026-12-03T06:00:00Z';
  let players = [['P1','Workbook Player','Active','Bowler','5']];
  await page.route('**/api/v1/team/live-sheet', route => route.fulfill({json:{
    configured:true, checkedAt, tables:[{name:'Squad',headers:['Player ID','Player Name','Squad Status','Team Role','Matches Played'],rows:players},
      {name:'Match Day',headers:[],rows:[]}],
  }}));
  await page.route('**/api/v1/team/live-sheet/squad', async route => {
    const change = route.request().postDataJSON();
    if (change.action==='add') {
      expect(change).toMatchObject({name:'New batter',role:'Batter'});
      players = [...players,['P2',change.name,'Active',change.role,'0']];
    } else {
      expect(change.playerId).toBe('P2');
      players = players.map(row => row[0]===change.playerId
        ? [row[0],row[1],change.action==='remove' ? 'Inactive' : 'Active',row[3],row[4]] : row);
    }
    await route.fulfill({status:204});
  });
  await page.route('**/api/v1/finance/live-sheet', route => route.fulfill({json:{
    configured:true, checkedAt, tables:[{name:'Payments',headers:['Payment ID','Player Name','Amount'],rows:[['R1','Workbook Player','₹500']]}],
  }}));
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.DRCT_ADMIN_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Finance',exact:true}).click();
  await expect(page.getByRole('cell',{name:'Workbook Player'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Public site'})).toHaveCount(0);
  await page.reload();
  await page.getByRole('button',{name:'Team portal',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Squad',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Add player',exact:true}).click();
  await page.getByLabel('Player name').fill('New batter');
  await page.getByLabel('Team role').fill('Batter');
  await page.getByRole('button',{name:'Save player'}).click();
  await expect(page.getByRole('heading',{name:'New batter'})).toBeVisible();
  await page.getByRole('button',{name:'Remove New batter'}).click();
  await page.getByRole('button',{name:'Confirm removal'}).click();
  await expect(page.getByRole('heading',{name:'New batter'})).toHaveCount(0);
  await page.getByRole('button',{name:'Inactive · 1',exact:true}).click();
  await page.getByRole('button',{name:'Restore New batter'}).click();
  await expect(page.getByRole('heading',{name:'New batter'})).toBeVisible();
  await page.getByRole('searchbox',{name:'Find a player'}).fill('Workbook');
  await expect(page.getByRole('heading',{name:'New batter'})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Workbook Player'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Record payment'})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Allocate XI fees'})).toHaveCount(0);
});

test('players mark or change availability in one tap from the upcoming fixtures', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  let signedIn = false;
  let availability = 'Maybe';
  const fixture = {id:'M1',date:'12-Dec-26',opponent:'Thanos Eleven',venue:'Chethan Cricket Grounds 2',competition:'CCG Practice Games'};
  await page.route('**/api/v1/public/club', route => route.fulfill({json:{upcoming:[fixture],results:[],squad:[],lineups:[]}}));
  await page.route('**/api/v1/session', route => signedIn
    ? route.fulfill({json:{username:'player',roles:[{authority:'ROLE_PLAYER'}]}})
    : route.fulfill({status:204}));
  await page.route('**/api/v1/session/csrf', route => route.fulfill({json:{header:'X-CSRF-TOKEN',token:'test'}}));
  await page.route('**/api/v1/session/login', route => {
    signedIn = true;
    return route.fulfill({status:204});
  });
  await page.route('**/api/v1/me/live-player', route => route.fulfill({json:{configured:true,linked:true,wallet:[],
    fixtures:[
      {...fixture,availability,selection:'Lineup pending',deadline:'',votingClosed:false},
      {...fixture,id:'M2',opponent:'Other XI',availability:'Unconfirmed',selection:'Playing XI',deadline:'',votingClosed:true},
    ],
  }}));
  const requests: string[] = [];
  await page.route('**/api/v1/me/live-player/availability', route => {
    const vote = route.request().postDataJSON();
    expect(vote.matchId).toBe('M1');
    expect(vote.requestId).toBeTruthy();
    availability = vote.availability;
    requests.push(availability);
    return route.fulfill({status:204});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Mark availability'}).click();
  await page.getByLabel('Username').fill('player');
  await page.getByLabel('Password').fill('example');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  const upcoming = page.getByRole('article').filter({hasText:'Thanos Eleven'});
  await expect(upcoming.getByText('Maybe',{exact:true})).toBeVisible();
  await expect(upcoming.getByRole('button')).toHaveCount(2);
  const available = upcoming.getByRole('button',{name:'I can play',exact:true});
  await available.click();
  await expect(available).toHaveAttribute('aria-pressed','true');
  await expect(upcoming.getByRole('status')).toHaveText('Availability saved.');
  await available.click();
  const unavailable = upcoming.getByRole('button',{name:'I can’t play',exact:true});
  await unavailable.click();
  await expect(unavailable).toHaveAttribute('aria-pressed','true');
  expect(requests).toEqual(['Available','Unavailable']);
  const closed = page.getByRole('article').filter({hasText:'Other XI'});
  await expect(closed.getByText('Responses closed.')).toBeVisible();
  await expect(closed.getByRole('button')).toHaveCount(0);
});

test('captains see response counts before lineup and settings', async ({page}) => {
  const fixture = {id:'M1',date:'12-Dec-26',opponent:'Thanos Eleven',venue:'Chethan Cricket Grounds 2',competition:'CCG Practice Games'};
  await page.route('**/api/v1/public/club', route => route.fulfill({json:{upcoming:[fixture],results:[],squad:[],lineups:[]}}));
  await page.route('**/api/v1/session', route => route.fulfill({json:{username:'captain',roles:[{authority:'ROLE_CAPTAIN'}]}}));
  const responses = [['A1','M1','P1','Available','Playing XI'],['A2','M1','P3','Maybe','Unselected']];
  await page.route('**/api/v1/session/csrf', route => route.fulfill({json:{header:'X-CSRF-TOKEN',token:'test'}}));
  await page.route('**/api/v1/team/live-sheet/match-day/bulk', route => {
    const update = route.request().postDataJSON();
    expect(update).toMatchObject({matchId:'M1',playerIds:['P2','P3'],availability:null,selection:'Playing XI'});
    expect(update.requestId).toBeTruthy();
    responses.push(['A3','M1','P2','Unconfirmed','Playing XI'],['A4','M1','P3','Maybe','Playing XI']);
    return route.fulfill({status:204});
  });
  await page.route('**/api/v1/team/live-sheet', route => route.fulfill({json:{
    configured:true,availabilityMatchIds:['M1'],tables:[
      {name:'Matches',rows:[['M1','12-Dec-26','Thanos Eleven','Chethan Cricket Grounds 2','CCG Practice Games']]},
      {name:'Squad',rows:[['P1','Available Player','Active'],['P2','Pending Player','Active'],['P3','Maybe Player','Active']]},
      {name:'Match Day',rows:responses},
    ],
  }}));
  await page.goto('/');
  await page.getByRole('button',{name:'Mark availability'}).click();
  await expect(page.getByRole('heading',{name:'Match Day'})).toBeVisible();
  await expect(page.getByLabel('Match',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Unavailable (0)',{exact:true})).toBeVisible();
  await expect(page.getByText('Maybe (1)',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Draft lineup'})).toBeHidden();
  await page.getByText('Available (1)',{exact:true}).click();
  await expect(page.getByRole('listitem').filter({hasText:'Available Player'})).toBeVisible();
  await page.getByText('No response (1)',{exact:true}).click();
  await expect(page.getByRole('listitem').filter({hasText:'Pending Player'})).toBeVisible();
  await page.getByText('Manage lineup',{exact:true}).click();
  await expect(page.getByRole('heading',{name:'Draft lineup'})).toBeVisible();
  await page.getByText('Select players',{exact:true}).click();
  await page.getByRole('checkbox',{name:/Pending Player/}).check();
  await page.getByRole('checkbox',{name:/Maybe Player/}).check();
  await expect(page.getByText('Squad players (2 selected)',{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Lineup role'}).selectOption('Playing XI');
  await page.getByRole('button',{name:'Apply to selected players'}).click();
  await expect(page.getByText('Updated 2 players.',{exact:true})).toBeVisible();
  await expect(page.getByText('3/11 starters selected',{exact:true})).toBeVisible();
  await expect(page.getByText('Maybe (1)',{exact:true})).toBeVisible();
});
