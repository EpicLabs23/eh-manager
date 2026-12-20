import axios from 'axios';
import { spawnSync } from 'child_process';

// The same script the install guide uses. It is safe to run again: it keeps
// accounts' limits and does nothing when quotas are already on.
const SCRIPT_URL =
  'https://raw.githubusercontent.com/EpicLabs23/ecp-ehm-free/refs/heads/main/data/ehm/enable_user_quota_contabo_ubuntu_24.sh';

export async function fixDiskQuota() {
  if (process.getuid && process.getuid() !== 0) throw new Error('Run as root (sudo su).');
  const { data } = await axios.get(SCRIPT_URL, { responseType: 'text' });
  if (typeof data !== 'string' || !data.startsWith('#!')) {
    throw new Error(`Unexpected content from ${SCRIPT_URL}`);
  }
  const { status, error } = spawnSync('bash', ['-s', '--', '/'], {
    input: data,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (error) throw error;
  if (status !== 0) throw new Error(`Quota setup failed (exit code ${status}). See the output above.`);
}
