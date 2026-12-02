import type {MarkRange} from "./richText.ts";
export const DOCUMENT_TYPES = ['DEVIS','FACTURE','BL','BC'] as const;
export type LegacyDocumentType = typeof DOCUMENT_TYPES[number];
/** Legacy wire-format registry stays four; UI and current storage support all five types. */
export const ALL_DOCUMENT_TYPES = [...DOCUMENT_TYPES,'PROFORMA'] as const;
export type DocumentType = typeof ALL_DOCUMENT_TYPES[number];
export type ProformaAdvance={kind:'FIXED';value:number}|{kind:'PERCENT';value:number}; // cents / basis points
export interface ProformaTerms {remark?:string;delay?:string;validity?:string;advance?:ProformaAdvance}
export type Status = 'DRAFT'|'FINALIZED'|'PAID'|'CANCELLED';
export type PaymentMethod = 'UNSPECIFIED'|'BANK_TRANSFER'|'CASH'|'CHECK'|'CARD'|'OTHER';
export interface FinancialLine { quantity:number; unitPriceHT:number; vatRate:number; discountPercent:number }
export interface Line extends FinancialLine { id:string; designation:string; unit:string; designationMarks?:MarkRange[] }
export interface Payment { id:string; amount:number; date:string; method:PaymentMethod; note:string; createdAt:string }
export interface CommercialDocument {
 issuerSnapshot?:IssuerSnapshot;
 proformaTerms?:ProformaTerms;
 id:string; type:DocumentType; number:string; date:string; showDateOnPdf:boolean; client:string; clientId:string; clientAddress:string; clientIce:string; clientIfNumber:string; object:string; objectMarks?:MarkRange[]; blShowPrices:boolean; globalDiscountPercent:number; dueDate:string; paymentMethod:PaymentMethod; payments:Payment[]; status:Status; finalizedAt:string; paidAt:string; cancelledAt:string; sourceDocumentId:string; lines:Line[]; createdAt:string; updatedAt:string;
}
export interface Company {
 name:string; brand:string; address:string; cityLabel:string; phone:string; fax:string; email:string; ice:string; ifNumber:string; rc:string; patente:string; cnss:string; bankName:string; rib:string; legalLine:string; defaultVatRate:number; logoDataUrl:string; managerSignatureDataUrl:string; stampOriginalDataUrl:string; stampDataUrl:string; stampEnabled:boolean; stampRemoveBackground:boolean; stampThreshold:number; shareSignatory:string; shareMessageTemplates:Partial<Record<DocumentType,string>>; pdfTemplate:'premium'|'original'; onboardingCompleted:boolean; numberingPrefixes:Record<LegacyDocumentType,string>&Partial<Record<'PROFORMA',string>>; numberingBaseline:{year:number;lastUsed:Record<LegacyDocumentType,number>&Partial<Record<'PROFORMA',number>>};
}
export type IssuerIdentity=Pick<Company,'name'|'brand'|'address'|'cityLabel'|'phone'|'fax'|'email'|'ice'|'ifNumber'|'rc'|'patente'|'cnss'|'bankName'|'rib'|'legalLine'|'logoDataUrl'|'managerSignatureDataUrl'|'stampDataUrl'|'stampEnabled'>;
export interface IssuerSnapshot{version:1;identity:IssuerIdentity}
export interface Client { id:string;name:string;company:string;address:string;ice:string;ifNumber:string;phone:string;email:string;usageCount:number;createdAt:string;updatedAt:string }
export interface CatalogItem { id:string;designation:string;unit:string;lastUnitPriceHT:number;vatRate:number;usageCount:number;createdAt:string;updatedAt:string }
export interface Counter { key:string;last:number }

