// Types for the parts of deploy.mjs that apps/api/test/deployAzure.test.ts imports.
export interface DeployOptions {
  group: string;
  location: string;
  size: string;
  observerLabel: string;
  dashboardLabel: string;
  adminUser: string;
  ref: string;
  dryRun: boolean;
  command: string;
  email: string;
  sshFrom: string;
}
export const DEFAULTS: Readonly<
  Omit<DeployOptions, "dryRun" | "command" | "email" | "sshFrom">
>;
export function parseArgs(argv: readonly string[]): DeployOptions;
export function hostName(label: string, location: string): string;
export function quoteForCmd(arg: string): string;
