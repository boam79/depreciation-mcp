/**
 * stdio MCP 연결 스모크 테스트: initialize → listTools → 모든 도구 호출
 * 사용: 프로젝트 루트에서 pnpm build && pnpm smoke
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(root, "dist", "index.js");
const client = new Client({ name: "depreciation-smoke", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [entry],
  cwd: root,
  // A UTC date parsed with local getters shifts back a day in this timezone.
  env: { TZ: "America/Los_Angeles" },
  stderr: "pipe",
});

transport.stderr?.on("data", (chunk) => process.stderr.write(`[server stderr] ${chunk}`));

async function call(name, args, isError = false) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(Boolean(result.isError), isError, `${name}: ${JSON.stringify(result.content)}`);
  const text = result.content.find((item) => item.type === "text")?.text;
  assert.ok(text, `${name}: JSON text result missing`);
  const parsed = JSON.parse(text);
  assert.equal(typeof parsed.disclaimer, "string");
  return parsed;
}

const asset = {
  asset_name: "스모크 테스트 자산",
  asset_type: "medical_device",
  industry_code: "Q86",
  cost: 1_200_000,
  acquired_date: "2026-01-01",
  method: "straight",
  useful_life_years: 5,
};

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    "calc_bulk_depreciation",
    "calc_depreciation_schedule",
    "calc_tax_adjustment",
    "compare_industry_life",
    "get_useful_life",
    "list_asset_categories",
  ]);

  const life = await call("get_useful_life", { asset_type: "medical_device", industry_code: "Q86" });
  assert.ok(life.standard_life > 0);

  const schedule = await call("calc_depreciation_schedule", asset);
  assert.equal(schedule.annual_schedule[0]?.year, 2026);
  assert.equal(schedule.annual_schedule[0]?.depreciation, 240_000);

  const invalid = await call("calc_depreciation_schedule", { ...asset, acquired_date: "2026-02-29" }, true);
  assert.match(invalid.error, /acquired_date 형식 오류/);

  const bulk = await call("calc_bulk_depreciation", { assets: [asset], fiscal_year: 2026 });
  assert.equal(bulk.total_assets, 1);
  assert.equal(bulk.total_book_depreciation, 240_000);

  const adjustment = await call("calc_tax_adjustment", { book_depreciation: 60, tax_limit: 40 });
  assert.equal(adjustment.tax_denial_amount, 20);

  const categories = await call("list_asset_categories", { industry_code: "Q86", asset_filter: "medical" });
  assert.ok(categories.categories.length > 0);

  const comparison = await call("compare_industry_life", {
    asset_type: "medical_device",
    cost: 1_200_000,
    industry_codes: ["Q86", "J62"],
    method: "straight",
  });
  assert.equal(comparison.comparison.length, 2);
  for (const row of comparison.comparison) {
    assert.ok(Math.abs(row.annual_depreciation_yr1 - asset.cost / row.useful_life) < 1e-6);
  }

  console.log("OK: MCP 초기화, 6개 도구 등록·호출, 잘못된 취득일 거절 확인");
} catch (error) {
  console.error("FAIL:", error);
  process.exitCode = 1;
} finally {
  await client.close();
}
