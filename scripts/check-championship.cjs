// Synthetic public transport with no authentication or production writes.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:5194', api = 'https://league-test.supabase.co';
(async () => {
 const server = spawn('node',['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5194','--strictPort'], {env:{...process.env,VITE_DEMO_MODE:'false',VITE_SUPABASE_URL:api,VITE_SUPABASE_ANON_KEY:'mock-public-key'},stdio:'ignore'});
 let browser;
 try {
  for(let i=0;i<60;i++){try{await fetch(origin);break;}catch{await new Promise(r=>setTimeout(r,100));}}
  const {seasonGame}=await import('../src/lib/season-2027.js');
  const flights = {1:'A',2:'A',3:'A',4:'B',5:'B',6:'C'};
  const rounds = [16,17,18,19,20].map((n,i)=>{
    const date='2027-08-'+String(2+7*i).padStart(2,'0');
    return {week_id:date.replaceAll('-',''),date,status:n===19?'published':'finalized',
      tee_sheet:[{time:'4:00 PM',players:[1,2,3,4]},{time:'4:10 PM',players:[5,6,7]}],
      rule_snapshot:{...seasonGame(n,'individual','front'),...([17,18,19].includes(n)?{flights}:{})}};
  });
  const scores=[[34,35,37,40,39,32,31],[34,null,35,36,null,32,30],[28,33,38],[25,23,30]].flatMap((values,i)=>values.flatMap((net_score,j)=>net_score==null?[]:[{id:i*10+j,player_id:j+1,week_id:Number(rounds[i+1].week_id),net_score,gross_score:net_score+2+j}]));
  const tables={league_public_players:Array.from({length:7},(_,i)=>({id:i+1,name:'Player '+(i+1),handicap:9})),league_rounds:rounds, player_scores:scores, player_money:[{id:1,week_id:1,player_id:2,amount:290,category:'other'},{id:2,week_id:20270802,player_id:1,amount:45,category:'Round prizes'}]};
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Chicago'});
  await page.clock.setFixedTime(new Date('2027-08-24T00:59:30Z'));
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route(api+'/**',route=>{
    const table = new URL(route.request().url()).pathname.split('/').pop();
    const data=tables[table]||[];
    return route.fulfill({status:200,json:data,headers:{'access-control-expose-headers':'content-range','content-range':data.length?'0-'+(data.length-1)+'/'+data.length:'*/0'}});
  });
  await page.goto(origin+'/leaderboard?tab=championship');
  await page.getByText('Championship · Provisional standings').waitFor();
  await page.getByText('W17 35 · W19 33',{exact:true}).waitFor();
  await page.clock.setFixedTime(new Date('2027-08-24T01:00:00Z'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByText('Final results by flight').waitFor();
  assert.equal(await page.getByText('Tied · Champion',{exact:true}).count(),2);
  assert.equal(await page.getByText('Third place',{exact:true}).count(),1);
  await page.getByText('Gross 72 · Low gross',{exact:true}).first().waitFor();
  await page.getByText('Incomplete',{exact:true}).waitFor();
  await page.getByText(/Ineligible for a flight.*Player 7/).waitFor();
  await page.getByText(/W17 34 · W18 34 · W19 28 .unused./).waitFor();
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth + 1),false);
  }
  await page.goto(origin+'/leaderboard');
  await page.getByText('$45.00',{exact:true}).first().waitFor();
  await page.getByText('2027 prize schedule · $7,680').click();
  await page.getByText('$50 / $30',{exact:true}).waitFor();
  tables.player_money.push({id:3,week_id:20270802,player_id:1,category:'Auto · Gross 1',amount:50});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByText('$95.00',{exact:true}).first().waitFor();
  await page.getByLabel('Season',{exact:true}).selectOption('2026');
  await page.getByText('$290.00',{exact:true}).first().waitFor();
  await page.goto(origin+'/league?week=20270830');
  await page.getByRole('heading',{name:'Special Events Night & Awards Dinner',exact:true}).waitFor();
  await page.getByRole('link',{name:'2027 Championship results by flight'}).first().click();
  await page.getByText('Final results by flight').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: seasons, dinner, Championship mobile layout, 8 PM close, ties, makeup, unused third card and eligibility.');
 } finally { if(browser)await browser.close();server.kill(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
