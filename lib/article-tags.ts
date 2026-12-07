export type TaggableArticle = {
  source: string;
  title: string;
  summary: string;
  category?: string;
  companies?: readonly string[];
};

type TagRule = readonly [pattern: RegExp, tag: string];

const entityRules: TagRule[] = [
  [/SK\s*hynix/i, "SKhynix"],
  [/Horizon Robotics|Horizon Journey/i, "HorizonRobotics"],
  [/Hugging Face/i, "HuggingFace"],
  [/Pollen Robotics/i, "PollenRobotics"],
  [/Pragmatic Semiconductor/i, "Pragmatic"],
  [/Wuhan Xinxin/i, "WuhanXinxin"],
  [/Alibaba(?: Cloud)?/i, "Alibaba"],
  [/Amazon/i, "Amazon"],
  [/\bAWS\b/i, "AWS"],
  [/Microsoft/i, "Microsoft"],
  [/ByteDance/i, "ByteDance"],
  [/NVIDIA/i, "NVIDIA"],
  [/Samsung/i, "Samsung"],
  [/Kioxia/i, "Kioxia"],
  [/Sandisk/i, "Sandisk"],
  [/Micron/i, "Micron"],
  [/Marvell/i, "Marvell"],
  [/Anthropic/i, "Anthropic"],
  [/OpenAI/i, "OpenAI"],
  [/Oracle/i, "Oracle"],
  [/DeepSeek/i, "DeepSeek"],
  [/Moonshot|\bKimi\b/i, "MoonshotAI"],
  [/Zhipu|Z\.AI|\bGLM(?:-|\b)/i, "ZhipuAI"],
  [/Gemini/i, "Gemini"],
  [/Google/i, "Google"],
  [/Apple/i, "Apple"],
  [/Meta/i, "Meta"],
  [/Tencent/i, "Tencent"],
  [/Huawei/i, "Huawei"],
  [/MediaTek/i, "MediaTek"],
  [/\bIntel\b/i, "Intel"],
  [/TSMC/i, "TSMC"],
  [/ASML/i, "ASML"],
  [/CXMT/i, "CXMT"],
  [/YMTC/i, "YMTC"],
  [/Tesla/i, "Tesla"],
  [/Waymo/i, "Waymo"],
  [/Zoox/i, "Zoox"],
  [/XPeng/i, "XPeng"],
  [/Li Auto/i, "LiAuto"],
  [/Cerebras/i, "Cerebras"],
  [/SpaceX/i, "SpaceX"],
  [/Synopsys/i, "Synopsys"],
  [/Cadence/i, "Cadence"],
  [/ChipAgents/i, "ChipAgents"],
  [/Powertech/i, "Powertech"],
  [/InnoScience/i, "InnoScience"],
  [/OXMIQ/i, "OXMIQ"],
  [/MatX/i, "MatX"],
  [/Muxi/i, "Muxi"],
  [/Deruiling/i, "Deruiling"],
  [/Zebra/i, "Zebra"],
  [/Fervo/i, "Fervo"],
  [/Qualcomm/i, "Qualcomm"],
  [/Verizon/i, "Verizon"],
  [/Corning/i, "Corning"],
  [/Cognition AI/i, "CognitionAI"],
  [/Unitree(?: Robotics)?/i, "UnitreeRobotics"],
  [/\bArm\b/i, "Arm"],
  [/\bNXP\b/i, "NXP"],
  [/\bQNX\b/i, "QNX"],
  [/Siemens/i, "Siemens"],
  [/Broadcom/i, "Broadcom"],
  [/\bDell\b/i, "Dell"],
  [/Vertiv/i, "Vertiv"],
  [/Snowflake/i, "Snowflake"],
  [/Nscale/i, "Nscale"],
  [/Enflame/i, "Enflame"],
  [/\bUber\b/i, "Uber"],
  [/Wayve/i, "Wayve"],
  [/Crusoe/i, "Crusoe"],
  [/Figure AI|\bFigure\b/i, "FigureAI"],
  [/PlusAI|Plus AI/i, "PlusAI"],
  [/Foxconn/i, "Foxconn"],
  [/Wistron/i, "Wistron"],
  [/Kakao/i, "Kakao"],
  [/Hyundai Wia/i, "HyundaiWia"],
  [/RideFlux/i, "RideFlux"],
  [/Tata Daewoo/i, "TataDaewoo"],
  [/Infineon/i, "Infineon"],
  [/ASPEED/i, "ASPEED"],
  [/d-Matrix/i, "dMatrix"],
  [/Astera Labs/i, "AsteraLabs"],
  [/Positron(?: AI)?/i, "PositronAI"],
  [/Fluidstack/i, "Fluidstack"],
  [/Cambricon/i, "Cambricon"],
  [/MetaX/i, "MetaX"],
  [/Iluvatar CoreX/i, "IluvatarCoreX"],
];

