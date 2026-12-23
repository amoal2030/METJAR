/**
 * Curated Pexels photo library for automatic product images
 * (2026-12-23). محمد asked for search results like
 * pexels.com/search/broasted%20chicken — but Pexels' search page is
 * bot-protected (403) and its official API needs a free API key, so
 * the browser cannot scrape live search results. Instead every URL
 * below is a real images.pexels.com photo found through image search
 * and verified live (HTTP 200, image content type, CORS *) before
 * being added; no photo id was invented. The automatic run uses
 * this library first and only falls back to the openly licensed
 * live search for products the library does not cover (or when a
 * Pexels download fails). A free Pexels API key would allow full
 * live search later.
 */

export type PexelsGroup = keyof typeof PEXELS_LIBRARY;

export const PEXELS_LIBRARY = {
  friedChicken: [
    'https://images.pexels.com/photos/12118977/pexels-photo-12118977.jpeg',
    'https://images.pexels.com/photos/8998353/pexels-photo-8998353.jpeg',
    'https://images.pexels.com/photos/7169620/pexels-photo-7169620.jpeg',
    'https://images.pexels.com/photos/30146241/pexels-photo-30146241.jpeg',
    'https://images.pexels.com/photos/7290308/pexels-photo-7290308.jpeg',
    'https://images.pexels.com/photos/37126785/pexels-photo-37126785.jpeg',
    'https://images.pexels.com/photos/8862753/pexels-photo-8862753.jpeg',
  ],
  shawarma: [
    'https://images.pexels.com/photos/29306505/pexels-photo-29306505/free-photo-of-narbild-av-delicious-chicken-shawarma-wrap.jpeg',
    'https://images.pexels.com/photos/29306505/pexels-photo-29306505.jpeg',
    'https://images.pexels.com/photos/12123662/pexels-photo-12123662.jpeg',
  ],
  pizzaCheese: [
    'https://images.pexels.com/photos/5993865/pexels-photo-5993865.jpeg',
    'https://images.pexels.com/photos/32645281/pexels-photo-32645281.jpeg',
    'https://images.pexels.com/photos/16014980/pexels-photo-16014980/free-photo-of-pizza-and-ingredients.jpeg',
    'https://images.pexels.com/photos/29964612/pexels-photo-29964612.jpeg',
    'https://images.pexels.com/photos/32645280/pexels-photo-32645280/free-photo-of-savory-cheese-pizza-slice-being-lifted.jpeg',
    'https://images.pexels.com/photos/9685256/pexels-photo-9685256.jpeg',
  ],
  pizzaPepperoni: [
    'https://images.pexels.com/photos/36553980/pexels-photo-36553980/free-photo-of-close-up-of-pepperoni-pizza-on-checkered-tablecloth.jpeg',
    'https://images.pexels.com/photos/35017350/pexels-photo-35017350/free-photo-of-delicious-pepperoni-pizza-on-wooden-board.jpeg',
    'https://images.pexels.com/photos/11710526/pexels-photo-11710526.jpeg',
    'https://images.pexels.com/photos/31587831/pexels-photo-31587831.jpeg',
    'https://images.pexels.com/photos/36571104/pexels-photo-36571104/free-photo-of-delicious-pepperoni-pizza-on-checkered-tablecloth.jpeg',
  ],
  pizza: [
    'https://images.pexels.com/photos/5993865/pexels-photo-5993865.jpeg',
    'https://images.pexels.com/photos/32645281/pexels-photo-32645281.jpeg',
    'https://images.pexels.com/photos/16014980/pexels-photo-16014980/free-photo-of-pizza-and-ingredients.jpeg',
    'https://images.pexels.com/photos/29964612/pexels-photo-29964612.jpeg',
    'https://images.pexels.com/photos/32645280/pexels-photo-32645280/free-photo-of-savory-cheese-pizza-slice-being-lifted.jpeg',
    'https://images.pexels.com/photos/9685256/pexels-photo-9685256.jpeg',
    'https://images.pexels.com/photos/36553980/pexels-photo-36553980/free-photo-of-close-up-of-pepperoni-pizza-on-checkered-tablecloth.jpeg',
    'https://images.pexels.com/photos/35017350/pexels-photo-35017350/free-photo-of-delicious-pepperoni-pizza-on-wooden-board.jpeg',
  ],
  avocadoJuice: [
    'https://images.pexels.com/photos/11009209/pexels-photo-11009209.jpeg',
    'https://images.pexels.com/photos/24906326/pexels-photo-24906326/free-photo-of-tra-restaurang-blommor-dryck.jpeg',
  ],
  layeredJuice: [
    'https://images.pexels.com/photos/9605300/pexels-photo-9605300.jpeg',
    'https://images.pexels.com/photos/7656394/pexels-photo-7656394.jpeg',
  ],
  mangoJuice: [
    'https://images.pexels.com/photos/5817627/pexels-photo-5817627.jpeg',
    'https://images.pexels.com/photos/16724961/pexels-photo-16724961.jpeg',
    'https://images.pexels.com/photos/6493405/pexels-photo-6493405.jpeg',
    'https://images.pexels.com/photos/5817621/pexels-photo-5817621.jpeg',
    'https://images.pexels.com/photos/4955264/pexels-photo-4955264.jpeg',
  ],
  strawberryJuice: [
    'https://images.pexels.com/photos/2479242/pexels-photo-2479242.jpeg',
    'https://images.pexels.com/photos/2479243/pexels-photo-2479243.jpeg',
    'https://images.pexels.com/photos/17612776/pexels-photo-17612776/free-photo-of-a-strawberry-drink-with-a-straw-and-a-piece-of-string.jpeg',
    'https://images.pexels.com/photos/845552/pexels-photo-845552.jpeg',
    'https://images.pexels.com/photos/27918270/pexels-photo-27918270/free-photo-of-raceala-gripa-rece-frig.jpeg',
  ],
  orangeJuice: [
    'https://images.pexels.com/photos/10277954/pexels-photo-10277954.jpeg',
    'https://images.pexels.com/photos/5947076/pexels-photo-5947076.jpeg',
    'https://images.pexels.com/photos/17612820/pexels-photo-17612820.jpeg',
    'https://images.pexels.com/photos/7655893/pexels-photo-7655893.jpeg',
    'https://images.pexels.com/photos/14454427/pexels-photo-14454427.jpeg',
    'https://images.pexels.com/photos/11009217/pexels-photo-11009217.jpeg',
  ],
  lemonade: [
    'https://images.pexels.com/photos/12931444/pexels-photo-12931444.jpeg',
    'https://images.pexels.com/photos/33107436/pexels-photo-33107436.jpeg',
    'https://images.pexels.com/photos/21574959/pexels-photo-21574959/free-photo-of-glass-of-lemonade-with-lemon-slices-on-a-cutting-board.jpeg',
    'https://images.pexels.com/photos/5913783/pexels-photo-5913783.jpeg',
    'https://images.pexels.com/photos/33107437/pexels-photo-33107437/free-photo-of-refreshing-lemonade-in-bottle-surrounded-by-lemons.jpeg',
  ],
  watermelonJuice: [
    'https://images.pexels.com/photos/8755253/pexels-photo-8755253.jpeg',
    'https://images.pexels.com/photos/19523851/pexels-photo-19523851.jpeg',
    'https://images.pexels.com/photos/11009208/pexels-photo-11009208.jpeg',
    'https://images.pexels.com/photos/12580183/pexels-photo-12580183.jpeg',
  ],
  bananaJuice: [
    'https://images.pexels.com/photos/4553031/pexels-photo-4553031.jpeg',
    'https://images.pexels.com/photos/4051764/pexels-photo-4051764.jpeg',
    'https://images.pexels.com/photos/7491906/pexels-photo-7491906.jpeg',
  ],
  pomegranateJuice: [
    'https://images.pexels.com/photos/15670709/pexels-photo-15670709/free-photo-of-en-tranches-bouteille-jus-grenade.jpeg',
    'https://images.pexels.com/photos/8679384/pexels-photo-8679384.jpeg',
    'https://images.pexels.com/photos/20078403/pexels-photo-20078403.jpeg',
    'https://images.pexels.com/photos/34704679/pexels-photo-34704679.jpeg',
  ],
  appleJuice: [
    'https://images.pexels.com/photos/8228301/pexels-photo-8228301.jpeg',
    'https://images.pexels.com/photos/19868700/pexels-photo-19868700/free-photo-of-yellow-fruit-cocktail.jpeg',
    'https://images.pexels.com/photos/17612820/pexels-photo-17612820.jpeg',
    'https://images.pexels.com/photos/5947076/pexels-photo-5947076.jpeg',
    'https://images.pexels.com/photos/7377093/pexels-photo-7377093.jpeg',
  ],
  fruitJuice: [
    'https://images.pexels.com/photos/19868700/pexels-photo-19868700/free-photo-of-yellow-fruit-cocktail.jpeg',
    'https://images.pexels.com/photos/17612820/pexels-photo-17612820.jpeg',
    'https://images.pexels.com/photos/5947076/pexels-photo-5947076.jpeg',
    'https://images.pexels.com/photos/7377093/pexels-photo-7377093.jpeg',
    'https://images.pexels.com/photos/10277954/pexels-photo-10277954.jpeg',
    'https://images.pexels.com/photos/7655893/pexels-photo-7655893.jpeg',
    'https://images.pexels.com/photos/14454427/pexels-photo-14454427.jpeg',
    'https://images.pexels.com/photos/11009217/pexels-photo-11009217.jpeg',
  ],
  tea: [
    'https://images.pexels.com/photos/11335948/pexels-photo-11335948.jpeg',
    'https://images.pexels.com/photos/6975972/pexels-photo-6975972.jpeg',
    'https://images.pexels.com/photos/35061737/pexels-photo-35061737/free-photo-of-ceai-turcesc-tradi-ional-pe-masa-rustica-din-lemn.jpeg',
    'https://images.pexels.com/photos/1493080/pexels-photo-1493080.jpeg',
    'https://images.pexels.com/photos/28641709/pexels-photo-28641709/free-photo-of-traditional-turkish-tea-in-tulip-glass.jpeg',
    'https://images.pexels.com/photos/31500859/pexels-photo-31500859/free-photo-of-cozy-afternoon-tea-by-a-warm-fireplace.jpeg',
    'https://images.pexels.com/photos/37691031/pexels-photo-37691031/free-photo-of-traditional-turkish-tea-in-glass-cup-on-wooden-table.jpeg',
    'https://images.pexels.com/photos/4563760/pexels-photo-4563760.jpeg',
  ],
  coffee: [
    'https://images.pexels.com/photos/22873683/pexels-photo-22873683/free-photo-of-coffee-beans-around-a-cup-of-latte.jpeg',
    'https://images.pexels.com/photos/33312302/pexels-photo-33312302.jpeg',
    'https://images.pexels.com/photos/33152970/pexels-photo-33152970.jpeg',
  ],
  cola: [
    'https://images.pexels.com/photos/8880727/pexels-photo-8880727.jpeg',
    'https://images.pexels.com/photos/34490423/pexels-photo-34490423.jpeg',
    'https://images.pexels.com/photos/34418065/pexels-photo-34418065.jpeg',
    'https://images.pexels.com/photos/34385014/pexels-photo-34385014/free-photo-of-iced-cola-drink-in-tall-glass-with-ice.jpeg',
    'https://images.pexels.com/photos/1938275/pexels-photo-1938275.jpeg',
  ],
  water: [
    'https://images.pexels.com/photos/7880128/pexels-photo-7880128.jpeg',
    'https://images.pexels.com/photos/4239023/pexels-photo-4239023.jpeg',
  ],
  pastryCheese: [
    'https://images.pexels.com/photos/33637693/pexels-photo-33637693/free-photo-of-tradicni-gruzinsky-chleb-chacapuri-s-polevou.jpeg',
    'https://images.pexels.com/photos/16406490/pexels-photo-16406490/free-photo-of-mouth-watering-melted-cheese-pie.jpeg',
    'https://images.pexels.com/photos/725993/pexels-photo-725993.jpeg',
    'https://images.pexels.com/photos/36295545/pexels-photo-36295545/free-photo-of-spiral-pastries-with-herbs-and-cheese-platter.jpeg',
    'https://images.pexels.com/photos/37347437/pexels-photo-37347437/free-photo-of-close-up-of-a-custard-pastry-on-rustic-plate.jpeg',
  ],
  croissant: [
    'https://images.pexels.com/photos/15738016/pexels-photo-15738016.jpeg',
    'https://images.pexels.com/photos/15738010/pexels-photo-15738010/free-photo-of-piastre-croissant-brioche-fotografia-di-cibo.jpeg',
    'https://images.pexels.com/photos/35565554/pexels-photo-35565554/free-photo-of-detailweergave-van-goudbruine-versgebakken-croissants.jpeg',
    'https://images.pexels.com/photos/15738011/pexels-photo-15738011/free-photo-of-close-up-of-cut-fresh-croissant.jpeg',
    'https://images.pexels.com/photos/4828357/pexels-photo-4828357.jpeg',
  ],
  pastry: [
    'https://images.pexels.com/photos/33637693/pexels-photo-33637693/free-photo-of-tradicni-gruzinsky-chleb-chacapuri-s-polevou.jpeg',
    'https://images.pexels.com/photos/16406490/pexels-photo-16406490/free-photo-of-mouth-watering-melted-cheese-pie.jpeg',
    'https://images.pexels.com/photos/725993/pexels-photo-725993.jpeg',
    'https://images.pexels.com/photos/36295545/pexels-photo-36295545/free-photo-of-spiral-pastries-with-herbs-and-cheese-platter.jpeg',
    'https://images.pexels.com/photos/37347437/pexels-photo-37347437/free-photo-of-close-up-of-a-custard-pastry-on-rustic-plate.jpeg',
    'https://images.pexels.com/photos/15738016/pexels-photo-15738016.jpeg',
    'https://images.pexels.com/photos/15738010/pexels-photo-15738010/free-photo-of-piastre-croissant-brioche-fotografia-di-cibo.jpeg',
    'https://images.pexels.com/photos/35565554/pexels-photo-35565554/free-photo-of-detailweergave-van-goudbruine-versgebakken-croissants.jpeg',
  ],
  pastaSausage: [
    'https://images.pexels.com/photos/15352329/pexels-photo-15352329.jpeg',
    'https://images.pexels.com/photos/17499766/pexels-photo-17499766.jpeg',
    'https://images.pexels.com/photos/28936957/pexels-photo-28936957/free-photo-of-pates-au-fromage-et-aux-tomates-avec-basilic-frais.jpeg',
    'https://images.pexels.com/photos/39551170/pexels-photo-39551170.jpeg',
    'https://images.pexels.com/photos/28936951/pexels-photo-28936951.jpeg',
  ],
  pasta: [
    'https://images.pexels.com/photos/17499766/pexels-photo-17499766.jpeg',
    'https://images.pexels.com/photos/28936957/pexels-photo-28936957/free-photo-of-pates-au-fromage-et-aux-tomates-avec-basilic-frais.jpeg',
    'https://images.pexels.com/photos/39551170/pexels-photo-39551170.jpeg',
    'https://images.pexels.com/photos/28936951/pexels-photo-28936951.jpeg',
    'https://images.pexels.com/photos/14930724/pexels-photo-14930724.jpeg',
    'https://images.pexels.com/photos/15813476/pexels-photo-15813476/free-photo-of-delicious-pasta-on-plate-on-table.jpeg',
    'https://images.pexels.com/photos/262961/pexels-photo-262961.jpeg',
    'https://images.pexels.com/photos/6287540/pexels-photo-6287540.jpeg',
  ],
  burgerChicken: [
    'https://images.pexels.com/photos/13522852/pexels-photo-13522852.jpeg',
    'https://images.pexels.com/photos/7963093/pexels-photo-7963093.jpeg',
  ],
  burger: [
    'https://images.pexels.com/photos/9814561/pexels-photo-9814561.jpeg',
    'https://images.pexels.com/photos/2874979/pexels-photo-2874979.jpeg',
    'https://images.pexels.com/photos/30500748/pexels-photo-30500748.jpeg',
    'https://images.pexels.com/photos/13522852/pexels-photo-13522852.jpeg',
    'https://images.pexels.com/photos/7963093/pexels-photo-7963093.jpeg',
  ],
  kebab: [
    'https://images.pexels.com/photos/5191852/pexels-photo-5191852.jpeg',
    'https://images.pexels.com/photos/18330988/pexels-photo-18330988/free-photo-of-sayuran-makan-malam-hidangan-daging.jpeg',
    'https://images.pexels.com/photos/37058630/pexels-photo-37058630/free-photo-of-delicious-grilled-meat-skewers-over-charcoal-grill.jpeg',
    'https://images.pexels.com/photos/18330986/pexels-photo-18330986.jpeg',
    'https://images.pexels.com/photos/8250192/pexels-photo-8250192.jpeg',
    'https://images.pexels.com/photos/29358856/pexels-photo-29358856/free-photo-of-authentic-turkish-skewered-kebabs-grilling.jpeg',
    'https://images.pexels.com/photos/5191850/pexels-photo-5191850.jpeg',
    'https://images.pexels.com/photos/18330996/pexels-photo-18330996/free-photo-of-roast-meat-meal.jpeg',
  ],
  mixedGrill: [
    'https://images.pexels.com/photos/18698230/pexels-photo-18698230/free-photo-of-chlieb-jedlo-salat-menu.jpeg',
    'https://images.pexels.com/photos/32640293/pexels-photo-32640293/free-photo-of-deliciosa-bandeja-de-carne-a-la-parrilla-con-verduras.jpeg',
    'https://images.pexels.com/photos/4899824/pexels-photo-4899824.jpeg',
    'https://images.pexels.com/photos/15519314/pexels-photo-15519314/free-photo-of-choice-of-roasted-meat.jpeg',
    'https://images.pexels.com/photos/9500275/pexels-photo-9500275.jpeg',
    'https://images.pexels.com/photos/36750242/pexels-photo-36750242/free-photo-of-grillattu-lihalautanen-vihannesten-kera.jpeg',
  ],
  shishTawook: [
    'https://images.pexels.com/photos/15388082/pexels-photo-15388082.jpeg',
    'https://images.pexels.com/photos/16423838/pexels-photo-16423838/free-photo-of-voedsel-eten-salade-maaltijd.jpeg',
    'https://images.pexels.com/photos/37417601/pexels-photo-37417601.jpeg',
    'https://images.pexels.com/photos/32986493/pexels-photo-32986493/free-photo-of-delicious-middle-eastern-chicken-platter.jpeg',
  ],
  grilledChicken: [
    'https://images.pexels.com/photos/6107769/pexels-photo-6107769.jpeg',
    'https://images.pexels.com/photos/6107768/pexels-photo-6107768.jpeg',
    'https://images.pexels.com/photos/14979356/pexels-photo-14979356.jpeg',
    'https://images.pexels.com/photos/26436613/pexels-photo-26436613.jpeg',
    'https://images.pexels.com/photos/33800905/pexels-photo-33800905/free-photo-of-grilled-chicken-on-outdoor-bbq-grill.jpeg',
  ],
  grilledMeat: [
    'https://images.pexels.com/photos/8477355/pexels-photo-8477355.jpeg',
    'https://images.pexels.com/photos/36570436/pexels-photo-36570436.jpeg',
    'https://images.pexels.com/photos/18698230/pexels-photo-18698230/free-photo-of-chlieb-jedlo-salat-menu.jpeg',
    'https://images.pexels.com/photos/32640293/pexels-photo-32640293/free-photo-of-deliciosa-bandeja-de-carne-a-la-parrilla-con-verduras.jpeg',
    'https://images.pexels.com/photos/4899824/pexels-photo-4899824.jpeg',
    'https://images.pexels.com/photos/15519314/pexels-photo-15519314/free-photo-of-choice-of-roasted-meat.jpeg',
    'https://images.pexels.com/photos/9500275/pexels-photo-9500275.jpeg',
    'https://images.pexels.com/photos/36750242/pexels-photo-36750242/free-photo-of-grillattu-lihalautanen-vihannesten-kera.jpeg',
  ],
  hummus: [
    'https://images.pexels.com/photos/6252722/pexels-photo-6252722.jpeg',
    'https://images.pexels.com/photos/7167852/pexels-photo-7167852.jpeg',
    'https://images.pexels.com/photos/6252676/pexels-photo-6252676.jpeg',
  ],
  falafel: [
    'https://images.pexels.com/photos/6546021/pexels-photo-6546021.jpeg',
    'https://images.pexels.com/photos/6546033/pexels-photo-6546033.jpeg',
    'https://images.pexels.com/photos/6546024/pexels-photo-6546024.jpeg',
    'https://images.pexels.com/photos/6546034/pexels-photo-6546034.jpeg',
    'https://images.pexels.com/photos/6546025/pexels-photo-6546025.jpeg',
  ],
  fries: [
    'https://images.pexels.com/photos/9502104/pexels-photo-9502104.jpeg',
    'https://images.pexels.com/photos/31609724/pexels-photo-31609724.jpeg',
    'https://images.pexels.com/photos/12946719/pexels-photo-12946719.jpeg',
    'https://images.pexels.com/photos/5836994/pexels-photo-5836994.jpeg',
    'https://images.pexels.com/photos/8272619/pexels-photo-8272619.jpeg',
  ],
  shrimp: [
    'https://images.pexels.com/photos/8250276/pexels-photo-8250276.jpeg',
    'https://images.pexels.com/photos/20923043/pexels-photo-20923043.jpeg',
    'https://images.pexels.com/photos/32896438/pexels-photo-32896438.jpeg',
  ],
  fish: [
    'https://images.pexels.com/photos/7845109/pexels-photo-7845109.jpeg',
    'https://images.pexels.com/photos/4663248/pexels-photo-4663248.jpeg',
  ],
  cheeseSandwich: [
    'https://images.pexels.com/photos/30346820/pexels-photo-30346820/free-photo-of-delicious-grilled-cheese-sandwich-on-plate.jpeg',
    'https://images.pexels.com/photos/23531332/pexels-photo-23531332/free-photo-of-two-cheese-sandwiches.jpeg',
    'https://images.pexels.com/photos/12540675/pexels-photo-12540675.png',
  ],
  chickenSandwich: [
    'https://images.pexels.com/photos/6896379/pexels-photo-6896379.jpeg',
    'https://images.pexels.com/photos/14332864/pexels-photo-14332864.jpeg',
    'https://images.pexels.com/photos/8183569/pexels-photo-8183569.jpeg',
  ],
  sandwich: [
    'https://images.pexels.com/photos/12540688/pexels-photo-12540688.png',
    'https://images.pexels.com/photos/18020338/pexels-photo-18020338/free-photo-of-close-up-of-sandwiches.jpeg',
    'https://images.pexels.com/photos/12540686/pexels-photo-12540686.png',
    'https://images.pexels.com/photos/30346820/pexels-photo-30346820/free-photo-of-delicious-grilled-cheese-sandwich-on-plate.jpeg',
    'https://images.pexels.com/photos/23531332/pexels-photo-23531332/free-photo-of-two-cheese-sandwiches.jpeg',
    'https://images.pexels.com/photos/12540675/pexels-photo-12540675.png',
    'https://images.pexels.com/photos/6896379/pexels-photo-6896379.jpeg',
    'https://images.pexels.com/photos/14332864/pexels-photo-14332864.jpeg',
  ],
  cake: [
    'https://images.pexels.com/photos/7525193/pexels-photo-7525193.jpeg',
    'https://images.pexels.com/photos/17939219/pexels-photo-17939219/free-photo-of-beautiful-homemade-cake-decorated-with-chocolate-and-strawberries.jpeg',
    'https://images.pexels.com/photos/4722011/pexels-photo-4722011.jpeg',
    'https://images.pexels.com/photos/29538418/pexels-photo-29538418.jpeg',
    'https://images.pexels.com/photos/37382216/pexels-photo-37382216.jpeg',
  ],
  baklava: [
    'https://images.pexels.com/photos/20183046/pexels-photo-20183046/free-photo-of-plato-postre-dulce-fotografia-de-comida.jpeg',
    'https://images.pexels.com/photos/10038699/pexels-photo-10038699.jpeg',
    'https://images.pexels.com/photos/10038728/pexels-photo-10038728.jpeg',
    'https://images.pexels.com/photos/20183053/pexels-photo-20183053.jpeg',
    'https://images.pexels.com/photos/20644682/pexels-photo-20644682/free-photo-of-somunlar-kabuklu-yemisler-tatli-yemek-fotografciligi.jpeg',
    'https://images.pexels.com/photos/27668658/pexels-photo-27668658/free-photo-of-a-pastry-with-green-and-orange-sprinkles-on-top.jpeg',
  ],
  kunafa: [
    'https://images.pexels.com/photos/6262158/pexels-photo-6262158.jpeg',
    'https://images.pexels.com/photos/6419622/pexels-photo-6419622.jpeg',
    'https://images.pexels.com/photos/6419632/pexels-photo-6419632.jpeg',
    'https://images.pexels.com/photos/6419685/pexels-photo-6419685.jpeg',
    'https://images.pexels.com/photos/6419623/pexels-photo-6419623.jpeg',
    'https://images.pexels.com/photos/6419631/pexels-photo-6419631.jpeg',
  ],
  iceCream: [
    'https://images.pexels.com/photos/9371719/pexels-photo-9371719.jpeg',
    'https://images.pexels.com/photos/12963521/pexels-photo-12963521.jpeg',
  ],
  salad: [
    'https://images.pexels.com/photos/4519053/pexels-photo-4519053.jpeg',
    'https://images.pexels.com/photos/4519052/pexels-photo-4519052.jpeg',
    'https://images.pexels.com/photos/4519047/pexels-photo-4519047.jpeg',
  ],
  soup: [
    'https://images.pexels.com/photos/6072108/pexels-photo-6072108.jpeg',
    'https://images.pexels.com/photos/12968279/pexels-photo-12968279.jpeg',
    'https://images.pexels.com/photos/7799796/pexels-photo-7799796.jpeg',
  ],
  rice: [
    'https://images.pexels.com/photos/8423336/pexels-photo-8423336.png',
    'https://images.pexels.com/photos/20891782/pexels-photo-20891782.jpeg',
    'https://images.pexels.com/photos/31029445/pexels-photo-31029445.jpeg',
    'https://images.pexels.com/photos/16365845/pexels-photo-16365845/free-photo-of-rice-with-vegetables.jpeg',
    'https://images.pexels.com/photos/28909536/pexels-photo-28909536/free-photo-of-mancare-delicioasa-biryani-cu-ierburi-proaspete.jpeg',
    'https://images.pexels.com/photos/7353393/pexels-photo-7353393.jpeg',
  ],
  biryani: [
    'https://images.pexels.com/photos/28909536/pexels-photo-28909536/free-photo-of-mancare-delicioasa-biryani-cu-ierburi-proaspete.jpeg',
    'https://images.pexels.com/photos/7353393/pexels-photo-7353393.jpeg',
    'https://images.pexels.com/photos/8423336/pexels-photo-8423336.png',
    'https://images.pexels.com/photos/20891782/pexels-photo-20891782.jpeg',
    'https://images.pexels.com/photos/31029445/pexels-photo-31029445.jpeg',
    'https://images.pexels.com/photos/16365845/pexels-photo-16365845/free-photo-of-rice-with-vegetables.jpeg',
  ],
  egg: [
    'https://images.pexels.com/photos/9848152/pexels-photo-9848152.jpeg',
    'https://images.pexels.com/photos/3648979/pexels-photo-3648979.jpeg',
    'https://images.pexels.com/photos/6275107/pexels-photo-6275107.jpeg',
    'https://images.pexels.com/photos/14302153/pexels-photo-14302153.jpeg',
  ],
} as const;

