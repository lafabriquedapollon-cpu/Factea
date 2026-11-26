type RGB=[number,number,number];
export const THEMES={
 original:{label:'Original',description:'Référence sobre',primary:[28,28,28],accent:[105,105,105],paper:[255,255,255],soft:[245,245,245],variant:'outline'},
 premium:{label:'Premium',description:'Vert contemporain',primary:[25,65,46],accent:[33,112,72],paper:[255,255,255],soft:[238,247,241],variant:'rounded'},
 majestic:{label:'Majestic',description:'Navy & or',primary:[7,37,70],accent:[200,151,53],paper:[255,255,255],soft:[246,243,234],variant:'band'},
 lumiere:{label:'Lumière',description:'Éditorial minimal',primary:[28,28,28],accent:[164,153,139],paper:[252,250,247],soft:[242,239,233],variant:'editorial'},
 terracotta:{label:'Terracotta',description:'Héritage chaleureux',primary:[172,77,46],accent:[223,169,126],paper:[255,252,249],soft:[250,236,226],variant:'sidebar'},
 innova:{label:'Innova',description:'Corporate bleu',primary:[10,49,87],accent:[49,101,151],paper:[255,255,255],soft:[235,243,250],variant:'corporate'},
 platine:{label:'Platine',description:'Noir & argent',primary:[18,18,18],accent:[151,151,145],paper:[255,255,255],soft:[243,243,241],variant:'split'},
 atlas:{label:'Atlas Prestige',description:'Vert & or marocain',primary:[4,82,59],accent:[183,141,46],paper:[255,254,249],soft:[246,243,229],variant:'ornate'}
} satisfies Record<string,{label:string;description:string;primary:RGB;accent:RGB;paper:RGB;soft:RGB;variant:string}>;
export type ThemeId=keyof typeof THEMES;export const THEME_IDS=Object.keys(THEMES) as ThemeId[];

