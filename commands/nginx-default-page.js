import chalk from 'chalk';
import { installDefaultPage, undoDefaultPage } from '../lib/nginx-default-page.js';

export const nginxDefaultPageCommand = async (options) => {
  try {
    if (options.undo) undoDefaultPage({ dryRun: !!options.dryRun });
    else installDefaultPage({ dryRun: !!options.dryRun });
  } catch (err) {
    console.error(chalk.red(err.message));
    process.exit(1);
  }
};
