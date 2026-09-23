import { performEhmUpdate } from '../lib/ehm-updater.js';
import Conf from 'conf';
import dotenv from 'dotenv';
import path from 'path';
import { getNewVersion, getCurrentVersion, getPromptOsVersion, getMysqlRootPassword } from '../lib/prompts.js';

export const updateEhmCommand = async (options) => {
  const config = new Conf({ projectName: 'eh_manager' });
  const targetDir = '/epiclabs23/eh/ehm';
  const current_eh_version = config.get('current_eh_version');

  const currentVersion = options.currentversion || current_eh_version || await getCurrentVersion().then(res => res.version);
  // Read current env file
  const current_env_file = path.join(targetDir, currentVersion, 'ehm-api', '.env');
  const current_env = dotenv.config({ path: current_env_file });
  const current_env_vars = current_env.parsed;

  const newVersion = options.newversion || await getNewVersion().then(res => res.version);
  const mysqlRootPassword = options.dbpass || current_env_vars.MYSQL_ROOT_PASSWORD || await getMysqlRootPassword().then(res => res.mysqlRootPassword);
  // Carried forward as-is (never prompted) — if missing, fix manually after the update.
  const apiPublicUrl = options.apiurl || current_env_vars.EHM_API_PUBLIC_URL || '';
  const os = options.os || await getPromptOsVersion().then(res => res.osVersion);
  // Carried forward as-is (never prompted) — see apiPublicUrl above.
  const influxEnabled = options.influx !== undefined
    ? options.influx === 'true'
    : current_env_vars.INFLUX_METRICS_ENABLED === 'true';
  // Carried forward as-is (never prompted/regenerated) — secrets encrypted with the
  // old key would become undecryptable if it changed on update.
  const encryptionKey = current_env_vars.EHM_ENCRYPTION_KEY || '';
  // Carried forward as-is — the 'influxdb' container only allows one admin
  // token ("_admin") to exist, so re-creating it on every update 409s once
  // it's already been created.
  const influxToken = current_env_vars.INFLUXDB_TOKEN || '';
  // Carried forward as-is (never prompted) — see apiPublicUrl above. Falls
  // back to false (not true) when there's nothing to carry, e.g. updating
  // from a pre-1.1.4 .env that never had this key.
  const hostMetricsEnabled = current_env_vars.HOST_METRICS_ENABLED === 'true';

  // Postgres/MSSQL/MongoDB/Redis credentials - carried forward from the previous
  // version's .env, same as encryptionKey/influxToken above. An explicit shell
  // export still wins, so `export REDIS_PASSWORD=... && eh-manager update-ehm`
  // (as documented in the update scripts) can override what's on disk.
  const redisPassword = process.env.REDIS_PASSWORD || current_env_vars.REDIS_PASSWORD || '';
  const postgresSuperUser = process.env.POSTGRES_SUPER_USER || current_env_vars.POSTGRES_SUPER_USER || '';
  const postgresSuperUserPassword = process.env.POSTGRES_SUPER_USER_PASSWORD || current_env_vars.POSTGRES_SUPER_USER_PASSWORD || '';
  const mongoRootUser = process.env.MONGO_ROOT_USER || current_env_vars.MONGO_ROOT_USER || '';
  const mongoRootPassword = process.env.MONGO_ROOT_PASSWORD || current_env_vars.MONGO_ROOT_PASSWORD || '';
  const mssqlSaPassword = process.env.MSSQL_SA_PASSWORD || current_env_vars.MSSQL_SA_PASSWORD || '';

  const answers = {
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
    mssqlSaPassword
  };

  await performEhmUpdate(answers);
};
