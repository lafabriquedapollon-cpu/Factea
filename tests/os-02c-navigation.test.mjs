import test from 'node:test';
import assert from 'node:assert/strict';
import {osSwitcherAllowed} from '../src/domain/osNavigation.ts';
test('quick switcher limited to audited consultation shells',()=>{
 for(const v of ['launcher','home','history'])assert.equal(osSwitcherAllowed(v),true);
 for(const v of ['memory','settings','editor','import','preview','presentation','revision','revisionHistory','unifiedVersion','treasury','agenda','expenses','management','creditSimulation','assistant','businessSetup','stock','modules','projects','profitability','contracts','unknown',null,undefined])assert.equal(osSwitcherAllowed(v),false);
});
