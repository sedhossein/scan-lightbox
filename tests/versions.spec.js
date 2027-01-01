import {test, expect} from '@playwright/test';
import {readFileSync} from 'fs';

const read = (path) => readFileSync(path, 'utf8');
const exact = /^\d+\.\d+\.\d+$/;

test('every package has an exact version', () => {
  const {dependencies, devDependencies} = JSON.parse(read('package.json'));
  const loose = Object.entries({...dependencies, ...devDependencies})
    .filter(([, version]) => !exact.test(version));
  expect(loose).toEqual([]);
});

test('the workflow has exact versions', () => {
  const workflow = read('.github/workflows/deploy.yml');
  expect(workflow).not.toContain('latest');
  for (const [, version] of workflow.matchAll(/uses: .+@(.+)/g)) {
    expect(version).toMatch(/^v\d+\.\d+\.\d+$/);
  }
});
