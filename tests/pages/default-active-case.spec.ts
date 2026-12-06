import { expect, test } from '../fixtures';

test('migrates an unset active case to the default case', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/sidePanel.html`);
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      configuration: JSON.stringify({ activeCaseManagementUuid: null }),
    });
  });
  await page.reload();

  const activeCaseSelect = page.getByRole('combobox', {
    name: 'Active case management',
  });
  await expect(activeCaseSelect).toContainText('Default');

  await activeCaseSelect.click();
  await page.getByRole('option', { name: 'No active case' }).click();
  await expect(activeCaseSelect).not.toContainText('Default');

  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Active case management' })
  ).not.toContainText('Default');
});
