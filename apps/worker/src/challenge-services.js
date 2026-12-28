import { randomBytes } from 'node:crypto';
import { isChallengeEnvName, mockLlmVariables } from '@crackthevibe/challenge-contract';

/** @param {object} job @param {{tester: string, mock: string}} network */
export function challengeEnvironment(job, network) {
  const services = job.services ?? {};
  const environment = Object.create(null);
  if (services.database !== undefined && services.database !== 'sqlite') throw new Error('Unsupported challenge database');
  if (services.database === 'sqlite') environment.SQLITE_PATH = '/tmp/crackthevibe.sqlite';

  let mock = null;
  if (services.llm) {
    const { response } = services.llm;
    if (typeof response !== 'string' || !response.length || response.length > 8000
      || !response.isWellFormed() || response.includes('\0')) throw new Error('Invalid fixed LLM response');
    mock = { response, key: randomBytes(24).toString('base64url'), model: 'crackthevibe-mock' };
    Object.assign(environment, {
      LLM_BASE_URL: `http://${network.mock}:8000/v1`,
      LLM_API_KEY: mock.key,
      LLM_MODEL: mock.model,
    });
  }

  for (const [name, value] of Object.entries(job.env ?? {})) {
    if (!isChallengeEnvName(name) || (mock && mockLlmVariables.includes(name))
      || typeof value !== 'string' || value.includes('\0')) throw new Error('Invalid project environment');
    environment[name] = value === 'random' ? randomBytes(24).toString('hex') : value.replaceAll('{TESTER_HOST}', network.tester);
  }
  return { environment, mock };
}
