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
