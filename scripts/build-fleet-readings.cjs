// Reuse the already tested Fleet timestamp rules in the server without packaging DOM code.
const fs=require('node:fs'),source=fs.readFileSync('modules/fleet/fleet.js','utf8'),start=source.indexOf('    function isFleetInspectionDate('),end=source.indexOf('    function getFleetOdometer('),target='shared/fleet-readings.js';
if(start<0||end<start)throw new Error('Fleet pure-function boundaries changed.');
const output="/** GENERATED from the existing Fleet date/time rules; no DOM or source transport. */\nconst TaxiQaidFleetReadings=(()=>{const normalizePlate=(typeof TaxiQaidSheetsModel!=='undefined'?TaxiQaidSheetsModel:require('./sheets-model.js')).plate;\n"+source.slice(start,end)+"return Object.freeze({normalizeDateTime:normalizeFleetInspectionDateTime,latest:buildLatestPostTripReadings});})();\nif(typeof module!=='undefined'&&module.exports)module.exports=TaxiQaidFleetReadings;\n";
if(process.argv.includes('--check')){if(fs.readFileSync(target,'utf8')!==output)throw new Error('Fleet timestamp rule drift');}else fs.writeFileSync(target,output);
console.log('PASS: canonical Fleet timestamp rules reproduced.');
