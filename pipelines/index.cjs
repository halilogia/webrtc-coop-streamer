const {timingSafeEqual}=require('node:crypto');
function matches(value,expected){if(typeof value!=='string')return false;const a=Buffer.from(value),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);}
module.exports={matches};
