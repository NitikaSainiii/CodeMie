const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'reports/playwright-html', open: 'never' }]],
});
