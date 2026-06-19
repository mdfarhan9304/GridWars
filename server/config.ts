import "dotenv/config";

export const CONFIG = {
  PORT: Number(process.env.PORT ?? 8080),
  WIDTH: Number(process.env.GRID_WIDTH ?? 50),
  HEIGHT: Number(process.env.GRID_HEIGHT ?? 50),
  COOLDOWN_MS: Number(process.env.COOLDOWN_MS ?? 2000),
  IS_PROD: process.env.NODE_ENV === "production",
};
