// Browser-only fictional demo. Run with the Vite demo server on 5192.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Chicago'});
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  page.setDefaultTimeout(6500);
  try {
    await page.clock.setFixedTime(new Date('2027-05-10T18:00:00Z'));
    await page.goto('http://127.0.0.1:5192/admin');
    await page.getByText('Preview with sample players',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Add round'}).click();
    await page.locator('#new-round-date').fill('2027-05-10');
    await page.locator('#new-round-game').selectOption('two-ball');
    await page.locator('dialog select, [role=dialog] select').last().selectOption('back');
    await page.getByRole('dialog').getByRole('button',{name:'Add round'}).click();
    await page.locator('#draft-game').selectOption('one-two-three');
    await page.getByRole('button',{name:'Generate draft'}).click();
    await page.getByRole('button',{name:'Publish tee sheet'}).click();
    await page.getByRole('link',{name:'Results and flags'}).click();
    await page.getByText('Live standings',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Start my round'}).click();
    await page.getByRole('button',{name:'Start round'}).click();
    await page.getByLabel('Gross score for hole 10',{exact:true}).fill('4');
    await page.getByRole('button',{name:'Save & next hole'}).click();
    await page.getByLabel('Gross score for hole 11',{exact:true}).waitFor();
    await page.goBack();
    await page.getByText('Waiting for group',{exact:false}).waitFor();
    await page.evaluate(() => {
      const key = 'lakes-live-scorecards-v1';
      const [card]=JSON.parse(sessionStorage.getItem(key));
      const all=Array.from({length:12},(_,i)=>({...card,entry_key:'player:'+(9001+i),member_ids:[9001+i],handicap_used:0,
        gross_scores:card.holes.map(h=>h.par+(i%3)),submitted_at:new Date().toISOString()}));
      sessionStorage.setItem(key, JSON.stringify(all));
      window.dispatchEvent(new Event('focus'));
    });
    await page.getByText('Final places',{exact:true}).waitFor();
    assert.equal(await page.getByText('Submitted · Team',{exact:true}).count(),3);
    await page.getByRole('button',{name:'View card'}).first().click();
    await page.getByRole('table',{name:'Hole-by-hole scorecard'}).first().waitFor();
    assert.equal(await page.getByRole('table',{name:'Hole-by-hole scorecard'}).count(),4);
    await page.getByRole('button',{name:'Hide card'}).click();
    await page.getByRole('button',{name:'Record flags'}).click();
    await page.getByLabel('Hole 11 winner').selectOption('9001');
    await page.getByRole('button',{name:'Done',exact:true}).click();
    await page.getByText('Alex Morgan',{exact:true}).first().waitFor();
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth + 1),false);
      if(width===390 && process.env.PREVIEW_IMAGE) await page.screenshot({path:process.env.PREVIEW_IMAGE,fullPage:true});
    }
    await page.setViewportSize({width:390,height:844});
    const { formats } = await import('../src/lib/game-rules.js');
    for (const {format} of formats) {
      await page.evaluate(()=>sessionStorage.clear());
      await page.goto('http://127.0.0.1:5192/admin');
      await page.getByRole('button',{name:'Add round'}).click();
      await page.locator('#new-round-date').fill('2027-05-10');
      await page.locator('#new-round-game').selectOption(format);
      await page.getByRole('dialog').getByRole('button',{name:'Add round'}).click();
      await page.getByRole('button',{name:'Generate draft'}).click();
      if (format === 'singles') await page.getByLabel('Match 1 · Red').selectOption('2');
      await page.getByRole('button',{name:'Publish tee sheet'}).click();
      await page.getByRole('link',{name:'Results and flags'}).click();
      await page.getByRole('button',{name:'Record flags'}).waitFor();
      if (format === 'events') {
        await page.getByRole('button',{name:'Record flags'}).click();
        assert.equal(await page.getByLabel(/Hole [0-9] winner/).count(),9);
        assert.equal(await page.getByText('Live standings').count(),0);
        continue;
      }
      if (format === 'championship') await page.getByText('Championship · Provisional standings').waitFor();
      if (['singles','fourball'].includes(format)) await page.getByText('Ryder Cup · Combined points').waitFor();
      await page.getByRole('link',{name:'Start my round'}).click();
      const start = page.getByRole('button',{name:'Start round',exact:true});
      if (format === 'pick') {
        assert.equal(await start.isDisabled(),true);
        await page.getByLabel(/Pick your partner/).selectOption('9002');
      }
      await start.click();
      await page.getByLabel('Gross score for hole 1',{exact:true}).waitFor();
      if (format === 'pick') await page.getByText('Your pick · Sam Rivera').waitFor();
      if (format === 'mixed-net') {
        await page.getByRole('button',{name:'Go to hole 2',exact:true}).click();
        await page.getByText('Scramble · Enter the team gross score').waitFor();
        await page.getByText(/No handicap strokes/).waitFor();
      }
    }
    await page.clock.setFixedTime(new Date('2027-05-11T01:01:00Z'));
    await page.getByRole('link',{name:'Commissioner dashboard'}).click();
    await page.getByRole('link',{name:'Enter for Sam Rivera'}).click();
    await page.getByText('Commissioner entry for Sam Rivera').waitFor();
    await page.getByRole('button',{name:'Start round',exact:true}).click();
    await page.getByLabel('Gross score for hole 1',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: all game choices, back nine, individual card, live 1-2-3 teams, final places, flags, late entry and mobile layout.');
  } catch(e) {
    console.error(errors, (await page.locator('body').innerText()).slice(0,1300));
    throw e;
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
