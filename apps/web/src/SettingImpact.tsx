import type { SettingImpact as Impact } from "./impactAssessment.ts";

export function SettingImpact({ impact }: { impact: Impact }) {
  return (
    <details className="mt-1 text-[11px] leading-snug" onClick={(event) => event.stopPropagation()}>
      <summary className="cursor-pointer text-sky-300">
        {impact.status === "assessed" ? "Potential impact" : "Impact not assessed"}
      </summary>
      {impact.status === "assessed" ? (
        <div className="mt-1 space-y-1 text-slate-400">
          <p>
            <strong className="text-slate-300">If applied:</strong> {impact.effect}
          </p>
          <p>
            <strong className="text-slate-300">Consider:</strong> {impact.risk}
          </p>
          <p>Based on the simulated assignment, not device status. Test on a pilot device and verify in Intune.</p>
          <a className="text-sky-300 hover:underline" href={impact.source} target="_blank" rel="noopener noreferrer">
            Microsoft documentation ↗
          </a>
        </div>
      ) : (
        <p className="mt-1 text-slate-400">{impact.reason} This does not mean the setting is safe.</p>
      )}
    </details>
  );
}
