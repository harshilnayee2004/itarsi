import assert from "node:assert/strict";
import test from "node:test";
import { ENABLE_EQUIPMENT_CATALOG_PAGE } from "@/lib/features";

test("ENABLE_EQUIPMENT_CATALOG_PAGE is disabled by default", () => {
  if (process.env.NEXT_PUBLIC_ENABLE_EQUIPMENT_CATALOG_PAGE !== "true") {
    assert.equal(ENABLE_EQUIPMENT_CATALOG_PAGE, false);
  }
});
