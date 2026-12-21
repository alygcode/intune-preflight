import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BaselineSetting, IntunePolicy } from "@intune-preflight/shared";
import { computeSimulation, flattenSettingsCatalogEntries, flattenToCspSettings } from "@intune-preflight/engine";
import { buildRows } from "./baselineRow.js";
import { SettingImpact } from "./SettingImpact.js";
import { assessSettingImpact } from "./impactAssessment.js";

const id = "device_vendor_msft_policy_config_connectivity_allowvpnovercellular";
const path = "./Device/Vendor/MSFT/Policy/Config/Connectivity/AllowVPNOverCellular";
const setting = (overrides: Partial<BaselineSetting> = {}): BaselineSetting => ({
  settingId: id,
  cspPath: path,
  cspArea: "Connectivity",
  displayName: "Allow VPN over cellular",
  value: "Not allowed",
  rawValue: `${id}_0`,
  sourcePolicyId: "p1",
  sourcePolicyName: "VPN policy",
  sourceKind: "settingsCatalog",
  ...overrides,
});

describe("setting impact", () => {
  it("uses the underlying Catalog choice rather than a potentially misleading label", () => {
    const blocked = assessSettingImpact(setting({ value: "Allowed" }), "normal");
    const allowed = assessSettingImpact(setting({ value: "Not allowed", rawValue: `${id}_1` }), "normal");
    expect(blocked).toMatchObject({ status: "assessed", effect: expect.stringContaining("does not allow") });
    expect(allowed).toMatchObject({ status: "assessed", effect: expect.stringContaining("permits") });
  });

  it("assesses exact custom OMA-URIs, without matching other scopes, vendors, or settings", () => {
    const oma = setting({
      settingId: `omaUri:${path}`,
      cspPath: undefined,
      sourceKind: "deviceConfiguration",
      rawValue: undefined,
      value: "0",
    });
    expect(assessSettingImpact(oma, "normal").status).toBe("assessed");
    expect(
      assessSettingImpact({ ...oma, settingId: `omaUri:${path.replace("/Device/", "/User/")}` }, "normal").status
    ).toBe("not-assessed");
    expect(
      assessSettingImpact({ ...oma, settingId: `omaUri:${path.replace("/MSFT/", "/Other/")}` }, "normal").status
    ).toBe("not-assessed");
    expect(assessSettingImpact(setting({ cspPath: `${path}Other` }), "normal").status).toBe("not-assessed");
    expect(assessSettingImpact(setting({ settingId: `${id}_other` }), "normal").status).toBe("not-assessed");
  });

  it("does not infer an impact from an unknown, malformed, or display-only value", () => {
    for (const rawValue of [`${id}_2`, "toString", `${id}_0_extra`, "", "0, 1"]) {
      expect(assessSettingImpact(setting({ rawValue }), "normal").status).toBe("not-assessed");
    }
    expect(assessSettingImpact(setting({ rawValue: undefined, value: "Allowed" }), "normal").status).toBe(
      "not-assessed"
    );
    expect(assessSettingImpact(setting({ sourceKind: "endpointSecurity" }), "normal").status).toBe("not-assessed");
  });

  it("does not promote a value when policies disagree or overlap", () => {
    for (const kind of ["conflict", "layered", "overlap"] as const) {
      expect(assessSettingImpact(setting(), kind).status).toBe("not-assessed");
    }
  });

  it.each([
    [
      "device_vendor_msft_policy_config_experience_allowclipboardhistory",
      "./Device/Vendor/MSFT/Policy/Config/Experience/AllowClipboardHistory",
    ],
    [
      "device_vendor_msft_policy_config_defender_allowrealtimemonitoring",
      "./Device/Vendor/MSFT/Policy/Config/Defender/AllowRealtimeMonitoring",
    ],
  ])("has sourced guidance for both documented values of %s", (settingId, cspPath) => {
    for (const value of ["0", "1"]) {
      const impact = assessSettingImpact(setting({ settingId, cspPath, rawValue: `${settingId}_${value}` }), "normal");
      expect(impact).toMatchObject({
        status: "assessed",
        effect: expect.any(String),
        risk: expect.any(String),
        source: expect.stringMatching(/^https:\/\/learn\.microsoft\.com\//),
      });
    }
  });

  it("carries a normalized Catalog value through simulation and baseline rendering, but does not assess conflicts", () => {
    const catalogSetting = (value: string) =>
      flattenSettingsCatalogEntries([
        {
          settingInstance: { settingDefinitionId: id, choiceSettingValue: { value: `${id}_${value}` } },
          settingDefinitions: [
            {
              id,
              baseUri: "./Device/Vendor/MSFT/Policy/Config/Connectivity/",
              offsetUri: "AllowVPNOverCellular",
              options: [{ itemId: `${id}_${value}`, displayName: value === "0" ? "Block" : "Allow" }],
            },
          ],
        },
      ])[0];
    const policy = (policyId: string, value: string): IntunePolicy => ({
      id: policyId,
      kind: "settingsCatalog",
      displayName: policyId,
      platform: "windows",
      settings: [catalogSetting(value)],
      assignedGroupIds: ["g1"],
      excludedGroupIds: [],
      assignmentFilters: [],
    });
    const simulate = (policies: IntunePolicy[]) =>
      computeSimulation(
        {
          groups: [{ id: "g1", displayName: "Devices" }],
          policies,
          autopilotProfiles: [],
          assignmentFilters: [],
        },
        { selectedGroupIds: ["g1"], platform: "windows" }
      );
    const row = buildRows(simulate([policy("p1", "0")]))[0];
    expect(row.impact).toMatchObject({ status: "assessed", risk: expect.stringContaining("VPN") });
    const html = renderToStaticMarkup(createElement(SettingImpact, { impact: row.impact }));
    expect(html).toContain("If applied:");
    expect(html).toContain("Microsoft documentation");
    expect(buildRows(simulate([policy("p1", "0"), policy("p2", "1")]))[0].impact.status).toBe("not-assessed");
    expect(buildRows(simulate([policy("p1", "0"), policy("p2", "0")]))[0].impact.status).toBe("not-assessed");
  });

  it("recognizes the actual normalized custom OMA-URI representation", () => {
    const [custom] = flattenToCspSettings({ omaSettings: [{ omaUri: path, displayName: "VPN", value: 0 }] });
    expect(
      assessSettingImpact({ ...setting(), ...custom, rawValue: undefined, sourceKind: "deviceConfiguration" }, "normal")
        .status
    ).toBe("assessed");
  });
});
