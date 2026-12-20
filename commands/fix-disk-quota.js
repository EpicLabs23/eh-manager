import chalk from 'chalk';
import { fixDiskQuota } from '../lib/fix-disk-quota.js';

export const fixDiskQuotaCommand = async () => {
  try {
    await fixDiskQuota();
    console.log(chalk.green('Disk quotas are on. Restart EHM to put any missing account limits back now; otherwise it does so weekly.'));
  } catch (err) {
    console.error(chalk.red(err.message));
    process.exit(1);
  }
};
