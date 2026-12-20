// Run against npm run dev:demo only. No external requests, real identities or Stripe.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for(const width of [390,320,1280]){
      const page = await browser.newPage({viewport:{width,height:850}});
      const errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      await page.route('**/*', route => new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort());
      page.setDefaultTimeout(5000);
      const button = name => page.getByRole('button',{name,exact:true}).click();
      const fit = async () => assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      try {
        await page.goto('http://127.0.0.1:5197/join');
        await page.getByText('Preview only',{exact:false}).waitFor();
        await button('Continue with Google');
        if(width===320) await page.getByText('Substitute',{exact:true}).click();
        await button('Sign up');
        await button('Checkout');
        await page.getByText('Finish my profile').click();
        await button('Confirm contact and photo');
        await page.getByText('Add your profile photo to continue.').waitFor();
        await fit();
        const buffer = await page.locator('h1').screenshot();
        await page.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer});
        await page.getByAltText('Your profile').waitFor();
        await page.getByLabel('Phone number').fill('312-555-0174');
        if(width===390) await page.screenshot({path:'/tmp/lakes-review-step1.png'});
        await button('Confirm contact and photo');
        await page.getByText('4:00 PM',{exact:true}).click();
        await button('Confirm tee times');
        await page.getByText('Select at least 5 different tee times.').waitFor();
        await page.getByText('3:30 PM',{exact:true}).click();
        await fit();
        if(width===390) await page.screenshot({path:'/tmp/lakes-review-step2.png'});
        await button('Confirm tee times');
        await page.getByLabel('Handicap ID (GHIN or CDGA)').fill('0109876');
        await page.getByLabel('18-hole handicap index').fill('0');
        await page.getByRole('checkbox').check();
        await fit();
        await button('Save all three steps');
        await page.getByText('Profile and tee times saved for 2027.').waitFor();
        await button('Edit 2027 profile');
        assert.equal(await page.getByLabel('Phone number').inputValue(),'312-555-0174');
        await button('Confirm contact and photo');
        assert.equal(await page.getByLabel('3:30 PM').isChecked(),true);
        await button('Confirm tee times');
        assert.equal(await page.getByLabel('Handicap ID (GHIN or CDGA)').inputValue(),'0109876');
        assert.equal(await page.getByLabel('18-hole handicap index').inputValue(),'0');
        assert.deepEqual(errors,[]);
        console.log('Passed',width);
      } catch(e) {console.log(errors, (await page.locator('body').innerText()).slice(0,450)); throw e;}
      finally {await page.close();}
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e); process.exitCode=1;});
