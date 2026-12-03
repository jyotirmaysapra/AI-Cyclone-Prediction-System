/** Demonstration bulletin: deterministic fallback, optionally rewritten by Gemini (report section 25). */
import type { CycloneEvent } from '../types';

export const DISCLAIMER =
  'EDUCATIONAL SIMULATION - synthetic data. Not an official warning and not endorsed by any government or meteorological agency.';

export interface Advisory {
  source: 'fallback' | 'gemini';
  simulated: true;
  disclaimer: string;
  note?: string;
  headline: string;
  intensity: string;
  track: string;
  landfall: string;
  storm_surge: string;
  fishermen_warning: string;
  suggested_actions: string[];
  district_threats: { district: string; level: 'Low' | 'Moderate' | 'High' }[];
}

const TEXT_FIELDS = ['headline', 'intensity', 'track', 'landfall', 'storm_surge', 'fishermen_warning'] as const;

export function fallbackAdvisory(e: CycloneEvent): Advisory {
  const last = e.forecast[e.forecast.length - 1];
  const strong = e.stage >= 4, storm = e.stage >= 3;
  const coast = e.nearest_coast;
  return {
    source: 'fallback',
    simulated: true,
    disclaimer: DISCLAIMER,
    headline: `[SIMULATION] ${e.name}: ${e.stage_name} in the ${e.basin}`,
    intensity: `Simulated wind ${e.wind_kt} kt (${e.wind_kmh} km/h), estimated central pressure ${e.pressure_hpa} hPa. ` +
      `Rule-based stage ${e.stage}, score ${(e.confidence * 100).toFixed(1)}% (not a calibrated probability).`,
    track: `Centre near ${e.lat}N ${e.lon}E, heading ${e.heading} deg at ${e.speed_kmh} km/h. ` +
      `72 h estimate: ${last.lat}N ${last.lon}E with a ${last.uncertainty_km} km display radius.`,
    landfall: `Nearest reference point: ${coast.name}, ${coast.distance_km} km. ` +
      'This is a proximity indicator, not a landfall prediction.',
    storm_surge: strong ? 'Scenario: elevated surge risk for low-lying coasts. No surge model was run.'
      : storm ? 'Scenario: minor surge possible. No surge model was run.' : 'Scenario: no significant surge assumed.',
    fishermen_warning: storm ? 'Scenario message: fishermen would be advised not to venture into the affected sea area.'
      : 'Scenario message: fishermen would be advised to monitor official bulletins.',
    suggested_actions: [
      'Check official bulletins from the India Meteorological Department (mausam.imd.gov.in) for real conditions.',
      ...(storm ? ['Exercise: review evacuation routes and shelter lists.', 'Exercise: secure boats and loose objects.']
        : ['Exercise: continue routine monitoring.']),
    ],
    district_threats: threatLevels(e),
  };
}

function threatLevels(e: CycloneEvent): Advisory['district_threats'] {
  const near = e.nearest_coast.distance_km;
  const level = e.stage >= 4 && near < 600 ? 'High' : e.stage >= 3 && near < 900 ? 'Moderate' : 'Low';
  return [{ district: `${e.nearest_coast.name} area`, level }];
}

export async function buildAdvisory(e: CycloneEvent, apiKey?: string, model = 'gemini-flash-latest'): Promise<Advisory> {
  const base = fallbackAdvisory(e);
  if (!apiKey) return { ...base, note: 'No GEMINI_API_KEY set: showing the built-in bulletin.' };
  try {
    const facts = Object.fromEntries(TEXT_FIELDS.map((k) => [k, base[k]]));
    const prompt =
      'You write text for an EDUCATIONAL cyclone SIMULATION. Do not claim to be an official agency. ' +
      'Rewrite each JSON string value in clear plain English without adding any number or place that is not already there. ' +
      'Keep the same keys and keep [SIMULATION] in the headline. Return JSON only.\n' + JSON.stringify(facts);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const out = JSON.parse(data.candidates[0].content.parts[0].text);
    const text: Partial<Advisory> = {};
    for (const k of TEXT_FIELDS) if (typeof out[k] === 'string' && out[k].trim()) text[k] = out[k];
    if (!Object.keys(text).length) throw new Error('empty response');
    if (text.headline && !text.headline.includes('[SIMULATION]')) text.headline = `[SIMULATION] ${text.headline}`;
    return { ...base, ...text, source: 'gemini', note: 'AI-rewritten text; not independently verified.' };
  } catch (err) {
    return { ...base, note: `Gemini unavailable (${(err as Error).message}): showing the built-in bulletin.` };
  }
}
