/**
 * TaxiQaid | drivers.js
 * Purpose: Driver lookup, profile rendering, edit form, and save.
 *
 * Loaded as a classic script to preserve original cross-file references.
 * Edit only the features owned by this file. See docs/PROJECT_GUIDE.md.
 */

        // --- DRIVERS MANAGEMENT LOGIC ---
    let currentActiveDriver = null;
    let isEditMode = false;
    let driverRefreshSequence = 0;
    let driverWritesEnabled=false,pendingDriverWrite=null;
    const profileContainer = document.getElementById("driver-profile-container");
    const editDriverBtn = document.getElementById("edit-driver-btn");
    const cancelEditBtn = document.getElementById("cancel-edit-btn");
    const driverSearchInput = document.getElementById("driver-search-input");
    const toggleDriverBtn = document.getElementById("toggle-driver-btn");
    const driverDropdown = document.getElementById("driver-dropdown");

    function driverLabel(d) {
      return `${d["Iqama Number"] || d["iqama"] || ""} - ${d["Full Name"] || d["name"] || ""}`;
    }

    function clearDriverSelection() {
      driverSearchInput.value = '';
      profileContainer.style.display = 'none';
      currentActiveDriver = null;
    }
    const driverSearch = setupSearchDropdown({
      input:'driver-search-input', btn:'toggle-driver-btn', dd:'driver-dropdown', config:'drivers', paginate:true, clearOnSelectedClick:true,
      getData:()=>driversDatabase, apply:()=>{profileContainer.style.display='none';currentActiveDriver=null;},
      onSelect:renderDriverProfile
    });


    function renderDriverProfile(driver) {
      currentActiveDriver = driver;
      isEditMode = false;driverDraft=null;document.querySelectorAll('.search-wrapper:has(#driver-search-input) input,.search-wrapper:has(#driver-search-input) button').forEach(e=>e.disabled=false);
      editDriverBtn.textContent = "Edit Driver Details";editDriverBtn.disabled=false;document.getElementById("driver-write-status").textContent=driverWritesEnabled?"Authorized editing is available.":"Editing preview only — secure writes are not activated.";
      editDriverBtn.style.background = "var(--primary)";
      cancelEditBtn.style.display = "none";

      const fullName = driver["Full Name"] || driver["name"] || "Driver";
      document.getElementById("profile-driver-name").textContent = fullName + " - Profile";
      document.getElementById("val-iqama").textContent = driver["Iqama Number"] || driver["iqama"] || "-";
      document.getElementById("val-name").textContent = fullName;
      document.getElementById("val-nationality").textContent = driver["Nationality"] || driver["nationality"] || "-";
      document.getElementById("val-passport").textContent = driver["Passport Number"] || driver["passport number"] || "-";
      document.getElementById("val-tid").textContent = driver["TID"] || driver["tid"] || "-";
      document.getElementById("val-passport-exp").textContent = formatDateForDisplay(driver["Passport Expiry Date"] || driver["passport expiry date"]);
      document.getElementById("val-iqama-issue").textContent = formatDateForDisplay(driver["Iqama Issue Date"] || driver["iqama issue date"]);
      document.getElementById("val-dob").textContent = formatDateForDisplay(driver["Date Of Birth"] || driver["Date of Birth"] || driver["date of birth"],{calendar:true});
      document.getElementById("val-iqama-exp").textContent = formatDateForDisplay(driver["Iqama Expiry Date"] || driver["iqama expiry date"]);
      document.getElementById("val-work-start").textContent = formatDateForDisplay(driver["Employment Start Date"] || driver["employment start date"]);
      document.getElementById("val-phone").textContent = driver["Phone Number"] || driver["phone number"] || "-";
      document.getElementById("val-driver-id").textContent = driver["Driver ID"] || driver["driver id"] || "-";
      document.getElementById("val-arrangement").textContent = driver["Arrangement"] || driver["arrangement"] || "-";

      const licenseVal = driver["KSA Driving License Date"] || driver["ksa driving license date"];
      document.getElementById("val-license-date").textContent = licenseVal ? (licenseVal === "Not Yet" ? "Not Yet" : formatDateForDisplay(licenseVal)) : "-";

      document.getElementById("val-shift").textContent = driver["Shift"] || driver["shift"] || "-";
      document.getElementById("val-car-plate").textContent = driver["Car Plate"] || driver["car plate"] || "-";
      document.getElementById("val-status").textContent = driver["Status"] || driver["status"] || "-";

      document.getElementById("val-out-project").textContent=driver["Out of Project Date"]?formatDateForDisplay(driver["Out of Project Date"]):"-";
      document.getElementById("val-driver-accidents").textContent=String(driver.Accidents??"-");
      profileContainer.style.display = "block";
    }

    let driverDraft=null;
    async function enableEditMode() {
      if(!currentActiveDriver||!TaxiQaidAccess.can('drivers.edit'))return;
      if(pendingDriverWrite){document.getElementById('driver-write-status').textContent='Reconcile the pending save before starting another edit.';return;}
      const d=currentActiveDriver,uid=TaxiQaidAccess.getUid();
      await TaxiQaidModules.resource('assets/vendor/phone/libphonenumber-max.js');
      let vehicles=[];try{const result=await TaxiQaidSources.read('fleet',{action:'lookup',signal:driverReadSignal});vehicles=result.connected?result.records:[];}catch{/* An unchanged assignment is preserved; new assignments still require server validation. */}
      if(d!==currentActiveDriver||uid!==TaxiQaidAccess.getUid()||!TaxiQaidAccess.can('drivers.edit')||driverReadSignal?.aborted)return;
      driverDraft=new Map();
      const bind=(key,control,{read=()=>control.value,serialize=value=>value,validate=()=>true}={})=>{driverDraft.set(key,{initial:read(),read,serialize,validate});return control;};
      const field=(key,host,id,type='text')=>bind(key,TaxiQaidDOM.field(host,{id,type,value:String(d[key]??'')}));
      const select=(key,host,id,values)=>{const value=String(d[key]??''),options=[...new Set(['',...values,...(value?[value]:[])])].map(value=>({value,label:value||'-- Not set --'}));return bind(key,TaxiQaidDOM.field(host,{id,value,options}));};
      field('TID','val-tid','edit-tid');
      const rawPhone=String(d['Phone Number']??''),phone=libphonenumber.parsePhoneNumberFromString(rawPhone),host=document.getElementById('val-phone');host.replaceChildren();
      const prefix=document.createElement('select');prefix.id='edit-phone-country';prefix.setAttribute('aria-label','Phone country prefix');prefix.add(new Option('-- Country prefix --',''));
      const names=new Intl.DisplayNames(['en'],{type:'region'});for(const country of libphonenumber.getCountries())prefix.add(new Option(names.of(country)+' (+'+libphonenumber.getCountryCallingCode(country)+')',country));prefix.value=phone?.country||'';
      const input=document.createElement('input');input.id='edit-phone';input.type='tel';input.setAttribute('aria-label','Phone national number');input.value=phone?.country?phone.nationalNumber:rawPhone;host.append(prefix,input);
      const parsedPhone=()=>libphonenumber.parsePhoneNumberFromString(input.value,prefix.value||undefined);
      bind('Phone Number',input,{read:()=>prefix.value+'\n'+input.value,serialize:()=>input.value.trim()?parsedPhone()?.number||input.value:'',validate:()=>{const parsed=parsedPhone(),valid=!input.value.trim()||Boolean(prefix.value&&!/^(?:\+|00)/.test(input.value)&&/^[\d ()-]+$/.test(input.value)&&parsed?.isValid()&&parsed.countryCallingCode===libphonenumber.getCountryCallingCode(prefix.value));input.setCustomValidity(valid?'':'Enter a valid national phone number for the selected prefix.');return input.reportValidity();}});
      select('Arrangement','val-arrangement','edit-arrangement',['Salary','270 SAR per day']);
      select('Shift','val-shift','edit-shift',['Day Shift','Night Shift']);
      const dateField=(key,host,id)=>field(key,host,id,!d[key]||/^\d{4}-\d{2}-\d{2}$/.test(d[key])?'date':'text');
      field('KSA Driving License Date','val-license-date','edit-license-date').placeholder='YYYY-MM-DD or Not Yet';
      const currentPlate=String(d['Car Plate']??''),choices=[{value:'',label:'-- Unassigned --'},...vehicles.map(v=>({value:v.values.Plate,label:v.values.Plate+' ('+v.values.Model+')'}))];
      if(currentPlate&&!choices.some(v=>v.value===currentPlate))choices.push({value:currentPlate,label:currentPlate+' — current assignment'});
      const plate=TaxiQaidDOM.searchSelect('val-car-plate',{id:'edit-car-plate',value:currentPlate,options:choices});
      bind('Car Plate',plate,{validate:()=>document.getElementById('edit-car-plate-search').reportValidity()});
      const status=select('Status','val-status','edit-status',['Available','Unavailable','Out of Project']);
      const out=dateField('Out of Project Date','val-out-project','edit-out-project');out.readOnly=status.value!=='Out of Project';
      status.addEventListener('change',()=>{out.readOnly=status.value!=='Out of Project';if(status.value==='Out of Project'){if(d.Status==='Out of Project'&&!out.value)out.value=String(d['Out of Project Date']??'');else if(d.Status!=='Out of Project')out.value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}else out.value='';});
      isEditMode=true;editDriverBtn.textContent='Save Changes';editDriverBtn.disabled=!driverWritesEnabled;cancelEditBtn.style.display='inline-block';
      document.getElementById('driver-write-status').textContent='Only intentionally changed fields will be saved. Other values remain unchanged.';
    }
    async function saveEditedDriver(){
      if(!isEditMode||!currentActiveDriver||!driverWritesEnabled||!TaxiQaidAccess.can('drivers.edit'))return;
      const d=currentActiveDriver,saveUid=TaxiQaidAccess.getUid(),stillAuthorized=()=>saveUid===TaxiQaidAccess.getUid()&&TaxiQaidAccess.can('drivers.edit');
      let changes={};
      if(!pendingDriverWrite){for(const [key,field]of driverDraft||[]){const value=field.read();if(value===field.initial)continue;if(!field.validate())return;changes[key]=field.serialize(value);}
        changes=Object.fromEntries(Object.entries(changes).filter(([key,value])=>value!==String(d[key]??'')));
        if(!Object.keys(changes).length){document.getElementById('driver-write-status').textContent='No changes to save.';return;}}
      if(driverReadSignal?.aborted)return;
      const id=d._recordId,version=d._rowVersion??0;if(!id||!Number.isSafeInteger(version)){document.getElementById('driver-write-status').textContent='Record identity unavailable. Refresh and try again.';return;}
      document.querySelectorAll('#driver-profile-container input,#driver-profile-container select,#val-car-plate button,.search-wrapper:has(#driver-search-input) input,.search-wrapper:has(#driver-search-input) button').forEach(e=>e.disabled=true);
      editDriverBtn.disabled=true;cancelEditBtn.disabled=true;document.getElementById('driver-write-status').textContent=pendingDriverWrite?'Checking the same save operation…':'Saving authorized changes…';
      try{
        pendingDriverWrite=pendingDriverWrite||{operation:crypto.randomUUID(),recordId:id,expectedVersion:version,changes};
        const confirmed=await TaxiQaidSources.updateDriver(pendingDriverWrite);if(!stillAuthorized())return;
        pendingDriverWrite=null;isEditMode=false;driverDraft=null;driverWritesEnabled=false;
        const refreshed=await refreshDriverPreview();if(!stillAuthorized())return;
        if(!refreshed?.connected){document.getElementById('driver-write-status').textContent='Save confirmed and audited; refresh failed. Use Refresh before editing again.';editDriverBtn.disabled=true;return;}
        const updated=driversDatabase.find(x=>x._recordId===confirmed.recordId);if(updated){driverSearchInput.value=driverLabel(updated);renderDriverProfile(updated);}
        document.getElementById('sync-status').textContent='Changes saved to Google Sheets.';document.getElementById('driver-write-status').textContent='Changes saved and audited.';
      }catch(error){
        if(error.name==='AbortError'||!stillAuthorized())return;
        document.getElementById('driver-write-status').textContent=error.message;
        if(error.notSaved===true){pendingDriverWrite=null;document.querySelectorAll('#driver-profile-container input,#driver-profile-container select,#val-car-plate button').forEach(e=>e.disabled=false);editDriverBtn.disabled=!driverWritesEnabled;}
        else{editDriverBtn.disabled=false;editDriverBtn.textContent='Check Save Status';document.querySelectorAll('#driver-profile-container input,#driver-profile-container select').forEach(e=>e.disabled=true);}
      }finally{cancelEditBtn.disabled=Boolean(pendingDriverWrite);document.querySelectorAll('.search-wrapper:has(#driver-search-input) input,.search-wrapper:has(#driver-search-input) button').forEach(e=>e.disabled=Boolean(pendingDriverWrite));}
    }
    editDriverBtn.addEventListener('click',()=>{
      if(isEditMode){void saveEditedDriver();return;}
      void enableEditMode().catch(()=>{document.getElementById('driver-write-status').textContent='Unable to prepare editing. Retry after Refresh.';});
    });
    cancelEditBtn.addEventListener('click',()=>{if(currentActiveDriver&&!pendingDriverWrite)renderDriverProfile(currentActiveDriver);});
    let driverReadSignal=null;
    async function refreshDriverPreview({signal=driverReadSignal}={}) {
      document.getElementById('driver-recovery-btn').hidden=TaxiQaidAccess.getContext()?.role!=='super_admin'||!TaxiQaidAccess.can('user-management.edit-user');
      const sequence=++driverRefreshSequence,status=document.getElementById('sync-status');status.textContent='Loading authorized drivers…';
      try{const result=await TaxiQaidSources.read('drivers',{signal});if(sequence!==driverRefreshSequence||signal?.aborted)return result;
        driverWritesEnabled=result.connected&&result.writesEnabled===true;driversDatabase=result.connected?result.records.map(r=>TaxiQaidSheetsModel.frontend('drivers',r)):[];driverSearch.clear();currentActiveDriver=null;profileContainer.style.display='none';status.textContent=result.message;TaxiQaidModules.fresh('drivers');return result;
      }catch(error){if(error.name!=='AbortError'){status.textContent=error.message+' Previously loaded data may be out of date.';return {connected:false,message:status.textContent};}throw error;}
    }
    document.getElementById('refresh-db-btn').addEventListener('click',()=>{if(pendingDriverWrite||isEditMode){document.getElementById('driver-write-status').textContent='Save, reconcile or Cancel the current edit before Refresh.';return;}void fetchDrivers().catch(()=>{});});
    document.getElementById('driver-recovery-btn').addEventListener('click',async event=>{const uid=TaxiQaidAccess.getUid();event.currentTarget.disabled=true;try{const result=await TaxiQaidSources.recoverDriver();if(uid!==TaxiQaidAccess.getUid())return;pendingDriverWrite=null;isEditMode=false;await refreshDriverPreview();if(uid!==TaxiQaidAccess.getUid())return;document.getElementById('sync-status').textContent=result.empty?'No pending Driver save.':'Driver save reconciled. Refresh completed.';}catch(error){if(uid===TaxiQaidAccess.getUid())document.getElementById('sync-status').textContent=error.message;}finally{document.getElementById('driver-recovery-btn').disabled=false;}});
    document.getElementById('export-excel-btn').addEventListener('click',event=>{void TaxiQaidSources.exportExcel('drivers',event.currentTarget).catch(error=>document.getElementById('sync-status').textContent=error.message);});
    TaxiQaidModules.register('drivers',{onEnter:options=>{driverReadSignal=options.signal;return refreshDriverPreview(options);},onReset:()=>{driverRefreshSequence++;driverWritesEnabled=false;pendingDriverWrite=null;driverDraft=null;driversDatabase=[];driverSearch.clear();currentActiveDriver=null;profileContainer.style.display='none';document.querySelectorAll('#driver-profile-container [id^=val-]').forEach(e=>e.replaceChildren());}});
