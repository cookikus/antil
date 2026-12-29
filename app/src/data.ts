export type Lang = 'ru'|'uk'|'en'
export type Kind = 'movie'|'series'|'anime'|'animation'
export type Status = 'planned'|'watching'|'watched'|'paused'|'dropped'
export type Title = {id:string, title:Record<Lang,string>, year:number, kind:Kind, genres:Record<Lang,string>, runtime?:number, description?:Record<Lang,string>, season?:number, episodes?:number, director?:string, backdrop?:boolean;posterUrl?:string;backdropUrl?:string;tmdbRating?:number;tmdbVotes?:number;popularity?:number;releaseDate?:string;imdbId?:string;externalRatings?:{Source:string;Value:string}[];trailers?:Partial<Record<Lang,string>>;seasons?:{number:number;episodes:number;name?:string}[]}
export const catalog:Title[]=[]
export const art=(_id:string,_backdrop=false)=>'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22450%22%3E%3Crect width=%22300%22 height=%22450%22 fill=%22%23232529%22/%3E%3C/svg%3E'
export type Entry={status:Status; rating?:number; progress?:number; rewatches?:number; date?:string; review?:string;seasonProgress?:Record<number,number>;seasonRatings?:Record<number,number>;watchDates?:string[]}
export type Person='a'|'b'
export type TierList={id:string;name:string;owner:Person|'shared';tiers:{name:string;color:string;ids:string[]}[];unranked:string[]}
export type Collection={id:string;name:string;owner:Person|'shared';ids:string[]}
export type DemoState={entries:Record<Person,Record<string,Entry>>;shared:string[];recommendations:Record<Person,string[]>;tiers:TierList[];collections:Collection[]}
export const initialState:DemoState={entries:{a:{},b:{}},shared:[],recommendations:{a:[],b:[]},tiers:[],collections:[]}
export const verdict=(n:number)=>n>=9.5?['ABSOLUTE CINEMA','#d9bb76']:n>=9?['MASTERPIECE','#c6ae79']:n>=8?['PEAK','#77af8b']:n>=7?['WORTH IT','#9ab779']:n>=6?['DECENT','#c4bf80']:n>=5?['MID','#d1a45c']:n>=3?['WASTE OF TIME','#d17c55']:['A CRIME AGAINST CINEMA','#d15353']
