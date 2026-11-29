/** Plain text remains canonical; formatting is an optional, non-HTML overlay. */
export type MarkKind='bold'|'italic'|'underline';
export interface MarkRange{start:number;end:number;bold?:boolean;italic?:boolean;underline?:boolean}
export interface TextRun{ text:string;bold:boolean;italic:boolean;underline:boolean }
const BITS:Record<MarkKind,number>={bold:1,italic:2,underline:4};
const boundary=(text:string,index:number)=>!(index>0&&index<text.length&&/[\uD800-\uDBFF]/.test(text[index-1])&&/[\uDC00-\uDFFF]/.test(text[index]));
function flags(text:string,marks:readonly MarkRange[]=[]){const a=new Uint8Array(text.length);for(const m of marks){if(!Number.isInteger(m.start)||!Number.isInteger(m.end)||m.start<0||m.end>text.length||m.end<=m.start||!boundary(text,m.start)||!boundary(text,m.end))continue;const bit=(m.bold?1:0)|(m.italic?2:0)|(m.underline?4:0);for(let i=m.start;i<m.end;i++)a[i]|=bit}return a}
function ranges(a:Uint8Array):MarkRange[]{const out:MarkRange[]=[];for(let i=0;i<a.length;){let j=i+1;while(j<a.length&&a[j]===a[i])j++;if(a[i])out.push({start:i,end:j,...(a[i]&1?{bold:true}:{}),...(a[i]&2?{italic:true}:{}),...(a[i]&4?{underline:true}:{})});i=j}return out}
export function toggleMark(text:string,marks:readonly MarkRange[],start:number,end:number,kind:MarkKind){if(start<0||end>text.length||end<=start||!boundary(text,start)||!boundary(text,end))return ranges(flags(text,marks));const a=flags(text,marks),bit=BITS[kind],remove=a.slice(start,end).every(x=>!!(x&bit));for(let i=start;i<end;i++)a[i]=remove?a[i]&~bit:a[i]|bit;return ranges(a)}
export function clearMarks(text:string,marks:readonly MarkRange[],start=0,end=text.length){const a=flags(text,marks);if(start>=0&&end<=text.length&&start<end&&boundary(text,start)&&boundary(text,end))a.fill(0,start,end);return ranges(a)}
export function updateMarks(oldText:string,nextText:string,marks:readonly MarkRange[]){const old=flags(oldText,marks),next=new Uint8Array(nextText.length);let a=0,b=0;while(a<oldText.length&&a<nextText.length&&oldText[a]===nextText[a])a++;while(a>0&&(!boundary(oldText,a)||!boundary(nextText,a)))a--;while(b<oldText.length-a&&b<nextText.length-a&&oldText[oldText.length-1-b]===nextText[nextText.length-1-b])b++;while(b>0&&(!boundary(oldText,oldText.length-b)||!boundary(nextText,nextText.length-b)))b--;next.set(old.slice(0,a));if(b)next.set(old.slice(old.length-b),next.length-b);return ranges(next)}
export function textRuns(text:string,marks:readonly MarkRange[]=[]):TextRun[]{const a=flags(text,marks),runs:TextRun[]=[];for(let i=0;i<text.length;){let j=i+1;while(j<text.length&&a[j]===a[i])j++;runs.push({text:text.slice(i,j),bold:!!(a[i]&1),italic:!!(a[i]&2),underline:!!(a[i]&4)});i=j}return runs}


/** Change canonical selected text while preserving style flags, including expanding Unicode case mappings. */
export function changeCase(text:string,marks:readonly MarkRange[],start:number,end:number,upper:boolean,max=20000){
 if(start<0||end>text.length||start>=end||!boundary(text,start)||!boundary(text,end))return null;
 const selected=text.slice(start,end),convert=(s:string)=>upper?s.toLocaleUpperCase('fr-FR'):s.toLocaleLowerCase('fr-FR'),changed=convert(selected),next=text.slice(0,start)+changed+text.slice(end);
 if(next.length>max)return null;
 const old=flags(text,marks),out=new Uint8Array(next.length);out.set(old.slice(0,start));let a=start,b=start;
 for(const char of selected){const len=convert(char).length;out.fill(old[a],b,b+len);a+=char.length;b+=len}
 if(b!==start+changed.length)return null;
 out.set(old.slice(end),b);
 return{text:next,marks:ranges(out),selection:{start,end:b}};
}
