import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// The new fixture tests the same installed UI and visitor renderer under CSP,
// including format inheritance, mixed selection and the sanitized round trip.
const fixture=fileURLToPath(new URL('./test-rich-text-selection-browser.py',import.meta.url));
const run=spawnSync(process.env.PYTHON||'python3',[fixture],{stdio:'inherit'});
if(run.error)throw run.error;
process.exitCode=run.status??1;
