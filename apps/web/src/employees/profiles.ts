export type Profile = {
  id: string
  name: string
  persona: string
  manager: string
  skill: string
  route: string
  allowed: string[]
  permissions: string[]
  budget: number
  avatar: string
  active: boolean
}
export type Directory = {profiles: Profile[]; routes: string[]; skills: string[]}
export type Revision = Directory & {tag: string}
export type Review = {profile: Profile; tag: string}
export interface ProfileService {
  list(): Promise<Revision>
  change(mode: 'preview'|'save', profile: Profile, tag: string): Promise<Review>
}
