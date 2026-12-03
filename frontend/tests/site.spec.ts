import { test, expect } from '@playwright/test';

test('public homepage and team sign-in work on mobile', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Team access',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Team portal'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.DRCT_ADMIN_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Live Google Sheet'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Schedule match'})).toHaveCount(0);
  await page.getByRole('button',{name:'Team operations'}).click();
  await expect(page.getByRole('heading',{name:'Schedule match'})).toBeVisible();
  await page.getByRole('button',{name:'Finance operations'}).click();
  await expect(page.getByRole('heading',{name:'Allocate XI fees'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.getByRole('button',{name:'Team access',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
});

test('administrator can schedule, collect wallet funds and reverse match fees', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Team access',exact:true}).click();
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.DRCT_ADMIN_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Team operations'}).click();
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
  await page.route('**/api/v1/team/live-sheet', route => route.fulfill({json:{
    configured:true, checkedAt, tables:[{name:'Squad',headers:['Player ID','Player Name'],rows:[['P1','Workbook Player']]}],
  }}));
  await page.route('**/api/v1/finance/live-sheet', route => route.fulfill({json:{
    configured:true, checkedAt, tables:[{name:'Payments',headers:['Payment ID','Player Name','Amount'],rows:[['R1','Workbook Player','₹500']]}],
  }}));
  await page.goto('/');
  await page.getByRole('button',{name:'Team access',exact:true}).click();
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password').fill(process.env.DRCT_ADMIN_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Finance',exact:true}).click();
  await expect(page.getByRole('cell',{name:'Workbook Player'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Public site'})).toHaveCount(0);
  await page.reload();
  await page.getByRole('button',{name:'Team access',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Squad & matches'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Record payment'})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Allocate XI fees'})).toHaveCount(0);
});
