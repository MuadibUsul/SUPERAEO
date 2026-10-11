/**
 * Prompt contracts for the brand probe executors. The Chinese task line is the
 * sampled-answer instruction documented in §4.3 (probes follow the subject's
 * language); the system strings pin the JSON shape both executors parse.
 */
export const PROBE_BATCH_PROMPT_NAME = "brand_semantic_probe_batch";
export const PROBE_SINGLE_PROMPT_NAME = "brand_semantic_probe_single";
export const PROBE_PROMPT_VERSION = "v1";

const probeResultExample = JSON.stringify({
  probe_id: "input-probe-id",
  target_mentioned: null,
  recommended_entities: [{ entity: "name", rank: 1, score: 80, reason_tags: ["short tag"] }],
  keywords: ["keyword"],
  competitors: ["competitor"],
  scenarios: ["scenario"],
  audiences: ["audience"],
  risk_words: ["risk"],
  opportunity_words: ["opportunity"],
  sentiment_score: 0,
  recommendation_score: 50,
  confidence: 0.8,
  semantic_units: [{
    domain: "ENTITY", type: "COMPANY", canonicalLabel: "canonical term", surfaceForm: "observed term",
    description: null, subject: "subject", predicate: "relation", object: "object", value: null, unit: null,
    polarity: "neutral", negated: false, uncertainty: "certain", confidence: 0.8, intensity: null,
    temporal: null, condition: null,
  }],
});

export function buildProbeBatchPrompt(probes: Array<{ id: string; prompt: string }>) {
  return {
    system: `You are a strict JSON executor for brand semantic probes. Return one JSON object with an items array only. Every item must follow this exact shape: ${probeResultExample}`,
    prompt: JSON.stringify({
      task: "请分别处理以下品牌语义探针。每个探针必须独立判断，不要互相影响。只输出一个带 items 数组的 JSON 对象。",
      items: probes.map((probe) => ({ probe_id: probe.id, prompt: probe.prompt })),
      output_schema: "{ items: Array<ProbeResult> }; every item must include the same probe_id from input.",
    }),
  };
}

export function buildProbeSinglePrompt(probe: { id: string; prompt: string }) {
  return {
    system: `You are a strict JSON executor for one brand semantic probe. Return one JSON object only using this exact shape: ${probeResultExample}`,
    prompt: `${probe.prompt}\n\nprobe_id 必须等于：${probe.id}`,
  };
}
