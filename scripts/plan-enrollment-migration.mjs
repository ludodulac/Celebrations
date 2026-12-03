// Local copy only. No Cloudflare SDK, network, credential lookup or D1 writes.
// node scripts/plan-enrollment-migration.mjs snapshot.json catalogue.json [candidate.json]
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {planEnrollmentMigration} from '../migration/cloudflare/app/domain/enrollment-migration-plan.mjs';

const [snapshotFile,catalogueFile,output]=process.argv.slice(2);
if(!snapshotFile||!catalogueFile)throw new Error('Fournir deux fichiers JSON locaux : snapshot et catalogue.');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const {report,candidate}=planEnrollmentMigration(await read(snapshotFile),await read(catalogueFile));
console.log(JSON.stringify(report,null,2));
if(output&&!report.readyForStaging)process.exitCode=2;
if(output&&report.readyForStaging){
 if(report.requiredReleaseFences.length){
  const next=(candidate.publishedRevision??0)+1;
  if(!Number.isSafeInteger(next)||next<1||!candidate.published)throw new Error('Révision de publication invalide.');
  candidate.publishedRevision=next;
  candidate.published.privateReleaseRevisions??={};
  for(const id of report.requiredReleaseFences)
   candidate.published.privateReleaseRevisions[id]={revision:next,token:randomUUID()};
 }
 await writeFile(output,JSON.stringify(candidate),{flag:'wx',mode:0o600});
}
