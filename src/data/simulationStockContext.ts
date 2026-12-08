// R21: read actual stock context without treating simulation assumptions as physical evidence.
import {record,description,fail} from '../domain/smartCalculator/inputs.ts';
import {projectValidatedSimulation} from '../domain/smartCalculator/transferPlan.ts';
import {stockBalances} from '../domain/stock.ts';
import {classificationOf} from '../domain/businessProfile.ts';
import {parseBusinessState,stockValueReport,type StockValueWorkspace} from './businessState.ts';
import {recordSnapshot} from './reviewedRecord.ts';

export function planStockContext(registry:unknown,id:unknown,revision:unknown,input:unknown,workspace:StockValueWorkspace){
 const p=projectValidatedSimulation(registry,id,revision),q=record(input,['articleId','sourceLine']),articleId=description(q.articleId);
 if(p.kind!=='IMPORT_DISTRIBUTION'||q.sourceLine!=='LOT'||p.lines.length!==1)return fail('SC_TRANSFER_STOCK_SCOPE');
 const line=p.lines[0],items=workspace.catalog.filter(c=>c.id===articleId),item=items[0],s=parseBusinessState(workspace.state,workspace.catalog);
 if(items.length!==1||item.unit!==line.unit)return fail('SC_TRANSFER_STOCK_MAPPING');
 if(!s.profile.stockEnabled||classificationOf(s.profile,articleId)!=='PRODUCT_TRACKED')return fail('SC_TRANSFER_STOCK_DISABLED');
 const balance=stockBalances(s.stock).find(x=>x.articleId===articleId);
 const actual=s.valuation?stockValueReport({state:s,catalog:workspace.catalog}).items.find(x=>x.articleId===articleId):undefined;
 if(balance&&s.valuation&&(!actual||actual.quantityMilli!==balance.quantityMilli||actual.unit!==balance.unit))return fail('SC_TRANSFER_STOCK_INCONSISTENT');
 const context={schema:1,kind:'STOCK_CONTEXT_ONLY',source:p.source,sourceLine:'LOT',item:{...item},
  planned:{quantity:line.quantity,unit:line.unit,economicCostMinor:p.totals.costMinor,certainty:'ESTIMATED'},
  actual:{quantityMilli:balance?.quantityMilli??null,quantityStatus:balance?'RECORDED':'NO_HISTORY',valueCents:actual?.valueCents??null,
   valuationStatus:!balance?'NO_HISTORY':!s.valuation?'NOT_ACTIVATED':actual?.certainty??'UNKNOWN',lastDate:balance?.lastDate??null},
  revisions:{profile:s.profile.revision,stock:s.stock.revision,valuation:s.valuation?.register.revision??null},
  scope:'ECONOMIC_SIMULATION_AND_OPERATIONAL_VALUATION_NOT_EQUIVALENT',stock:'UNCHANGED',valuation:'UNCHANGED',execution:'DISABLED',physicalEvidence:'REQUIRED_SEPARATELY'} as const;
 return context;
}
export function confirmStockContext(registry:unknown,id:unknown,revision:unknown,request:unknown,reviewed:unknown,acknowledged:unknown,workspace:StockValueWorkspace){
 if(acknowledged!==true)return fail('SC_TRANSFER_REVIEW');
 const expected=planStockContext(registry,id,revision,request,workspace);
 if(recordSnapshot(expected)!==recordSnapshot(reviewed))return fail('SC_TRANSFER_STALE');
 return expected;
}