const publisherOnlyTags = new Set([
  "Reuters",
  "TomsHardware",
  "TechInsights",
  "SemiAnalysis",
  "TrendForce",
  "Inspectrum",
  "Gartner",
  "Omdia",
  "IDC",
  "UBS",
  "SMBC",
]);

const topicRules: TagRule[] = [
  [/\bHBF\b|zHBF/i, "HBF"],
  [/zNAND|\bNAND\b|3D Flash|Flash Memory|\beSSD\b|\bSSD\b/i, "NAND·SSD"],
  [/\bHBM(?:3E|4E|4)?\b|NVHBM|XHBM|zHBM/i, "HBM"],
  [/\bDRAM\b|LPDDR(?:5X|6)?/i, "DRAM"],
  [/Packaging|CoWoS|SoIC|EMIB|Base Die/i, "첨단패키징"],
  [/Custom (?:AI )?Chip|Custom Silicon|Custom XPU/i, "CustomSilicon"],
  [/GPU|Vera Rubin|Blackwell|Jetson/i, "GPU"],
  [/ASIC|DSA|TPU|NPU|AI Chip|AI 가속/i, "AI반도체"],
  [/Data Center|데이터센터|Server|Rack-scale/i, "AI인프라"],
  [/Memory|메모리|메모리비용/i, "Memory"],
  [/Storage|스토리지|File System|GCSFS|Lakehouse/i, "Storage"],
  [/KV Cache|Context Memory|Long-term Memory/i, "KVCache"],
  [/Inference|추론|Token|tok\/s/i, "AI추론"],
  [/Training|학습|재학습/i, "AI학습"],
  [/Agentic|AI Agent|Agent |AgentX/i, "AIAgent"],
  [/Robotaxi|FSD|ADAS|자율주행/i, "자율주행"],
  [/Physical AI|Robot|로봇/i, "PhysicalAI"],
  [/Automotive|차량|차종|OEM/i, "Automotive"],
  [/Interconnect|NVLink|Ethernet|Network|Switch/i, "Interconnect"],
  [/Bandwidth|대역폭/i, "Bandwidth"],
  [/Capacity|용량|Bit Growth|생산능력/i, "Capacity"],
  [/Power|전력|HVDC|GaN|Grid-to-Core|지열/i, "전력인프라"],
  [/EUV|2nm|4nm|5nm|12-inch|미세화|Foundry/i, "반도체공정"],
  [/Supply|공급망|조달|생산 Line|Fab|증설/i, "공급망"],
  [/BOM|가격|비용|Cost|지출/i, "시장경제성"],
  [/China|중국|Wuhan|Shanghai/i, "ChinaTech"],
  [/Cloud|IaaS|SageMaker|Cloud Run/i, "Cloud"],
  [/AI|인공지능/i, "AI"],
];

const categoryTags: Record<string, string[]> = {
  "AI Model / Agent": ["AI", "AIAgent", "Software"],
  "GPU / ASIC / Compute": ["AI반도체", "Compute", "AI인프라"],
  "DC / Network / Power": ["AI인프라", "DataCenter", "전력인프라"],
  "Data Center / Network / Power": ["AI인프라", "DataCenter", "전력인프라"],
  "Memory / HBM / DRAM": ["Memory", "HBM", "DRAM"],
  "Storage / NAND / SSD": ["Storage", "NAND·SSD", "AI인프라"],
  "China AI / Industry": ["ChinaTech", "AI반도체", "공급망"],
  "Physical AI / Automotive": ["PhysicalAI", "Automotive", "EdgeAI"],
};

const fallbackTags = ["AI", "Memory", "Storage", "기술동향", "산업전략"];

export function getArticleTags(article: TaggableArticle, limit = 5) {
  const titleText = article.title;
  const bodyText = article.summary;
  const topicText = [titleText, bodyText, article.category ?? ""].join(" ");
  const tags: string[] = [];

  const addTag = (tag: string) => {
    if (
      tags.length < limit
      && !publisherOnlyTags.has(tag)
      && !tags.includes(tag)
    ) tags.push(tag);
  };

  for (const company of article.companies ?? []) {
    const matchedRule = entityRules.find(([pattern]) => pattern.test(company));
    addTag(matchedRule?.[1] ?? company.replace(/[^\p{L}\p{N}·]/gu, ""));
  }

  // Companies named in the headline are mandatory and take priority over topics.
  for (const [pattern, tag] of entityRules) {
    if (pattern.test(titleText)) addTag(tag);
  }

  // Then add companies explicitly discussed in the body. The publisher field is
  // intentionally excluded so a wire service or research source never becomes a tag.
  for (const [pattern, tag] of entityRules) {
    if (pattern.test(bodyText)) addTag(tag);
  }

  for (const [pattern, tag] of topicRules) {
    if (pattern.test(topicText)) addTag(tag);
    if (tags.length === limit) break;
  }

  for (const tag of categoryTags[article.category ?? ""] ?? []) addTag(tag);
  for (const tag of fallbackTags) addTag(tag);

  return tags.slice(0, limit);
}
