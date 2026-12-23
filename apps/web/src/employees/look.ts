// One look per employee, shared by the pixel portraits and the 3D office.
export const skins=['#ffc597','#b56644','#ec9862','#834531','#eed0ab']
export const hairs=['#402846','#592839','#893f2c','#332a38','#605e76','#492728']
export const outfits=['#16857a','#6654a6','#ba5347','#3277b5','#d3952d','#567544','#ba4774']
export const look=(i:number)=>({skin:skins[i%5]!,hair:hairs[i%6]!,outfit:outfits[i%7]!,style:i%4,extra:i%3})
