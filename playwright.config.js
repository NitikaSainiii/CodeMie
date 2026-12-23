'use strict';

const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  reporter: [['list'], ['html', { outputFolder: 'reports/playwright-html', open: 'never' }]],
});
