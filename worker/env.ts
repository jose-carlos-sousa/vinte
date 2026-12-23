export interface Env {
  DB: D1Database;
  APP_ENV?: string;
  APP_ORIGIN?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  BATTLE_ROOM: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
}
