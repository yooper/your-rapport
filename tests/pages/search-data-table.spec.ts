import { expect, test } from '../fixtures';

test('searches rapports by case name', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/search.html`);
  const defaultCaseExists = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('YourRapport');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    const hasDefaultCase = await new Promise<boolean>((resolve, reject) => {
      const request = database
        .transaction('caseManagement', 'readonly')
        .objectStore('caseManagement')
        .getAll();
      request.onsuccess = () =>
        resolve(request.result.some((record) => record.name === 'Default'));
      request.onerror = () => reject(request.error);
    });

    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        ['caseManagement', 'rapport'],
        'readwrite'
      );
      transaction.objectStore('caseManagement').put({
        id: 'case-search-test',
        name: 'Searchable Case Name',
        createdBy: 'test',
        createdOn: new Date(),
        tags: [],
        status: 'open',
        priority: 'medium',
      });
      transaction.objectStore('rapport').put({
        uuid: 'rapport-case-search-test',
        title: 'Case search test report',
        url: 'https://example.test/case-search',
        domain: 'example.test',
        text: '',
        screenshot: '',
        createdOn: Date.now(),
        updatedOn: Date.now(),
        createdOnLocalTime: new Date().toLocaleString(),
        hash: 'case-search-test',
        createdBy: 'test',
        updatedBy: 'test',
        length: 0,
        attributes: {},
        selectors: [],
        tags: [],
        caseManagementUuid: 'case-search-test',
        note: null,
        isImportant: false,
        relevance: 'low',
        bulkAutomation: null,
        artifacts: [],
        visibleText: null,
        visibleHtml: null,
      });
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return hasDefaultCase;
  });
  expect(defaultCaseExists).toBe(true);
  await page.reload();

  const search = page.locator('#search-input-field');
  await expect(search).toBeVisible();
  await search.fill('Searchable Case Name');
  await expect(page.getByText('Searchable Case Name')).toBeVisible();
  await expect(page.getByText('Case search test report')).toBeVisible();
});
