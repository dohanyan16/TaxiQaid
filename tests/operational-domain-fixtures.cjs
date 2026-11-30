// Synthetic workbook provider; no credentials, hosted requests or private source files.
const schemas=require('../shared/operational-schemas'),sheets=require('../shared/sheets-model');
module.exports=async({timeZone='Asia/Riyadh',locale='es_ES'}={})=>{
 let currentTimeZone=timeZone;
 const {createDomainGoogle}=await import('../supabase/functions/operational-data/domain-google.mjs'),books=new Map(),calls=[];
 const specs={drivers:{secret:'TAXIQAID_DRIVERS_SHEET_ID',tabs:{DATA:sheets.columns('drivers'),CHANGE_LOG:sheets.log}},fleet:{secret:'TAXIQAID_FLEET_SHEET_ID',tabs:{DATA:sheets.columns('fleet'),CHANGE_LOG:sheets.log}},...schemas};
 const env={};for(const [m,s]of Object.entries(specs)){env[s.secret]='SYNTHETIC_WORKBOOK_'+m.replaceAll('-','_').padEnd(20,'x');books.set(m,new Map(Object.entries(s.tabs).map(([t,h])=>[t,[[...h]]])));}
 const add=(m,values,tab='DATA',id=crypto.randomUUID(),version=1)=>{const book=books.get(m),headers=book.get(tab)[0],record={...values,'Record ID':id,'Row Version':String(version),'Updated At UTC':'2026-11-01T00:00:00.000Z'};book.get(tab).push(headers.map(h=>String(record[h]??'')));return id;};
 const fetcher=async(url,init)=>{calls.push({url,method:init.method,body:init.body});const u=new URL(url);if(u.hostname!=='sheets.googleapis.com')throw new Error('TEST_UNMOCKED_NETWORK');const match=u.pathname.match(/^\/v4\/spreadsheets\/([^/:]+)(.*)$/),m=Object.keys(env).find(k=>env[k]===match?.[1]),module=Object.keys(specs).find(k=>specs[k].secret===m);if(!module)throw new Error('TEST_UNKNOWN_BOOK');const book=books.get(module),titles=[...book.keys()];
  if(match[2]===':batchUpdate'){for(const r of JSON.parse(init.body).requests){if(r.appendDimension)continue;const v=r.updateCells;if(!v)throw new Error('TEST_UNEXPECTED_WRITE');const tab=titles[v.start.sheetId],target=book.get(tab);v.rows.forEach((row,index)=>{const at=v.start.rowIndex+index;target[at]=target[at]||[];row.values.forEach((cell,column)=>target[at][(v.start.columnIndex||0)+column]=cell.userEnteredValue.stringValue);});}return Response.json({replies:[]});}
  if(match[2]==='')return Response.json({spreadsheetId:match[1],properties:{timeZone:currentTimeZone,locale},sheets:titles.map((title,sheetId)=>({properties:{title,sheetId,gridProperties:{rowCount:1000,columnCount:52}}}))});
  const range=decodeURIComponent(match[2].slice('/values/'.length)),r=range.match(/^'([^']+)'!(.*)$/);if(!r||!book.has(r[1]))throw new Error('TEST_BAD_RANGE');let values=book.get(r[1]).map(row=>[...row]),cells=r[2];if(cells==='1:1')values=values.slice(0,1);else if(cells==='A2:A100002')values=values.slice(1).map(r=>[r[0]||'']);else if(/^A\d+:L\d+$/.test(cells)){const [a,b]=cells.match(/\d+/g).map(Number);values=values.slice(a-1,b).map(r=>r.slice(0,12));}while(values.length&&values.at(-1).every(v=>v===''))values.pop();return Response.json({values});
 };
 const google=createDomainGoogle({env:k=>env[k],auth:{accessToken:async()=>'SYNTHETIC_TOKEN'},fetcher});
 return {google,books,add,calls,env,specs,fetcher,setTimeZone:value=>{currentTimeZone=value;}};
};
