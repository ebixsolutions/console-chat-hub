import type {GroundingEvidenceItem} from "./grounding-evidence.ts";

export const recordPriceInstruction =
  "For one-off listings, attribute each amount to its source field. Use the customer's language and the structure 'The record for <subject> lists <amount> (<field role>)'. Put the amount before its role. A record describes what was listed, never what the customer will pay. Preserve the distinct role of every amount. Do not claim a live quote or write any validity disclaimer. The server handles validity separately. Distinguish selling, reference and separate service amounts. Mention inclusions or exclusions only if explicit. Never infer currency, calculate rates or substitute an annual plan's monthly equivalent for monthly billing. For recurring prices quote only the applicable sentence or rate row, one per line. Copy the plan name, active period label, currency, amount and per-period unit exactly. Omit alternative column headings, never payment conditions. Keep annual billing and monthly-equivalent qualifications together. If a period is unclear, omit that amount.";

type Period = "monthly" | "annual" | "annual_equivalent" | "ambiguous" | "none";
// Billing syntax only. Never classify or remove a model-written caveat.
export function billingPeriod(text: string): Period {
  const monthly = /\bmonthly\b|(?:per\s+|\/\s*|a\s+)(?:months?|mo)\b|月[繳缴費费付額额均払]|每月|每個月|每个月|\/\s*月|월납|매월/iu.test(text);
  const annual = /\b(?:annual(?:ly)?|yearly)\b|(?:per\s+|\/\s*|a\s+)(?:years?|yr)\b|年[繳缴費费付額额払]|每年|\/\s*年|연납|매년/iu.test(text);
  const equivalent = /\bequivalent\b|折合|等效|等值|攤分|摊分|月均|換算|换算|환산/iu.test(text);
  if (equivalent) return monthly && annual ? "annual_equivalent" : "ambiguous";
  return monthly && annual ? "ambiguous" : monthly ? "monthly" : annual ? "annual" : "none";
}

// Compare only against cited passages. Never join a plan in one passage to
// a price in another. A complete sentence is usable even in a flattened FAQ.
const fragments = (s: string) => s.split(/[。！？!?；;\n]|\.(?=\s|$)/u)
  .map(x => x.trim()).filter(Boolean);
const singleAmount = (s: string) => (s.match(/\p{N}+(?:[.,]\p{N}+)*/gu) ?? []).length === 1;
// A semantic projection may omit the price facet. Only recover a blank
// facet when the question has a cycle and evidence actually gives a rate.
export function rateContext(question:string, items:readonly GroundingEvidenceItem[]):boolean {
  return billingPeriod(question) !== "none" && items.some(item =>
    /\d\s*(?:元|円|원)?\s*(?:\/\s*(?:月|年|months?\b|years?\b|mo\b|yr\b)|per\s+(?:month|year)\b)/iu.test(item.content));
}

const cadence = /(?:\/\s*(?:月|年|months?\b|years?\b|mo\b|yr\b)|per\s+(?:month|year)\b)$/iu;

// An alternative column must be a whole period label. A period embedded
// in a payment obligation must never be discarded as a column heading.
const optionLabel = /^(?:每(?:個|个)?月|每年|[月年][繳缴付費费額额払]|monthly|annual(?:ly)?|yearly|월납|매월|연납|매년)(?:優惠|优惠)?$/iu;
const terms = /契約|契约|合約|合约|合同|綁約|绑约|結算|结算|繳|缴|付款|預付|预付|限定|全年|bill(?:ed|ing)?|pay(?:able|ment)?|contract|commitment/iu;
const cellBoundary = /[|｜•▪・·]|\s+[-–—]\s+|#{2,}/u;
function endsRate(end: string): boolean {
  if (!end.trim()) return true;
  // A link's label is visible text. Never inspect a URL for billing terms.
  const link = end.match(/^\s*\[([^\]]*)\]/u);
  const cells = end.split(cellBoundary, 2);
  if (!link && (cells.length < 2 || cells[0].trim())) return false;
  const next = (link?.[1] ?? cells[1]).trim();
  return next.length > 0 && billingPeriod(next) === "none" && !terms.test(next);
}

