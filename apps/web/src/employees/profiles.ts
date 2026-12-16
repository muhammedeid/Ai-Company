// Office Antigravity integration v1
export type Profile = {
  id: string
  name: string
  persona: string
  manager: string
  skill: string
  route: string
  modelId: string
  allowed: string[]
  permissions: string[]
  budget: number
  avatar: string
  active: boolean
}
export type Directory = {models:Record<string,string>; profiles: Profile[]; routes: string[]; skills: string[]}
export type Revision = Directory & {tag: string}
export type Review = {profile: Profile; tag: string}
export type Chat = {seq:number; at:number; text:string; reply:string; mode:'local'|'instinct'|'claude'|'antigravity'}
export type History = {messages:Chat[]; instinct:boolean; antigravity?:string; claude?:'haiku'|'sonnet'|'opus'|null}
export interface ProfileService {
  history(id:string):Promise<History>
  send(id:string, body:{text:string;mode:Chat['mode'];lang:'ar'|'en';consent:boolean;modelId?:string}):Promise<Chat>
  list(): Promise<Revision>
  change(mode: 'preview'|'save', profile: Profile, tag: string): Promise<Review>
}