/**
 * Product-name rules, most specific first. The category breaks ties
 * the name cannot («طبقات» is a layered juice only in juices).
 */
const PRODUCT_RULES: Array<[RegExp, PexelsGroup]> = [
  [/طبقات/, 'layeredJuice'],
  [/أفوكادو|افوكادو/, 'avocadoJuice'],
  [/مانجو/, 'mangoJuice'],
  [/فراولة/, 'strawberryJuice'],
  [/حبحب|بطيخ/, 'watermelonJuice'],
  [/رمان/, 'pomegranateJuice'],
  [/(^|\s)موز(\s|$|حليب)/, 'bananaJuice'], // not موزاريلا
  [/ليمون/, 'lemonade'],
  [/برتقال/, 'orangeJuice'],
  [/تفاح/, 'appleJuice'],
  [/بيتزا.*بيبروني|بيبروني/, 'pizzaPepperoni'],
  [/بيتزا.*(جبن|موزاريلا|موزاريال)|بيتزا سائل/, 'pizzaCheese'],
  [/بيتزا|عش البلبل/, 'pizza'],
  [/شاورما/, 'shawarma'],
  [/(ساندويش|سندويش).*(جبن)/, 'cheeseSandwich'],
  [/(ساندويش|سندويش|رول).*(دجاج|زنجر|فيليه|أصابع)/, 'chickenSandwich'],
  [/برجر.*دجاج|دجاج.*برجر/, 'burgerChicken'],
  [/برجر/, 'burger'],
  [/بروستد|كرسبي|زنجر|أصابع دجاج|قطع دجاج|دجاج مقلي/, 'friedChicken'],
  [/باستا.*نقانق|نقانق.*باستا/, 'pastaSausage'],
  [/باستا|مكرونة|سباغيتي/, 'pasta'],
  [/(فطيرة|فطائر).*(جبن|موزاريلا|موزاريال)/, 'pastryCheese'],
  [/كرواسون/, 'croissant'],
  [/فطيرة|فطائر|معجنات|مناقيش|لبنة|زعتر/, 'pastry'],
  [/شيش طاووق/, 'shishTawook'],
  [/مشوي مشكل|مشكل مشاوي|مشويات مشكلة/, 'mixedGrill'],
  [/كباب|أوصال/, 'kebab'],
  [/دجاج.*(فحم|مشوي|شواية)|فحم.*دجاج/, 'grilledChicken'],
  [/مشوي|مشويات|شواية/, 'grilledMeat'],
  [/حمص|متبل/, 'hummus'],
  [/فلافل|طعمية/, 'falafel'],
  [/بطاطس/, 'fries'],
  [/جمبري|روبيان/, 'shrimp'],
  [/سمك|فيليه/, 'fish'],
  [/ساندويش|سندويش|رول/, 'sandwich'],
  [/شاي|كرك/, 'tea'],
  [/قهوة|نسكافيه|كابتشينو|لاتيه|اسبريسو|إسبريسو/, 'coffee'],
  [/بيبسي|كولا|مشروب غازي/, 'cola'],
  [/^ماء$|مياه/, 'water'],
  [/كنافة/, 'kunafa'],
  [/بقلاوة/, 'baklava'],
  [/آيس كريم|ايس كريم/, 'iceCream'],
  [/كيك|حلو|حلوى/, 'cake'],
  [/سلطة/, 'salad'],
  [/شوربة/, 'soup'],
  [/كبسة|برياني|مضغوط/, 'biryani'],
  [/رز|أرز/, 'rice'],
  [/بيض/, 'egg'],
  [/عصير|كوكتيل|سموذي/, 'fruitJuice'],
  [/دجاج/, 'grilledChicken'],
  [/لحم/, 'grilledMeat'],
];

