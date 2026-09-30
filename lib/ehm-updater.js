import fs from 'fs';
import path from 'path';
import axios from 'axios';
import ora from 'ora';
import * as tar from 'tar';
import { execSync } from 'child_process';
import chalk from 'chalk';
import Conf from 'conf';
import { checkSystemRequirements } from './ehm-installer.js';

const PUBLIC_RELEASE_REPO = 'EpicLabs23/ecp-ehm-free';

export const performEhmUpdate = async ({
  currentVersion,
  newVersion,
  mysqlRootPassword,
  apiPublicUrl,
  os,
  influxEnabled,
  encryptionKey,
  influxToken,
  hostMetricsEnabled,
  redisPassword,
  postgresSuperUser,
  postgresSuperUserPassword,
  mongoRootUser,
  mongoRootPassword,
  mssqlSaPassword }) => {

  await checkSystemRequirements(newVersion);

  try {
    const url = `https://github.com/${PUBLIC_RELEASE_REPO}/releases/download/${newVersion}/${newVersion}_ubuntu_${os}.tar.gz`;
    const targetDir = '/epiclabs23/eh/ehm';
    const extractDir = path.join(targetDir, newVersion);

    const spinner = ora('Starting the update process...').start();

    // Clean up
    spinner.text = `Cleaning up the directory: ${extractDir}`;
    if (fs.existsSync(extractDir)) {
      fs.rmSync(extractDir, { recursive: true, force: true });
    }
    fs.mkdirSync(targetDir, { recursive: true });

    // Download
    spinner.text = `Downloading ${url}...`;
    const downloadPath = path.join(targetDir, `${newVersion}_ubuntu_${os}.tar.gz`);
    const response = await axios({ url, method: 'GET', responseType: 'stream' });
    const writer = fs.createWriteStream(downloadPath);
    response.data.pipe(writer);
    await new Promise((resolve, reject) => {
      writer.on('finish', () => {
        console.log(chalk.green(`Downloading ${url} to ${downloadPath} completed successfully.`));
        resolve();
      });
      writer.on('error', (error) => {
        console.error(chalk.red(`Error: ${error.message}`));
        reject(error);
      });
    });

    // Extract
    spinner.text = `Extracting ${downloadPath} to ${targetDir}...`;
    await tar.x({ file: downloadPath, cwd: targetDir });

    // Run install script
    const installScript = path.join(extractDir, `${newVersion}_update.sh`);
    if (fs.existsSync(installScript)) {
      spinner.text = `Running install script: ${installScript}`;
      // Quote every arg: apiPublicUrl (and others) can be an empty string when
      // carried forward with nothing to carry, and an unquoted empty arg vanishes
      // in shell word-splitting, shifting every positional argument after it.
      const args = [newVersion, mysqlRootPassword, apiPublicUrl, influxEnabled, encryptionKey, influxToken, hostMetricsEnabled]
        .map(arg => `'${String(arg).replace(/'/g, `'\\''`)}'`)
        .join(' ');
      // REDIS_PASSWORD/POSTGRES_SUPER_USER(_PASSWORD)/MONGO_ROOT_USER/MONGO_ROOT_PASSWORD/MSSQL_SA_PASSWORD
      // aren't positional args the update scripts accept - they read them from the
      // environment (see e.g. update-scripts/2.0.1_update.sh). Carry them forward
      // here via the child process's env, same as everything else in `args` is
      // carried forward from the previous .env by update-ehm.js.
      const env = { ...process.env };
      if (redisPassword) env.REDIS_PASSWORD = redisPassword;
      if (postgresSuperUser) env.POSTGRES_SUPER_USER = postgresSuperUser;
      if (postgresSuperUserPassword) env.POSTGRES_SUPER_USER_PASSWORD = postgresSuperUserPassword;
      if (mongoRootUser) env.MONGO_ROOT_USER = mongoRootUser;
      if (mongoRootPassword) env.MONGO_ROOT_PASSWORD = mongoRootPassword;
      if (mssqlSaPassword) env.MSSQL_SA_PASSWORD = mssqlSaPassword;
      execSync(`bash ${installScript} ${args}`, { stdio: 'inherit', env });
    } else {
      throw new Error(`Install script not found in ${extractDir}`);
    }

    // Without this, update-ehm.js's `current_eh_version` config value never
    // advances past whatever install-ehm originally set it to. The next
    // update-ehm run (unless --currentversion is passed explicitly) would
    // then read the carry-forward .env from that stale, possibly long-gone
    // version directory instead of the one we just installed — silently
    // losing any credential added after the original install (this is why
    // REDIS_PASSWORD/POSTGRES_SUPER_USER_PASSWORD/INFLUXDB_TOKEN etc kept
    // coming back empty across repeated updates).
    new Conf({ projectName: 'eh_manager' }).set('current_eh_version', newVersion);

    spinner.succeed(`Installation of ${newVersion} completed successfully.`);
  } catch (error) {
    spinner.fail(chalk.red(`Error: ${error.message}`));
    process.exit(1);
  }
};
