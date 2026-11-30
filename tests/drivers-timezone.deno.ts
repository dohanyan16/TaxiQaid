// Metadata-only validation; no network permission and no hosted timezone assertion.
import assert from 'node:assert/strict';
import {inspectSpreadsheetTimeZone} from '../supabase/functions/operational-data/domain-google.mjs';
Deno.test('Riyadh metadata recognizes only the approved IANA Syowa link and preserves the operational reference',()=>{
 for(const value of ['Asia/Riyadh','Antarctica/Syowa']){const result=inspectSpreadsheetTimeZone(value);assert.equal(result.timezone,'PASS');assert.equal(result.reportedTimeZone,value);assert.equal(result.referenceTimeZone,'Asia/Riyadh');}
 for(const value of ['Etc/GMT+3','Etc/GMT-3','GMT+03:00','GMT-03:00','Europe/Madrid','Europe/Athens','Europe/Moscow',undefined,'bad'])assert.equal(inspectSpreadsheetTimeZone(value).timezone,'REVIEW_REQUIRED');
});
