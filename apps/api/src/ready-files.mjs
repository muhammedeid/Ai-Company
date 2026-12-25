import {readFileSync} from 'node:fs'
import {path} from '../../../scripts/common.mjs'
import {isFont,readFont,wantedFonts} from './fonts.mjs'

// Files that the Office adds to a delivery by itself: fonts, and the ready part of a phone app. Nobody edits or reviews them there.
export const phoneFiles=['phone/phone.js','phone/practice-boards.js']
export const isPhone=name=>phoneFiles.includes(name)
export const isReady=name=>isFont(name)||isPhone(name)
export const readReady=name=>isPhone(name)?readFileSync(path('office/'+name),'utf8'):readFont(name)
// A page asks for a file by linking it.
export const wantedReady=files=>[...wantedFonts(files),...phoneFiles.filter(name=>files.some(f=>/\.html?$/i.test(f.path)&&f.content.includes(name)))]

export const phoneNote='- reference/phone/: ready files of the Office for a phone app. They are delivered as phone/ beside the pages that link them. Read them to know what the app can use. They are not part of the work that is made or judged here.'
// For the maker of an app that people install.
export const phoneRules=[
  'When the task asks for an app that people install on a phone, build it as pages like any other page here. The Office wraps the same files into one app for Android and iPhone, so write them once for both:',
  '- Add phone-app.json with exactly {"name":"the name under the icon, up to 30 characters","id":"reverse domain name such as com.example.tickets","page":"index.html","icon":"icon.svg","color":"#0a7f5a"}. The icon is a square SVG of your own whose ground fills it and whose drawing stays in the middle 60 percent, and the color is the ground of the opening screen. Take the id from the brief, or use com.example. and list it as something to replace. Everybody can read what is inside an app, so a server program goes into the folder api, never beside the pages.',
  '- Link phone/phone.js as the first script. The Office adds the file. It gives window.Phone: await Phone.request({method,url,headers,body,timeout}) answers with {status,headers,data,mayBeDone} for every status, and throws an error with .code (address, unsafe, offline or timeout) and .mayBeDone. mayBeDone, on an answer or an error, means that a change may have been saved although nobody confirmed it: say so, look for the record, and offer to send again only when it is not there. Phone.vault.get(name), .set(name,text) and .clear() keep sign-in data in the secure storage of the phone, and clear() is for signing out. In a browser it is forgotten when the page closes, so a reload asks to sign in again. Phone.installed says whether this is the installed app. Never use fetch, localStorage or a cookie for a server or for sign-in data, and never show, log or put sign-in data into an address.',
  '- For work items of Azure DevOps Server also link phone/practice-boards.js after it. It is a practice server inside the page with the same calls, so the app can be tried without any real server. Read reference/phone/practice-boards.js first: its head names the address and the practice people. Offer it on the sign-in screen as a clearly named practice mode, and mark every screen of that mode. The app itself knows no name, field, customer or project of the practice server.',
  '- Move between screens with history entries, so that the back button of the phone goes one screen back and never loses typed text. Respect env(safe-area-inset-*) with viewport-fit=cover, keep the main button reachable above the keyboard, and give fields the matching type, inputmode, autocomplete and enterkeyhint.'
]
