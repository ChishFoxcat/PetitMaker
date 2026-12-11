/**
 * The identity a deployment supplies for itself, read once at build time.
 *
 * Every field is optional, and a build that sets none keeps the deployment target's own values
 * (`deploy-targets.ts`), so the project's own sites, their tests and their output are unchanged.
 * Setting `PETIT_SITE_ORIGIN` starts a self-hosted identity: that origin replaces the target's, the
 * target's former domains, search verifications and filing no longer describe the site, and a
 * mainland build must then supply its own filing (`vite.config.ts` refuses the build otherwise).
 */

/** The identity a build supplies, in the shape the two readers below merge over the target's. */
export type SiteIdentity = {
  /** The deployment's HTTPS origin, with no trailing slash and no path. */
  origin?: string;
  /** Former origins this deployment redirects from; empty when a build supplied no list. */
  legacyOrigins?: readonly string[];
  operatorName?: { readonly en: string; readonly zh: string };
  privacyContactEmail?: string;
  securityContactEmail?: string;
  qqFeedbackChannel?: string;
  privacyHostNetwork?: { readonly en: string; readonly zh: string };
  privacyEdgeDelivery?: { readonly en: string; readonly zh: string };
  icpNumber?: string;
  icpUrl?: string;
  psbNumber?: string;
  psbUrl?: string;
};

/** A deployment id, as the two names the build accepts. Kept as a literal here so this module
 *  imports nothing from `deploy-targets.ts`, which merges its answer. */
export type SiteDeployment = 'global' | 'cn';

export type SiteIdentityResult = {
  identity: SiteIdentity;
  /** Problems a build must refuse, worded with the variable that carries the offending value. */
  problems: string[];
};

const VARS = {
  origin: 'PETIT_SITE_ORIGIN',
  legacyOrigins: 'PETIT_SITE_LEGACY_ORIGINS',
  operatorEn: 'PETIT_SITE_OPERATOR_EN',
  operatorZh: 'PETIT_SITE_OPERATOR_ZH',
  privacyEmail: 'PETIT_SITE_PRIVACY_EMAIL',
  securityEmail: 'PETIT_SITE_SECURITY_EMAIL',
  qq: 'PETIT_SITE_QQ',
  hostNetworkEn: 'PETIT_SITE_HOST_NETWORK_EN',
  hostNetworkZh: 'PETIT_SITE_HOST_NETWORK_ZH',
  edgeDeliveryEn: 'PETIT_SITE_EDGE_DELIVERY_EN',
  edgeDeliveryZh: 'PETIT_SITE_EDGE_DELIVERY_ZH',
  icpNumber: 'PETIT_SITE_ICP_NUMBER',
  icpUrl: 'PETIT_SITE_ICP_URL',
  psbNumber: 'PETIT_SITE_PSB_NUMBER',
  psbUrl: 'PETIT_SITE_PSB_URL',
} as const;

type Env = Readonly<Record<string, string | undefined>>;

/** A variable's value, trimmed, or undefined when the build did not set it. */
function read(env: Env, name: string): string | undefined {
  const raw = env[name];
  if (raw === undefined) return undefined;
  const value = raw.trim();
  return value === '' ? undefined : value;
}

/** Pairs that are all-or-nothing: one side alone describes nothing a page can render. */
function pair(env: Env, leftName: string, rightName: string, problems: string[]): [string?, string?] {
  const left = read(env, leftName);
  const right = read(env, rightName);
  if ((left === undefined) !== (right === undefined)) {
    problems.push(`${leftName} and ${rightName} must both be set or both be unset`);
  }
  return [left, right];
}

/**
 * The identity `env` describes, and every problem that makes it unusable for `deployment`.
 *
 * `deployment` is the target being built. A mainland site is the only one a filing applies to, and
 * a self-hosted one owns no filing of the project's, so its build must carry its own.
 */
export function siteIdentityFromEnv(env: Env, deployment?: SiteDeployment): SiteIdentityResult {
  const problems: string[] = [];
  const identity: SiteIdentity = {};

  const origin = read(env, VARS.origin);
  if (origin !== undefined) {
    if (!/^https:\/\/[^/\s]+$/.test(origin)) {
      problems.push(`${VARS.origin} must be an https origin with no trailing slash and no path, got "${origin}"`);
    }
    identity.origin = origin;
  }

  const legacy = read(env, VARS.legacyOrigins);
  if (legacy !== undefined) identity.legacyOrigins = legacy.split(/[,\s]+/).filter(Boolean);

  const [operatorEn, operatorZh] = pair(env, VARS.operatorEn, VARS.operatorZh, problems);
  if (operatorEn !== undefined && operatorZh !== undefined) identity.operatorName = { en: operatorEn, zh: operatorZh };

  const privacy = read(env, VARS.privacyEmail);
  if (privacy !== undefined) identity.privacyContactEmail = privacy;
  const security = read(env, VARS.securityEmail);
  if (security !== undefined) identity.securityContactEmail = security;
  const qq = read(env, VARS.qq);
  if (qq !== undefined) identity.qqFeedbackChannel = qq;

  const [hostEn, hostZh] = pair(env, VARS.hostNetworkEn, VARS.hostNetworkZh, problems);
  if (hostEn !== undefined && hostZh !== undefined) identity.privacyHostNetwork = { en: hostEn, zh: hostZh };
  const [edgeEn, edgeZh] = pair(env, VARS.edgeDeliveryEn, VARS.edgeDeliveryZh, problems);
  if (edgeEn !== undefined && edgeZh !== undefined) identity.privacyEdgeDelivery = { en: edgeEn, zh: edgeZh };
  if ((identity.privacyHostNetwork === undefined) !== (identity.privacyEdgeDelivery === undefined)) {
    problems.push(`${VARS.hostNetworkEn}/${VARS.hostNetworkZh} and ${VARS.edgeDeliveryEn}/${VARS.edgeDeliveryZh} must both be set or both be unset`);
  }

  const [icpNumber, icpUrl] = pair(env, VARS.icpNumber, VARS.icpUrl, problems);
  if (icpNumber !== undefined) identity.icpNumber = icpNumber;
  if (icpUrl !== undefined) identity.icpUrl = icpUrl;
  const [psbNumber, psbUrl] = pair(env, VARS.psbNumber, VARS.psbUrl, problems);
  if (psbNumber !== undefined) identity.psbNumber = psbNumber;
  if (psbUrl !== undefined) identity.psbUrl = psbUrl;

  if (origin === undefined && (icpNumber !== undefined || psbNumber !== undefined)) {
    problems.push(`${VARS.icpNumber}/${VARS.psbNumber} describe a site this build supplies; set ${VARS.origin} too`);
  }
  if (origin !== undefined && deployment === 'cn' && icpNumber === undefined) {
    problems.push(`a mainland build supplies its own filing: set ${VARS.icpNumber} and ${VARS.icpUrl}`);
  }

  return { identity, problems };
}

// A build define (browser) or the process environment (Node generators and tests). Both are read
// where they exist, so a script that runs under Vite and the bundle it writes agree on one identity.
declare const __PETIT_SITE__: SiteIdentity | undefined;
declare const process: { env?: Record<string, string | undefined> } | undefined;

/** The identity this build carries; empty where the build supplied none. */
export function siteIdentityOverride(): SiteIdentity {
  if (typeof __PETIT_SITE__ === 'object' && __PETIT_SITE__ !== null) return __PETIT_SITE__;
  const env = typeof process === 'undefined' ? undefined : process.env;
  return env === undefined ? {} : siteIdentityFromEnv(env).identity;
}