const CATEGORY_RULES: Array<[RegExp, PexelsGroup]> = [
  [/عصائر|عصير/, 'fruitJuice'],
  [/مشروبات ساخنة|ساخن/, 'tea'],
  [/مشروبات|مشروب/, 'fruitJuice'],
  [/بروستد|دجاج مقلي|كرسبي/, 'friedChicken'],
  [/مشويات|مشوي|شواية|إيدامات|ايدامات/, 'mixedGrill'],
  [/شاورما/, 'shawarma'],
  [/بيتزا/, 'pizza'],
  [/باستا|مكرونة|معكرونة/, 'pasta'],
  [/فطائر|فطيرة|معجنات/, 'pastry'],
  [/برجر/, 'burger'],
  [/ساندويش|سندويش/, 'sandwich'],
  [/بطاطس/, 'fries'],
  [/مقبلات|مقبالت|مازة/, 'hummus'],
  [/حلويات|حلو/, 'cake'],
  [/سلطات|سلطة/, 'salad'],
  [/شوربات|شوربة/, 'soup'],
  [/أرز|رز|كبسة/, 'rice'],
  [/قهوة|كافيه/, 'coffee'],
  [/وجبات|وجبة/, 'friedChicken'],
];

/** Which library group covers this product, if any. */
export function pexelsGroupForProduct(
  productName: string,
  categoryName?: string
): PexelsGroup | undefined {
  const name = (productName ?? '').trim();
  if (!name) return undefined;
  const category = (categoryName ?? '').trim();
  // «طبقات» only means layered juice inside a drinks category.
  if (/طبقات/.test(name) && !/عصائر|عصير|مشروب/.test(category)) {
    // Still a juice on restaurant menus; keep it unless the
    // category clearly says otherwise.
    if (category && !/عصائر|عصير|مشروب/.test(category)) return undefined;
  }
  return (
    PRODUCT_RULES.find(([pattern]) => pattern.test(name))?.[1] ??
    CATEGORY_RULES.find(([pattern]) => pattern.test(category))?.[1]
  );
}

function stableHash(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Library URLs for a product, rotated by a stable hash of its name
 * and category: the same product always starts from the same photo,
 * while similar products start from different alternatives instead
 * of all sharing one identical image. The modal also rotates
 * through shared results within a run and skips broken downloads.
 */
export function pexelsUrlsForProduct(
  productName: string,
  categoryName?: string
): string[] {
  const group = pexelsGroupForProduct(productName, categoryName);
  if (!group) return [];
  const urls = [...PEXELS_LIBRARY[group]];
  if (urls.length < 2) return urls;
  const offset =
    stableHash(`${categoryName ?? ''}|${productName.trim()}`) % urls.length;
  return [...urls.slice(offset), ...urls.slice(0, offset)];
}

/** Sized rendition the modal downloads and compresses. */
export function pexelsSizedUrl(url: string, width = 800): string {
  return `${url}?auto=compress&cs=tinysrgb&w=${width}`;
}

