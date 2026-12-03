import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir:'./tests',
  use:{
    baseURL:process.env.DRCT_BASE_URL ?? 'http://localhost:8080',
    launchOptions:process.env.DRCT_CHROMIUM ? {executablePath:process.env.DRCT_CHROMIUM} : {},
  },
});
