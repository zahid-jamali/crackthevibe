/** @param {unknown} path Relative path from an untrusted project bundle. */
export function isProjectPath(path) {
  return typeof path === 'string' && path.length <= 240
    && path.split('/').every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}$/.test(part)
      && !part.endsWith('.') && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}

/** @param {string} name Challenge-authored environment variable name. */
export function isChallengeEnvName(name) {
  return /^[A-Z][A-Z0-9_]{0,63}$/.test(name)
    && !/^(PORT|HOST|BASE_URL|PATH|HOME|SQLITE_PATH|NODE_.*|LD_.*|DYLD_.*)$/.test(name);
}

export const mockLlmVariables = ['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL'];
