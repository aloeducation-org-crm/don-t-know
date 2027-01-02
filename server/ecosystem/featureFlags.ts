/**
 * ALO AI Ecosystem — Runtime Feature Flags.
 * All new ecosystem capabilities can be toggled independently via env vars
 * without altering existing production API routes.
 */
function envFlag(name: string, defaultOn: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return defaultOn;
  return raw === '1' || raw === 'true' || raw === 'on' || raw === 'yes';
}

export interface EcosystemFlags {
  ecosystemEnabled: boolean;
  v1GatewayEnabled: boolean;
  rotationEnabled: boolean;
  discoveryEnabled: boolean;
  commsEnabled: boolean;
  virtualOfficeEnabled: boolean;
  securityCenterEnabled: boolean;
}

export function getEcosystemFlags(): EcosystemFlags {
  const root = envFlag('ALO_ECOSYSTEM_ENABLED', true);
  return {
    ecosystemEnabled: root,
    v1GatewayEnabled: root && envFlag('ALO_V1_GATEWAY_ENABLED', true),
    rotationEnabled: root && envFlag('ALO_ROTATION_ENABLED', true),
    discoveryEnabled: root && envFlag('ALO_DISCOVERY_ENABLED', true),
    commsEnabled: root && envFlag('ALO_COMMS_ENABLED', true),
    virtualOfficeEnabled: root && envFlag('ALO_VIRTUAL_OFFICE_ENABLED', true),
    securityCenterEnabled: root && envFlag('ALO_SECURITY_CENTER_ENABLED', true),
  };
}
