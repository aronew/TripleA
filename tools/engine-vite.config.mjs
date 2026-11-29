// Probe server config: same as vite.config.ts but with file watching + HMR off, so other agents' concurrent edits
// cannot reload the page mid-measurement. Usage: npx vite --config tools/engine-vite.config.mjs --port 5101 --strictPort
import base from '../vite.config.ts';
export default { ...base, server: { ...(base.server ?? {}), hmr: false, watch: { ignored: ['**/*'] } } };
