import assert from 'node:assert/strict';import {bindDesignations as bind} from './designation.mjs';
const one={rowCount:1,references:['123456789012'],descriptions:['Panneau extérieur','Série ABC']};
assert.deepEqual(bind(one),{status:'REVIEW_CANDIDATE',rows:[{reference:'123456789012',descriptionLines:['Panneau extérieur','Série ABC']}]});
const many={rowCount:3,references:['012345678901','012345678901','987654321098'],descriptions:['Étagère A','Étagère B','Main d’œuvre']};
assert.equal(bind(many).rows.length,3);assert.equal(bind(many).rows[2].descriptionLines[0],'Main d’œuvre');
for(const bad of [{...many,references:many.references.slice(1)},{...many,descriptions:[...many.descriptions,'ligne en plus']},{...many,descriptions:many.descriptions.slice(1)},{...one,references:['12345678901']},{...one,descriptions:[]},{...one,descriptions:['12,00']},{...one,descriptions:['abc\nxyz']},{...one,rowCount:0},{...one,descriptions:['A','B','C','D']}])assert.equal(bind(bad).status,'REVIEW_REQUIRED');
console.log('P360_DESIGNATION_UNIT 12/12');
