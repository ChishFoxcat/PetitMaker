/**
 * A deployment that supplies its own identity replaces the target's origin, former domains, search
 * verifications and filing; a build that supplies none leaves the project's own deployment as it is.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { siteIdentityFromEnv } from '../../../platform/build/site-identity';

const ORIGIN = 'https://maps.example.org';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('siteIdentityFromEnv', () => {
  it('reads nothing from an empty environment', () => {
    expect(siteIdentityFromEnv({})).toEqual({ identity: {}, problems: [] });
  });

  it('rejects an origin that is not a bare https origin', () => {
    for (const bad of ['http://maps.example.org', 'https://maps.example.org/', 'https://maps.example.org/maps']) {
      const { problems } = siteIdentityFromEnv({ PETIT_SITE_ORIGIN: bad });
      expect(problems.join(' ')).toContain('PETIT_SITE_ORIGIN');
    }
  });

  it('refuses a mainland build that supplies no filing of its own', () => {
    const { problems } = siteIdentityFromEnv({ PETIT_SITE_ORIGIN: ORIGIN }, 'cn');
    expect(problems.join(' ')).toContain('PETIT_SITE_ICP_NUMBER');
  });

  it('accepts a filing pair and keeps each side', () => {
    const { identity, problems } = siteIdentityFromEnv(
      { PETIT_SITE_ORIGIN: ORIGIN, PETIT_SITE_ICP_NUMBER: 'XICP备00000000号-1', PETIT_SITE_ICP_URL: 'https://beian.miit.gov.cn/' },
      'cn',
    );
    expect(problems).toEqual([]);
    expect(identity.icpNumber).toBe('XICP备00000000号-1');
    expect(identity.icpUrl).toBe('https://beian.miit.gov.cn/');
  });

  it('refuses half a pair, whichever side is missing', () => {
    for (const half of [{ PETIT_SITE_ICP_NUMBER: 'XICP备00000000号-1' }, { PETIT_SITE_ICP_URL: 'https://beian.miit.gov.cn/' }]) {
      const { problems } = siteIdentityFromEnv({ PETIT_SITE_ORIGIN: ORIGIN, ...half }, 'global');
      expect(problems.join(' ')).toContain('must both be set');
    }
  });

  it('refuses a filing without an origin, because no site it could name is supplied', () => {
    const { problems } = siteIdentityFromEnv({ PETIT_SITE_ICP_NUMBER: 'XICP备00000000号-1', PETIT_SITE_ICP_URL: 'https://beian.miit.gov.cn/' });
    expect(problems.join(' ')).toContain('PETIT_SITE_ORIGIN');
  });

  it('refuses an operator named in one language only', () => {
    const { problems } = siteIdentityFromEnv({ PETIT_SITE_ORIGIN: ORIGIN, PETIT_SITE_OPERATOR_EN: 'Example Maps' });
    expect(problems.join(' ')).toContain('PETIT_SITE_OPERATOR_ZH');
  });

  it('refuses a hosting disclosure that names one side only', () => {
    const { problems } = siteIdentityFromEnv({ PETIT_SITE_ORIGIN: ORIGIN, PETIT_SITE_HOST_NETWORK_EN: 'A server', PETIT_SITE_HOST_NETWORK_ZH: '一台服务器' });
    expect(problems.join(' ')).toContain('PETIT_SITE_EDGE_DELIVERY_EN');
  });

  it('reads a whole identity', () => {
    const { identity, problems } = siteIdentityFromEnv(
      {
        PETIT_SITE_ORIGIN: ORIGIN,
        PETIT_SITE_LEGACY_ORIGINS: 'https://old.example.org, https://older.example.org',
        PETIT_SITE_OPERATOR_EN: 'Example Maps',
        PETIT_SITE_OPERATOR_ZH: '示例地图',
        PETIT_SITE_PRIVACY_EMAIL: 'privacy@example.org',
        PETIT_SITE_SECURITY_EMAIL: 'security@example.org',
        PETIT_SITE_QQ: 'pd000000000',
        PETIT_SITE_HOST_NETWORK_EN: 'a server the operator runs',
        PETIT_SITE_HOST_NETWORK_ZH: '运营者自有的服务器',
        PETIT_SITE_EDGE_DELIVERY_EN: 'Files are delivered from that server.',
        PETIT_SITE_EDGE_DELIVERY_ZH: '文件由该服务器分发。',
      },
      'global',
    );
    expect(problems).toEqual([]);
    expect(identity.legacyOrigins).toEqual(['https://old.example.org', 'https://older.example.org']);
    expect(identity.operatorName).toEqual({ en: 'Example Maps', zh: '示例地图' });
    expect(identity.privacyHostNetwork?.zh).toBe('运营者自有的服务器');
  });
});

describe('the deployment table a build carries', () => {
  it('keeps the project deployment when no identity is supplied', async () => {
    // The table reads its identity once at module load, so the boundary is under test here: a static
    // import would read whatever identity the first importing test left in place.
    const { DEPLOY_TARGETS } = await import('../../../platform/build/deploy-targets');
    expect(DEPLOY_TARGETS.global.canonicalOrigin).toBe('https://petitmaker.cc');
    expect(DEPLOY_TARGETS.cn.icpNumber).toBe('浙ICP备2026062928号-1');
    expect(DEPLOY_TARGETS.cn.verificationMetas.length).toBeGreaterThan(0);
  });

  it('replaces the requested target and drops the facts that describe another site', async () => {
    vi.stubEnv('PETIT_TARGET', 'cn');
    vi.stubEnv('PETIT_SITE_ORIGIN', ORIGIN);
    vi.stubEnv('PETIT_SITE_ICP_NUMBER', 'XICP备00000000号-1');
    vi.stubEnv('PETIT_SITE_ICP_URL', 'https://beian.miit.gov.cn/');
    // Reloaded after stubbing, for the reason above: the identity is read once at module load.
    const { DEPLOY_TARGETS } = await import('../../../platform/build/deploy-targets');
    const cn = DEPLOY_TARGETS.cn;
    expect(cn.canonicalOrigin).toBe(ORIGIN);
    expect(cn.icpNumber).toBe('XICP备00000000号-1');
    expect(cn.legacyOrigins).toEqual([]);
    expect(cn.verificationMetas).toEqual([]);
    expect(cn.fileCountLimit).toBe(20_000);
    // The deployment this build is not leaves every project fact where it was.
    expect(DEPLOY_TARGETS.global.canonicalOrigin).toBe('https://petitmaker.cc');
  });
});
