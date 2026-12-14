import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "observer",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
