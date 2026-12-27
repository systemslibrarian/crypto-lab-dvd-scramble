import {expect,test} from '@playwright/test';
import {boot,scan,watchPageErrors,expectBaselineNotStale,reportCollected} from './gate';
for(const width of [1280,320])test(`production page: reachable states pass WCAG A/AA at ${width}px`,async({page})=>{
 test.setTimeout(900000);const errors=watchPageErrors(page);await page.setViewportSize({width,height:900});await boot(page);await scan(page,'arrival');
 await page.locator('#clock').click();await scan(page,'clocked byte');
 await page.locator('#break-button').click();await expect(page.locator('#break-button')).toBeEnabled();await scan(page,'recovery or public ambiguity');
 await page.locator('#known-count').fill('3');await scan(page,'retired inputs');await page.locator('#break-button').click();await expect(page.locator('#break-button')).toBeEnabled();await scan(page,'three-byte ambiguity');
 await page.getByText('Supply public bytes by hand',{exact:true}).click();await page.locator('#manual-bytes').fill('00 00');await page.locator('#break-button').click();await scan(page,'short input refused');
 await page.locator('#manual-bytes').fill('00 00 00 00 00 00 00 00');await page.locator('#break-button').click();await expect(page.locator('#break-button')).toBeEnabled();await scan(page,'zero survivors');
 await page.evaluate(()=>{document.getElementById('break-button')!.click();document.getElementById('cancel')!.click()});await scan(page,'cancelled search');
 await page.locator('#profile').click();await expect(page.locator('#profile')).toBeEnabled({timeout:30000});await scan(page,'survivor histogram');
 await page.getByText('Sources and related labs',{exact:true}).click();await scan(page,'sources open');
 // The Challenge panel: every folded part open, once with a finished batch of games and once
 // with a run that was stopped. Neither program prints, so the shared output box stays away and
 // the landmark-unique rule has nothing to report.
 for(const summary of await page.locator('#challenge summary:visible').all())await summary.click();
 await page.locator('#student-load-worked').click();await page.locator('#student-run').click();
 await expect(page.locator('#student-state')).toHaveAttribute('data-state','complete',{timeout:300000});
 await expect(page.locator('#student-wins')).toHaveText('10');await scan(page,'challenge result');
 await page.locator('#student-code').fill('def recover(oracle) -> bytes:\n    raise RuntimeError("stopped on purpose")\n');
 await page.locator('#student-run').click();
 await expect(page.locator('#student-state')).toHaveAttribute('data-state','error',{timeout:300000});
 await scan(page,'challenge stopped');await page.locator('.cl-skip-link').focus();await scan(page,'focused skip link');expect(errors).toEqual([]);expectBaselineNotStale();reportCollected();
});
