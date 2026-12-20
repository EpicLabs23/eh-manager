#!/usr/bin/env node

import { Command } from 'commander';
import { installEhmCommand } from './commands/install-ehm.js';
import { updateEhmCommand } from './commands/update-ehm.js';
import { installEpicBackupCommand } from './commands/install-epic-backup.js';
import { updateEpicBackupCommand } from './commands/update-epic-backup.js';
import { nginxDefaultPageCommand } from './commands/nginx-default-page.js';
import { fixDiskQuotaCommand } from './commands/fix-disk-quota.js';

const program = new Command();

program
  .name('epic')
  .description('Command-line manager for EHM');

// EHM Commands
program
  .command('install-ehm')
  .description('Install a new version of EHM')
  .option('-v, --version <version>', 'Specify the version to install')
  .option('--dbpass <dbpass>', 'MySQL root password')
  .option('--apiurl <apiurl>', 'EHM API public URL')
  .option('--os <os>', 'System Ubuntu version (e.g., 24.04)')
  .option('--influx <enabled>', 'Enable InfluxDB metrics history (true/false)')
  .action(installEhmCommand);

program
  .command('update-ehm')
  .description('Update an existing version of EHM')
  .option('--cv, --currentversion <currentversion>', 'Specify the current version')
  .option('--nv, --newversion <newversion>', 'Specify the new version to install')
  .option('--dbpass <dbpass>', 'MySQL root password')
  .option('--apiurl <apiurl>', 'EHM API public URL')
  .option('--os <os>', 'System Ubuntu version (e.g., 24.04)')
  .option('--influx <enabled>', 'Enable InfluxDB metrics history (true/false)')
  .action(updateEhmCommand);

program
  .command('nginx-default-page')
  .description('One-time: show a "No website here yet" page for domains that point at this server but have no site, and refuse HTTPS for them')
  .option('--dry-run', 'Show what would change without touching nginx')
  .option('--undo', 'Remove it and re-enable the stock nginx default site')
  .action(nginxDefaultPageCommand);

program
  .command('fix-disk-quota')
  .description('Turn disk quotas back on if they stopped working (e.g. after a kernel upgrade). Keeps account limits; safe to run again')
  .action(fixDiskQuotaCommand);

// Epic Backup Commands
program
  .command('install-epic-backup')
  .description('Install a new version of epic-backup')
  .option('--version <version>', 'Specify the version to install')
  .option('--apiurl <apiurl>', 'EHM API public URL')
  .option('--targetDir <targetDir>', 'Installation directory. default is /epiclabs23/eh/epic-backup')
  .action(installEpicBackupCommand);
  
  program
  .command('update-epic-backup')
  .description('Update existing version of epic-backup')
  .option('--cv, --currentversion <currentversion>', 'Specify the current version')
  .option('--apiurl <apiurl>', 'EHM API public URL')
  .option('--targetDir <targetDir>', 'Installation directory. default is /epiclabs23/eh/epic-backup')
  .option('--newversion <newversion>', 'Specify the newversion to install')
  .action(updateEpicBackupCommand);

// Handling Exit
process.on('SIGINT', () => {
  console.log('\nInterrupted. Exiting gracefully...');
  process.exit(0);
});

process.on('exit', (code) => {
  console.log(`Exiting with code ${code}`);
});

process.on('uncaughtException', (err) => {
  // console.error('Uncaught Exception:', err);
  process.exit(1);
});


program.parse(process.argv);
