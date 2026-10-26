// Ad networks used by GameDistribution games; blocked so no ad ever interrupts a session.
const AD_URL = /doubleclick|googleads|adinplay|adnxs|gamedistribution\.com\/cdns\/[^?#]*ad|crwdcntrl|improvedigital|tunnl\.com|gameanalytics/i;
const isAdUrl = url => AD_URL.test(String(url));
module.exports = { isAdUrl };
