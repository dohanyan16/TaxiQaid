// Deterministic reviewed proposal only. Never connects or executes SQL.
const fs=require('node:fs'),actions=require('../shared/operational-actions.js'),schemas=require('../shared/operational-schemas.js'),check=process.argv.includes('--check');
const crypto=require('node:crypto'),baseline=fs.readFileSync('supabase/review/operational-data/02_write_receipts_rpc_review.sql','utf8').match(/CREATE FUNCTION taxiqaid_auth_api\.operational_dispatch\([\s\S]*?AS \$\$([\s\S]*?)\$\$;/)?.[1];
if(!baseline)throw new Error('Reviewed v2 source boundary missing');
const baselineHashes=[baseline,baseline.replaceAll('\n','\r\n')].map(body=>crypto.createHash('sha256').update(body).digest('hex'));
const source=fs.readFileSync('supabase/review/operational-data/03_domain_protocol_upgrade.sql','utf8');
const template='supabase/review/operational-data/domain-protocol.template.sql';
if(!fs.existsSync(template)){if(check)throw new Error('Protocol template missing');fs.writeFileSync(template,source);}
const quote=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'";
const output=fs.readFileSync(template,'utf8').replaceAll('__V2_ALLOWED_BODY_HASHES__',"ARRAY["+baselineHashes.map(h=>"'"+h+"'").join(',')+"]::text[]").replaceAll('__ACTION_CAPABILITIES__',quote(actions.definitions)).replaceAll('__ACTION_TARGETS__',quote(actions.targets)).replaceAll('__READ_CAPABILITIES__',quote(Object.fromEntries(['drivers','fleet',...Object.keys(schemas)].map(m=>[m,{DATA:schemas[m]?.viewCapability||m+'.view',...(actions.tabs[m]||{})}]))));
if(/__[A-Z_]+__/.test(output))throw new Error('Unresolved SQL template token');
if(check){if(source!==output)throw new Error('Protocol SQL drift');}else fs.writeFileSync('supabase/review/operational-data/03_domain_protocol_upgrade.sql',output);
console.log('PASS: restricted operational protocol SQL generated; no execution.');
