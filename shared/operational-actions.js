/** Fixed operational actions. UI metadata is never server authorization. No new permission definitions. */
const TaxiQaidOperationalActions=(()=>{
 const defs={
  drivers:{edit:['drivers.edit'],export:['drivers.export']},
  accidents:{create:['accidents.create'],edit:['accidents.edit'],delete:['accidents.delete'],export:['accidents.export'],send:['accidents.send-maintenance']},
  breakdowns:{create:['breakdowns.create'],edit:['breakdowns.edit'],delete:['breakdowns.delete'],export:['breakdowns.export'],send:['breakdowns.send-maintenance']},
  maintenance:{create:['maintenance.edit'],edit:['maintenance.edit'],accept:['maintenance.accept'],complete:['maintenance.edit'],export:['maintenance.export']},
  fuel:{create:['fuel.create'],edit:['fuel.edit'],export:['fuel.export']},
  tripcheck:{create:['tripcheck.create'],edit:['tripcheck.edit'],export:['tripcheck.export']},
  ncr:{create:['ncr.create'],edit:['ncr.edit'],delete:['ncr.delete'],'review-financial':['ncr.edit'],'refresh-calculations':['ncr.edit'],export:['ncr.export']},
  penalties:{'sync-expenses':['penalties.view','driver-deductions.add-expense'],export:['penalties.export']},
  training:{create:['training.create-session'],edit:['training.manage-enrollment'],export:['training.export']},
  'driver-deductions':{create:['driver-deductions.add-expense'],apply:['driver-deductions.apply-deduction'],export:['driver-deductions.export']},
  'driver-appeals':{edit:['driver-appeals.update-status'],assign:['driver-appeals.assign'],export:['driver-appeals.export']},
  'customer-care':{create:['customer-care.create'],edit:['customer-care.edit'],assign:['customer-care.assign'],close:['customer-care.close'],export:['customer-care.export']},
  'user-directory':{synchronize:['user-management.edit-user']},
  'driver-profile-requests':{synchronize:['user-management.profile-requests.view'],apply:['driver-profile.approve']},
  'driver-reset-requests':{}
 };
 const prefixes={accidents:['ACD-',5],breakdowns:['BDW-',5],maintenance:['MTN-',6],ncr:['NCT-',5]};
 const tabs={
  maintenance:{DATA:'maintenance.overview.view',REQUESTS:'maintenance.requests.view'},
  ncr:{DATA:'ncr.records.view',DRIVER_SCORE:'ncr.scores.view',FINANCIAL_APPROVAL:'ncr.records.view',CATEGORIES:'ncr.records.view'},
  tripcheck:{DATA:'tripcheck.view',ANSWERS:'tripcheck.view'},
  training:{DATA:'training.sessions.view',SIGNOFFS:'training.attendance.view',OVERVIEW:'training.overview.view',ATTENDANCE:'training.attendance.view'},
  'driver-deductions':{DATA:'driver-deductions.deductions.view',EXPENSES:'driver-deductions.expenses.view'}
 };
 const targets={drivers:['drivers','fleet'],accidents:['accidents','maintenance','drivers','fleet'],breakdowns:['breakdowns','maintenance'],maintenance:['maintenance','accidents','breakdowns','fleet'],fuel:['fuel','driver-deductions'],tripcheck:['tripcheck','fleet'],ncr:['ncr','driver-deductions'],penalties:['penalties','driver-deductions'],training:['training'],'driver-deductions':['driver-deductions'],'driver-appeals':['driver-appeals'],'customer-care':['customer-care'],'user-directory':['user-directory'],'driver-profile-requests':['driver-profile-requests','drivers','fleet'],'driver-reset-requests':[]};
 Object.values(defs).forEach(d=>{Object.values(d).forEach(Object.freeze);Object.freeze(d);});
 return Object.freeze({definitions:Object.freeze(defs),prefixes:Object.freeze(prefixes),tabs:Object.freeze(tabs),targets:Object.freeze(targets)});
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TaxiQaidOperationalActions;
