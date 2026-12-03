import { env as cfEnv } from "cloudflare:workers";

type WorkerBindings = {
  DB?: D1Database;
  PARS_ADMIN_USER_ID?: string;
  PARS_OWNER_BOOTSTRAP_EMAIL?: string;
};

export const env = {
  get DB(): D1Database {
    return (cfEnv as WorkerBindings).DB as D1Database;
  },
  get PARS_ADMIN_USER_ID(): string {
    return (cfEnv as WorkerBindings).PARS_ADMIN_USER_ID || "local-admin";
  },
  get PARS_OWNER_BOOTSTRAP_EMAIL(): string | undefined {
    return (cfEnv as WorkerBindings).PARS_OWNER_BOOTSTRAP_EMAIL;
  },
};
