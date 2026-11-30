const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./operational-domain-fixtures.cjs');
const inspect=async value=>(await import('../supabase/functions/operational-data/domain-google.mjs')).inspectSpreadsheetTimeZone(value);

test('only canonical Riyadh and its explicitly approved IANA Syowa link retain the operational reference',async()=>{
 for(const value of ['Asia/Riyadh','Antarctica/Syowa']){
  const result=await inspect(value);assert.equal(result.timezone,'PASS');assert.equal(result.reportedTimeZone,value);assert.equal(result.referenceTimeZone,'Asia/Riyadh');assert.equal(result.timezoneBasis,value==='Asia/Riyadh'?'CANONICAL_RIYADH':'IANA_RIYADH_LINK');
 }
});
test('POSIX reversed signs, seasonal zones and unrelated regions cannot pass by sharing an offset',async()=>{
 for(const value of ['Etc/GMT+3','GMT-03:00','UTC','Etc/UTC','Europe/Madrid','Europe/Athens','Europe/Moscow','Africa/Nairobi','Asia/Kuwait','Asia/Aden','Etc/GMT-3','GMT+03:00','GMT+02:00','GMT+04:00','+03:00'])assert.equal((await inspect(value)).timezone,'REVIEW_REQUIRED',value);
});
test('missing, malformed and oversized timezone metadata fails closed without echoing arbitrary data',async()=>{
 for(const value of [undefined,null,{},[],3,'','Asia/Riyadh ',' Asia/Riyadh','Asia/Riyadh\n','GMT+03:00\n','SYNTHETIC_PRIVATE_VALUE','<img src=x>','x'.repeat(500),'GMT+99:99']){
  const result=await inspect(value);assert.equal(result.timezone,'REVIEW_REQUIRED');assert.equal(result.reportedTimeZone,null);assert.equal(result.timezoneBasis,'MISSING_OR_INVALID_TIME_ZONE');assert.equal(result.referenceTimeZone,'Asia/Riyadh');
 }
});
test('the explicit IANA Syowa link keeps Riyadh calendar rollover through winter/summer operational dates',()=>{
 const formatter=zone=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),riyadh=formatter('Asia/Riyadh'),fixed=formatter('Antarctica/Syowa');
 for(const year of [2000,2026,2030,2040])for(const month of ['01','07'])for(const hour of ['00','21','23']){const date=new Date(`${year}-${month}-15T${hour}:30:00Z`);assert.equal(fixed.format(date),riyadh.format(date));const parts=Object.fromEntries(riyadh.formatToParts(date).map(p=>[p.type,p.value]));const expected=new Date(date.getTime()+3*3600000).toISOString();assert.equal(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`,expected.slice(0,19));}
 assert.notEqual(formatter('Etc/GMT+3').format(new Date('2026-01-15T21:30:00Z')),riyadh.format(new Date('2026-01-15T21:30:00Z')));
});
test('Google metadata reads report the actual identifier; Spanish locale does not change validation or write anything',async()=>{
 for(const value of ['Asia/Riyadh','Antarctica/Syowa','Etc/GMT-3','GMT+03:00','Europe/Madrid'])for(const module of ['drivers','fleet']){
  const f=await fixture({timeZone:value,locale:'es_ES'});f.add('drivers',{Iqama:'0000000012','Full Name':'SYNTHETIC_PRIVATE_NAME'});const result=await f.google.inspect(module);assert.equal(result.reportedTimeZone,value);assert.equal(result.referenceTimeZone,'Asia/Riyadh');assert.equal(result.timezone,['Asia/Riyadh','Antarctica/Syowa'].includes(value)?'PASS':'REVIEW_REQUIRED');assert.equal(result.identity,'PASS');assert.equal(result.headers,'PASS');assert.equal(result.writePermission,'NOT_VERIFIED');assert.equal(f.calls.every(c=>c.method==='GET'),true);assert.equal(JSON.stringify(result).includes('SYNTHETIC_PRIVATE_NAME'),false);assert.equal(JSON.stringify(result).includes(f.env[f.specs[module].secret]),false);
 }
});
test('timezone diagnostics remain Master-only and contain no records, workbook IDs or account response',async()=>{
 const f=await require('./_drivers-release-fixture.cjs')();f.add('drivers',{Iqama:'0000000012','Full Name':'SYNTHETIC_PRIVATE_NAME'});const result=await(await f.call({module:'drivers',action:'inspect'})).json();assert.equal(result.source,'authorized-backend');assert.equal(result.sources[0].reportedTimeZone,'Asia/Riyadh');assert.equal(JSON.stringify(result).includes('SYNTHETIC_PRIVATE_NAME'),false);assert.equal(JSON.stringify(result).includes(f.env.TAXIQAID_DRIVERS_SHEET_ID),false);const count=f.calls.length;f.access.account.role='manager';assert.equal((await f.call({module:'drivers',action:'inspect'})).status,403);assert.equal(f.calls.length,count);
});

function importReceipts(){
 const actions=[];let state;
 return {actions,get state(){return state;},async dispatch(action,p){actions.push(action);if(action==='manual-begin')state={status:'capturing',scope:p.scope,snapshots:{},plans:{},pendingSource:null,confirmedSources:0};if(action==='manual-capture')state.snapshots[p.module]=p.snapshot;if(action==='manual-open')state.status='open';if(action==='manual-prepare'){state.plans[p.module]=p.plan;state.status='prepared';}if(action==='manual-before'){state.status='applying';state.pendingSource=p.module;}if(action==='manual-confirm'){state.plans[p.module].confirmed=true;state.pendingSource=null;state.confirmedSources++;}if(action==='manual-finish')state.status='complete';return structuredClone(state);}};
}
const master={uid:'00000000-0000-4000-8000-000000000154',username:'syntheticmaster',verified:true,accountType:'Management',role:'super_admin'};
test('wrong timezone blocks initialization before any receipt is created',async()=>{
 const f=await fixture({timeZone:'Europe/Madrid'}),receipts=importReceipts(),{createManualImporter}=await import('../supabase/functions/operational-data/manual-import.mjs'),importer=createManualImporter({google:f.google,receipts,initializationOnly:true});
 await assert.rejects(importer.execute({module:'drivers',action:'manual-begin',operation:crypto.randomUUID(),changes:{scope:['drivers','fleet']}},master),/SOURCE_TIMEZONE_REVIEW_REQUIRED/);assert.deepEqual(receipts.actions,[]);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
});
test('Syowa technical initialization succeeds, while invalid zones block capture, preparation, commit and finish',async()=>{
 const f=await fixture({timeZone:'Antarctica/Syowa'});f.add('drivers',{Iqama:'0000000012','Full Name':'SYNTHETIC_PRIVATE_NAME'});f.add('fleet',{Plate:'ABC 123',Model:'Synthetic Model'});
 for(const module of ['drivers','fleet']){const data=f.books.get(module).get('DATA');for(const field of ['Record ID','Row Version','Updated At UTC'])data[1][data[0].indexOf(field)]='';}
 const beforeName=f.books.get('drivers').get('DATA')[1][1],receipts=importReceipts(),{createManualImporter}=await import('../supabase/functions/operational-data/manual-import.mjs'),importer=createManualImporter({google:f.google,receipts,initializationOnly:true}),operation=crypto.randomUUID(),run=(action,module='drivers',changes={})=>importer.execute({action,module,operation,changes},master);
 await run('manual-begin','drivers',{scope:['drivers','fleet']});f.setTimeZone('Europe/Madrid');await assert.rejects(run('manual-capture'),/SOURCE_TIMEZONE_REVIEW_REQUIRED/);assert.deepEqual(receipts.state.snapshots,{});f.setTimeZone('Antarctica/Syowa');for(const m of ['drivers','fleet'])await run('manual-capture',m);await run('manual-open');f.setTimeZone('Etc/GMT-3');await assert.rejects(run('manual-prepare'),/SOURCE_TIMEZONE_REVIEW_REQUIRED/);assert.deepEqual(receipts.state.plans,{});f.setTimeZone('Antarctica/Syowa');for(const m of ['drivers','fleet'])await run('manual-prepare',m);
 f.setTimeZone('Europe/Madrid');const beforeCalls=receipts.actions.filter(a=>a==='manual-before').length;await assert.rejects(run('manual-commit','drivers',{editorsStopped:true}),/SOURCE_TIMEZONE_REVIEW_REQUIRED/);assert.equal(receipts.actions.filter(a=>a==='manual-before').length,beforeCalls);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
 f.setTimeZone('Antarctica/Syowa');for(const m of ['drivers','fleet'])await run('manual-commit',m,{editorsStopped:true});const posts=f.calls.filter(c=>c.method==='POST').length;assert.equal(posts,2);f.setTimeZone('Europe/Madrid');await assert.rejects(run('manual-finish'),e=>e.message==='SOURCE_TIMEZONE_REVIEW_REQUIRED'&&e.notApplied!==true);assert.notEqual(receipts.state.status,'complete');assert.equal(f.calls.filter(c=>c.method==='POST').length,posts);f.setTimeZone('Antarctica/Syowa');await run('manual-finish');assert.equal(receipts.state.status,'complete');for(const m of ['drivers','fleet']){const source=await f.google.load(m);assert.equal(source.rows[0].version,1);assert.ok(source.rows[0].id);assert.equal(f.books.get(m).get('CHANGE_LOG').length,2);}assert.equal(f.books.get('drivers').get('DATA')[1][1],beforeName);
});
test('every DATA batch checks timezone before sending and never treats failed post-write verification as an unsent write',async()=>{
 const f=await fixture({timeZone:'Asia/Riyadh'}),id=f.add('drivers',{Iqama:'0000000012','Full Name':'Synthetic One',TID:'OLD'}),source=await f.google.load('drivers'),step=await f.google.buildStep('drivers',[{tab:'DATA',before:source.rows[0],recordId:id,values:{...source.rows[0].values,TID:'NEW'},kind:'update'}],{operation:crypto.randomUUID(),actor:master,instant:'2026-11-30T12:00:00.000Z'});
 f.setTimeZone('Etc/GMT-3');await assert.rejects(f.google.applyStep(step),e=>e.message==='SOURCE_TIMEZONE_REVIEW_REQUIRED'&&e.notApplied===true);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);f.setTimeZone('Antarctica/Syowa');await f.google.applyStep(step);assert.equal(await f.google.verifyStep(step),true);f.setTimeZone('Europe/Madrid');await assert.rejects(f.google.verifyStep(step),e=>e.message==='SOURCE_TIMEZONE_REVIEW_REQUIRED'&&e.notApplied!==true);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});
