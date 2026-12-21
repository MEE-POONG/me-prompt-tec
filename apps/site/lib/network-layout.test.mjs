import assert from "node:assert/strict";
import { test } from "node:test";
import { networkColumns } from "./network-layout.mjs";

const node = (id) => ({ id });
const edge = (source_id, target_id) => ({ source_id, target_id });

test("the system diagram groups entry points, API and database in flow order", () => {
  const nodes = ["website", "admin", "api", "database"].map(node);
  const edges = [edge("website", "api"), edge("admin", "api"), edge("api", "database")];
  assert.deepEqual(networkColumns(nodes, edges).map((column) => column.map(({ id }) => id)), [
    ["website", "admin"], ["api"], ["database"],
  ]);
});

test("cyclic relationships remain available in the compact diagram", () => {
  const nodes = ["api", "worker"].map(node);
  assert.deepEqual(networkColumns(nodes, [edge("api", "worker"), edge("worker", "api")]), [nodes]);
});
