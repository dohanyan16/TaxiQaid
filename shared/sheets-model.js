/** Exact operational columns and safe read/draft rules. No credential or transport authority. */
const TaxiQaidSheetsModel=(()=>{
 const drivers=['Iqama','Full Name','Nationality','Passport Number','TID','Passport Expiry Date','Iqama Issue Date','Date Of Birth','Iqama Expiry Date','Employment Start Date','Phone Number','Driver ID','Arrangement','KSA Driving License Date','Shift','Car Plate','Status','Out of Project Date','Accidents'];
 const fleet=['Plate','Brand','Model','VIN','Fuel Type','Total Km','Availability','Accidents','Last Maintenance','Last Oil Change','Insurance Start Date','Insurance Expiry Date','Operation Card Start Date','Operation Card Expiry Date','Assigned Driver'];
 const technical=['Record ID','Row Version','Updated At UTC'];
 const editable=['TID','Phone Number','Arrangement','KSA Driving License Date','Shift','Car Plate','Status','Out of Project Date'];
 const log=['Event ID','Occurred At UTC','Actor UID','Actor Username','Source','Action','Record ID','Changed Fields','Old Values (Redacted)','New Values (Redacted)','Operation ID','Result'];
 const columns=module=>{if(!['drivers','fleet'].includes(module))throw new Error('INVALID_MODULE');return [...(module==='drivers'?drivers:fleet),...technical];};
 const plate=value=>String(value??'').normalize('NFKC').trim().replace(/[\s\-_.]/g,'').toLowerCase();
 function rows(module,values){const headers=columns(module);if(!Array.isArray(values)||!Array.isArray(values[0])||values[0].length!==headers.length||headers.some((h,i)=>values[0][i]!==h))throw new Error('SHEET_HEADERS_MISMATCH');const ids=new Set(),keys=new Set();return values.slice(1).filter(row=>Array.isArray(row)&&row.some(v=>v!==''&&v!==null)).map(row=>{if(row.length>headers.length||row.some(v=>v!==undefined&&v!==null&&typeof v!=='string'))throw new Error('SHEET_CELL_FORMAT');const record=Object.fromEntries(headers.map((h,i)=>[h,String(row[i]??'')])),key=module==='drivers'?record.Iqama:plate(record.Plate),id=record['Record ID'];if(!key||key.length>128||keys.has(key)||id&&(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(id)||ids.has(id)))throw new Error('SHEET_IDENTITY_CONFLICT');keys.add(key);if(id)ids.add(id);const raw=record['Row Version'];if(raw&&!/^[1-9]\d{0,8}$/.test(raw))throw new Error('SHEET_VERSION_INVALID');return {id:id||null,version:raw?Number(raw):null,values:Object.fromEntries((module==='drivers'?drivers:fleet).map(h=>[h,record[h]])),updatedAt:record['Updated At UTC']||null};});}
 function frontend(module,record){const v={...record.values};if(module==='drivers'){v['Iqama Number']=v.Iqama;v['Date of Birth']=v['Date Of Birth'];}else v['Total KM']=v['Total Km'];return {...v,_recordId:record.id,_rowVersion:record.version,_updatedAt:record.updatedAt,_assignedDrivers:record.assignedDrivers||[],_relationships:record.relationships||'unavailable'};}
 function cell(value){const text=String(value??'');return /^[\s\u0000-\u001f]*[=+\-@]/.test(text)?"'"+text:text;}
 const numericColumns=new Set(['Total Km','Total KM','Accidents','Fuel Received L','Fuel Pricing SAR/L','Total Amount','Amount','NCR Score','NCR Frequency','NCR Amount','Total Points','Odometer (KM)','Score','Points','Capacity','Confirmed Attendance','Training Sessions Pending','Amount (SAR)','Original Amount (SAR)','Amount Deducted (SAR)','Outstanding Amount (SAR)']);
 function excelCell(header,value){const raw=String(value??'').trim();if(numericColumns.has(header)&&/^-?[0-9]+(?:\.[0-9]+)?$/.test(raw)&&Number.isFinite(Number(raw))&&Math.abs(Number(raw))<=Number.MAX_SAFE_INTEGER)return Number(raw);return cell(value);}
 function date(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
 function patch(raw,{plates=[],now=Date.now(),current={}}={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.keys(raw).length||Object.keys(raw).some(k=>!editable.includes(k)))throw new Error('READONLY_FIELD');
  const p=Object.fromEntries(Object.entries(raw).filter(([k,v])=>v!==String(current[k]??'')));
  for(const v of Object.values(p))if(typeof v!=='string'||v.length>100||/[\u0000-\u001f]/.test(v))throw new Error('INVALID_EDIT');
  if(p.Arrangement!==undefined&&!['Salary','270 SAR per day'].includes(p.Arrangement))throw new Error('INVALID_ARRANGEMENT');
  if(p.Shift!==undefined&&!['Day Shift','Night Shift'].includes(p.Shift))throw new Error('INVALID_SHIFT');
  if(p.Status!==undefined&&!['Available','Unavailable','Out of Project'].includes(p.Status))throw new Error('INVALID_STATUS');
  if(p['Car Plate']&&!plates.some(v=>plate(v)===plate(p['Car Plate'])))throw new Error('UNKNOWN_VEHICLE');
  for(const k of ['KSA Driving License Date','Out of Project Date'])if(p[k]&&!date(p[k])&&!(k==='KSA Driving License Date'&&p[k]==='Not Yet'))throw new Error('INVALID_DATE');
  if(p['Phone Number']){const lib=typeof libphonenumber!=='undefined'?libphonenumber:require('../assets/vendor/phone/libphonenumber-max.js'),phone=lib.parsePhoneNumberFromString(p['Phone Number']);if(!phone?.isValid())throw new Error('INVALID_PHONE');p['Phone Number']=phone.number;}
  const status=p.Status??current.Status;
  if(p.Status!==undefined&&status!=='Out of Project')p['Out of Project Date']='';
  else if(status==='Out of Project'){
   if(p['Out of Project Date']===''||p.Status==='Out of Project'&&current.Status!=='Out of Project'&&p['Out of Project Date']===undefined)p['Out of Project Date']=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  }else if(p['Out of Project Date'])throw new Error('INVALID_DATE');
  return p;
 }

 return Object.freeze({drivers:Object.freeze(drivers),fleet:Object.freeze(fleet),editable:Object.freeze(editable),technical:Object.freeze(technical),log:Object.freeze(log),columns,plate,rows,frontend,cell,excelCell,patch});
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TaxiQaidSheetsModel;
