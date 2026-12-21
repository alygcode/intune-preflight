import type { BaselineSetting } from "@intune-preflight/shared";

export type SettingImpact =
  { status: "assessed"; effect: string; risk: string; source: string } | { status: "not-assessed"; reason: string };

type ImpactRule = {
  id: string;
  path: string;
  source: string;
  values: Record<string, { effect: string; risk: string }>;
};

const RULES: ImpactRule[] = [
  {
    id: "device_vendor_msft_policy_config_connectivity_allowvpnovercellular",
    path: "./device/vendor/msft/policy/config/connectivity/allowvpnovercellular",
    source: "https://learn.microsoft.com/windows/client-management/mdm/policy-csp-connectivity#allowvpnovercellular",
    values: {
      "0": {
        effect: "Windows does not allow VPN connections over cellular data.",
        risk: "Users who rely on cellular VPN may lose access to resources that require that VPN.",
      },
      "1": {
        effect: "Windows permits VPN connections over cellular data.",
        risk: "Permission alone does not establish a VPN or guarantee access to resources.",
      },
    },
  },
  {
    id: "device_vendor_msft_policy_config_experience_allowclipboardhistory",
    path: "./device/vendor/msft/policy/config/experience/allowclipboardhistory",
    source: "https://learn.microsoft.com/windows/client-management/mdm/policy-csp-experience#allowclipboardhistory",
    values: {
      "0": {
        effect: "Windows does not store clipboard history; the Win+V history view is unavailable.",
        risk: "Workflows that rely on retrieving previously copied items may be disrupted.",
      },
      "1": {
        effect: "Windows permits clipboard history to be stored.",
        risk: "Copied content may remain accessible in clipboard history; review sensitive-data handling.",
      },
    },
  },
  {
    id: "device_vendor_msft_policy_config_defender_allowrealtimemonitoring",
    path: "./device/vendor/msft/policy/config/defender/allowrealtimemonitoring",
    source: "https://learn.microsoft.com/windows/client-management/mdm/policy-csp-defender#allowrealtimemonitoring",
    values: {
      "0": {
        effect: "The policy requests that Microsoft Defender Antivirus real-time monitoring be turned off.",
        risk: "If applied, this reduces real-time malware protection. Tamper protection or other device conditions may prevent the change.",
      },
      "1": {
        effect: "The policy requests that Microsoft Defender Antivirus real-time monitoring be turned on.",
        risk: "Device conditions and other security software can affect the actual protection state; verify it on the device.",
      },
    },
  },
];

const unknown: SettingImpact = {
  status: "not-assessed",
  reason: "No verified impact guidance is available for this setting and value.",
};

/**
 * Only match known device-scoped definitions or exact OMA-URIs and their
 * documented numeric values. Display labels and crosswalks are not reliable
 * enough to infer a value's meaning.
 */
export function assessSettingImpact(
  setting: Pick<BaselineSetting, "settingId" | "cspPath" | "value" | "rawValue" | "sourceKind">,
  kind: "normal" | "overlap" | "conflict" | "layered"
): SettingImpact {
  if (kind === "conflict" || kind === "layered") {
    return {
      status: "not-assessed",
      reason: "Policies disagree; the effective value is not determined by this simulation.",
    };
  }
  if (kind === "overlap") {
    return {
      status: "not-assessed",
      reason: "Multiple policies contribute this setting; verify each value before assessing its impact.",
    };
  }

  const id = setting.settingId.toLowerCase();
  const path = setting.cspPath?.toLowerCase();
  const rule = RULES.find((candidate) => {
    if (setting.sourceKind === "settingsCatalog") {
      return id === candidate.id && (!path || path === candidate.path);
    }
    return setting.sourceKind === "deviceConfiguration" && id === `omauri:${candidate.path}`;
  });
  if (!rule) return unknown;

  const raw = setting.rawValue ?? setting.value;
  const value =
    setting.sourceKind === "settingsCatalog" && raw.startsWith(`${setting.settingId}_`)
      ? raw.slice(setting.settingId.length + 1)
      : raw;
  if (value !== "0" && value !== "1") return unknown;
  const impact = rule.values[value];
  return impact ? { status: "assessed", ...impact, source: rule.source } : unknown;
}
