import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultAssumptions,
  industryAnalysis,
  industryType,
  scenarioValue,
  valuationBase,
} from "../shared/researchModels.js";
import {
  filingEvidence,
  noteExcerpts,
  industryIndicators,
} from "../server/market/filings.js";
import {
  mergeStatements,
  type Diagnosis,
} from "../shared/financialDiagnosis.js";
import { compareBrief } from "../shared/briefReview.js";
import type { SavedBrief } from "../shared/researchBrief.js";
const period = "2025-12-31";
const clock = "2026-03-18";
const diagnosis: Diagnosis = {
  sector: "general",
  industry: "制造业",
  missing: [],
  periods: mergeStatements({
    profitabilityHistory: [
      { date: period, values: { revenue: 100, profit: 12, operatingCost: 60 } },
      {
        date: "2024-12-31",
        values: { revenue: 80, profit: 9, operatingCost: 56 },
      },
    ],
  }),
};
const market = [
  { date: clock, peTtm: 20, pb: 2, pe: 20, marketCap: 250, pcf: null },
];
const base = valuationBase(diagnosis, market, [
  { date: period, disclosed: clock, type: "", values: { book: 90 } },
]);
test("scenario values and implied assumptions use the chosen base, with no equity estimate for a loss", () => {
  const assumptions = defaultAssumptions(base);
  assert.equal(assumptions.method, "pe");
  assert.equal(assumptions.rows[1].multiple, 20);
  const s = { growth: 12, margin: 13, multiple: 20 };
  const pe = scenarioValue(base, "pe", s)!;
  assert.equal(pe.equity!.toFixed(2), "291.20");
  assert.equal(pe.perPoint!.toFixed(2), "22.40");
  assert.equal(
    scenarioValue(base, "pe", {
      ...s,
      growth: pe.impliedGrowth!,
    })!.equity!.toFixed(2),
    "250.00",
  );
  assert.equal(scenarioValue(base, "pe", { ...s, margin: -3 })!.equity, null);
  assert.equal(
    scenarioValue(base, "ps", { ...s, growth: 0, multiple: 2 })!.equity,
    200,
  );
  assert.equal(
    scenarioValue(base, "pb", { ...s, growth: 0, multiple: 2 })!.equity,
    180,
  );
  assert.equal(scenarioValue({ ...base, book: null }, "pb", s), null);
  assert.equal(scenarioValue(base, "pe", { ...s, multiple: 0 }), null);
  assert.equal(
    valuationBase({ ...diagnosis, sector: "financial" }, market, []).method,
    "pb",
  );
});
test("industry-specific fields keep reporting periods separate and preserve genuine zeros", async (t) => {
  const bank = {
    SECUCODE: "600000.SH",
    REPORT_DATE: period,
    NOTICE_DATE: clock,
    ORG_TYPE: "银行",
    CURRENCY: "CNY",
    NONPERLOAN: 0,
    NET_INTEREST_MARGIN: 1.75,
    TOTAL_SHARE: 120,
    BPS: 3,
  };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      result: {
        data: [
          bank,
          { ...bank, SECUCODE: "600001.SH" },
          { ...bank, REPORT_DATE: "2026-06-30", NOTICE_DATE: "2099-01-01" },
        ],
      },
    }),
  );
  const points = await industryIndicators(bank.SECUCODE);
  assert.equal(points.length, 1);
  assert.equal(points[0].values.book, 360);
  const industry = industryAnalysis(
    diagnosis,
    industryType([bank.ORG_TYPE]),
    points,
  );
  assert.equal(industry.current.netInterestMargin, 1.75);
  assert.equal(industry.current.badLoans, 0);
  assert.equal(industry.prior.badLoans, null);
  assert.equal(industryType(["制造业", "半导体设备"]), "chips");
  assert.equal(industryType(["银行"]), "bank");
  assert.equal(industryType(["保险"]), "insurance");
  assert.equal(industryType(["证券"]), "broker");
  assert.equal(
    industryAnalysis(diagnosis, "manufacturing", []).prior.grossMargin,
    30,
  );
});
test("filing downloads recognize full annual and interim report titles and tolerate a missing PDF", async (t) => {
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(url);
    return new Response(null, { status: 404 });
  });
  for (const title of [
    "2025年度报告",
    "2025年年度报告（修订版）",
    "2025年半年度报告",
  ]) {
    const events = ["2025年度报告摘要", "关于2025年度报告的问询函", title].map(
      (title, i) => ({
        id: "AN" + i,
        date: clock,
        title,
      }),
    );
    assert.deepEqual(await filingEvidence("600000.SH", events), []);
    assert.deepEqual(
      urls.filter((url) => url.includes("pdf.dfcfw.com")),
      ["https://pdf.dfcfw.com/pdf/H2_AN2_1.pdf"],
    );
    urls.length = 0;
  }
});
test("filing excerpts preserve PDF page links and skip the contents, inapplicable items and parent-only notes", () => {
  const page = "适用。".repeat(60);
  const item = { title: "年度报告", date: clock, id: "AN01" };
  const pages = [
    "目录 " + page,
    "审计意见 " + page,
    "信用减值损失 " + page,
    "财务报表附注\n收入确认 " + page,
    "合并报表项目注释\n坏账准备 √适用 □不适用 " + page,
    "未决诉讼 □适用 √不适用 " + page,
    "关联交易情况 不适用 " + page,
    "母公司财务报表主要项目注释\n关联交易情况 " + page,
  ];
  const found = noteExcerpts(pages, item, "https://example.org/test.pdf");
  assert.deepEqual(
    found.map((x) => x.topic),
    ["recognition", "credit"],
  );
  assert.equal(found[1].page, 5);
  assert.equal(found[1].url, "https://example.org/test.pdf#page=5");
  assert.deepEqual(noteExcerpts(["", ""], item, ""), []);
});
test("a revision compares pinned metrics and retains the prior thesis without touching its inputs", () => {
  const old = {
    version: 3,
    period: "2024-12-31",
    created: clock,
    sources: diagnosis.periods.slice(1),
    sections: [{ chapter: "summary", text: "earlier" }],
    sector: "general",
    context: { valuations: [] },
  } as unknown as SavedBrief;
  const review = compareBrief(old, diagnosis, []);
  assert.equal(review.previous.values.revenue, 80);
  assert.equal(review.current.values.revenue, 100);
  assert.equal(review.summary, "earlier");
  assert.equal(review.due, "2025-03-31");
});

test("disclosure claims need references to both available types of primary text", async () => {
  const { parseBrief } = await import("../server/ai/researchBrief.js");
  const evidence = ["cumulative", "filingExcerpt", "announcementBody"].map(
    (source) => ({
      source,
      date: period,
      id: source,
    }),
  );
  const sections = ["summary", "financial", "risks", "tracking"].map(
    (chapter) => ({
      chapter,
      text: "summary",
      refs: [chapter === "risks" ? "filingExcerpt" : "cumulative"],
    }),
  );
  const read = (refs: string[]) =>
    parseBrief(
      JSON.stringify({
        conclusion: "monitor",
        sections,
        findings: refs.map((ref) => ({
          ref,
          impact: "potential impact",
          verify: "further checks",
        })),
      }),
      "statements",
      evidence,
    );
  assert.throws(() => read(["filingExcerpt"]));
  assert.throws(() => read(["filingExcerpt", "cumulative"]));
  assert.equal(read(["filingExcerpt", "announcementBody"]).findings?.length, 2);
});