// A flattened table can interleave billing options and amounts. Accept only
// a verbatim row with its own explicit rate unit. A second column heading
// can be skipped only between two period labels, never a payment condition.
function tableRate(row: string, source: string, role: Period): boolean {
  if (!cadence.test(row) || billingPeriod(row.match(cadence)![0]) !== role) return false;
  const fields = row.match(/^(.{1,96}?)\s+(\S+)\s+([^\d|｜]{0,28}\d[\d,.]*[^\d|｜]{0,18})$/u);
  if (!fields || billingPeriod(fields[2]) !== role || billingPeriod(fields[1]) !== "none") return false;
  const prefix = fields[1]+" "+fields[2];
  for (let i = source.indexOf(prefix); i >= 0; i = source.indexOf(prefix,i+1)) {
    if (i && !/[\s|｜:：]/u.test(source[i-1])) continue;
    const rest = source.slice(i+prefix.length);
    const divider = rest.match(/^\s*[|｜]\s*([^\s|｜\d]{1,16})\s+/u);
    const other = divider ? billingPeriod(divider[1]) : "none";
    if (divider && (other !== (role === "monthly" ? "annual" : "monthly") ||
        !optionLabel.test(divider[1]))) continue;
    const tail = rest.slice(divider?.[0].length ?? 0).trimStart();
    if (!tail.startsWith(fields[3])) continue;
    const end = tail.slice(fields[3].length);
    // Stop at a real cell boundary. Do not truncate an inline qualification.
    if (!endsRate(end)) continue;
    const before = source.slice(0,i).trimEnd().split(cellBoundary).pop() ?? "";
    // A repeated column pair above the first row starts a table, provided
    // the row repeats the active label and the adjacent option heading.
    if (terms.test(before) && billingPeriod(before) === "none") continue;
    if (billingPeriod(before) !== "none") {
      const columns = before.trim().split(/\s+/u).slice(-2);
      if (!divider || columns.length !== 2 || columns[0] !== fields[2] ||
          billingPeriod(columns[1]) !== other || !divider[1].startsWith(columns[1])) continue;
    }
    return true;
  }
  return false;
}

export function billingSupported(answer: string, used: readonly string[]): boolean {
  if (!/\p{N}/u.test(answer)) return true;
  if ([answer,...used].every(s => billingPeriod(s) === "none")) return true;
  const parts = used.map(fragments);
  return fragments(answer).every(row => {
    const role = billingPeriod(row);
    if (role === "none" || role === "ambiguous") return false;
    return parts.some(records => records.some((record,i) => {
      const previous = records[i-1];
      if (previous && !/\p{N}/u.test(previous) && billingPeriod(previous) !== "none" &&
          billingPeriod(previous) !== role) return false;
      const following = records[i+1];
      if (following && !/\p{N}/u.test(following) && billingPeriod(following) !== "none" &&
          billingPeriod(following) !== role) return false;
      if (record === row) return true;
      // Multiple figures (for example a rate with an explicit introductory
      // duration) are allowed only as the exact complete source fragment,
      // above. Never extract a shorter rate from such a fragment.
      return singleAmount(row) && role !== "annual_equivalent" && tableRate(row,record,role);
    }));
  });
}

export function priceNotice(items: readonly GroundingEvidenceItem[], language: string): string {
  if (!items.length) return "";
  // Even a current KB record does not prove an executable quotation.
  const current = items.every(item => item.source_authority.currentness === "current");
  if (language === "en") return current
    ? "These are recorded amounts only. Please confirm the payable amount with the merchant."
    : "The validity of this record is unconfirmed. Please confirm the payable amount with the merchant.";
  if (language === "zh-CN") return current
    ? "以上仅为资料记录，实际应付金额由商家核实。"
    : "资料有效性尚未核实，实际应付金额由商家核实。";
  if (language === "yue-Hant") return current
    ? "以上只係資料記錄，實際要付嘅金額由商戶核實。"
    : "資料嘅有效性仲未核實，實際要付嘅金額由商戶核實。";
  return current ? "以上僅為資料記錄，實際應付金額由商戶核實。"
    : "資料有效性尚未核實，實際應付金額由商戶核實。";
}
