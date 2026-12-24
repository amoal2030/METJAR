/**
 * Curated Pexels photo library for automatic product images
 * (2026-12-23, visually audited 2026-12-23). محمد asked for search results like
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
    'https://images.pexels.com/photos/29306505/pexels-photo-29306505.jpeg',
    'https://images.pexels.com/photos/34106240/pexels-photo-34106240.jpeg',
    'https://images.pexels.com/photos/18177324/pexels-photo-18177324.jpeg',
    'https://images.pexels.com/photos/5175629/pexels-photo-5175629.jpeg',
    'https://images.pexels.com/photos/9980749/pexels-photo-9980749.jpeg',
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
    'https://images.pexels.com/photos/36553980/pexels-photo-36553980.jpeg',
    'https://images.pexels.com/photos/35017350/pexels-photo-35017350.jpeg',
    'https://images.pexels.com/photos/11710526/pexels-photo-11710526.jpeg',
    'https://images.pexels.com/photos/36571104/pexels-photo-36571104.jpeg',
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
    'https://images.pexels.com/photos/17569029/pexels-photo-17569029.jpeg',
    'https://images.pexels.com/photos/11914246/pexels-photo-11914246.jpeg',
  ],
  layeredJuice: [
    'https://images.pexels.com/photos/9605300/pexels-photo-9605300.jpeg',
    'https://images.pexels.com/photos/4134389/pexels-photo-4134389.jpeg',
    'https://images.pexels.com/photos/34227836/pexels-photo-34227836.jpeg',
    'https://images.pexels.com/photos/12318617/pexels-photo-12318617.jpeg',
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
    'https://images.pexels.com/photos/12931443/pexels-photo-12931443.jpeg',
    'https://images.pexels.com/photos/33107436/pexels-photo-33107436.jpeg',
    'https://images.pexels.com/photos/33107433/pexels-photo-33107433.jpeg',
    'https://images.pexels.com/photos/21574959/pexels-photo-21574959.jpeg',
    'https://images.pexels.com/photos/5913783/pexels-photo-5913783.jpeg',
    'https://images.pexels.com/photos/30227527/pexels-photo-30227527.jpeg',
    'https://images.pexels.com/photos/4021975/pexels-photo-4021975.jpeg',
  ],
  watermelonJuice: [
    'https://images.pexels.com/photos/8755253/pexels-photo-8755253.jpeg',
    'https://images.pexels.com/photos/19523851/pexels-photo-19523851.jpeg',
    'https://images.pexels.com/photos/11009208/pexels-photo-11009208.jpeg',
    'https://images.pexels.com/photos/12580183/pexels-photo-12580183.jpeg',
  ],
  bananaJuice: [
    'https://images.pexels.com/photos/4051764/pexels-photo-4051764.jpeg',
    'https://images.pexels.com/photos/7491906/pexels-photo-7491906.jpeg',
    'https://images.pexels.com/photos/8230017/pexels-photo-8230017.jpeg',
    'https://images.pexels.com/photos/11583653/pexels-photo-11583653.jpeg',
  ],
  pomegranateJuice: [
    'https://images.pexels.com/photos/18142601/pexels-photo-18142601.jpeg',
    'https://images.pexels.com/photos/20078403/pexels-photo-20078403.jpeg',
    'https://images.pexels.com/photos/34704679/pexels-photo-34704679.jpeg',
  ],
  appleJuice: [
    'https://images.pexels.com/photos/9024809/pexels-photo-9024809.jpeg',
    'https://images.pexels.com/photos/5817625/pexels-photo-5817625.jpeg',
    'https://images.pexels.com/photos/19868700/pexels-photo-19868700.jpeg',
    'https://images.pexels.com/photos/7377093/pexels-photo-7377093.jpeg',
  ],
  fruitJuice: [
    'https://images.pexels.com/photos/19868700/pexels-photo-19868700.jpeg',
    'https://images.pexels.com/photos/17612820/pexels-photo-17612820.jpeg',
    'https://images.pexels.com/photos/5947076/pexels-photo-5947076.jpeg',
    'https://images.pexels.com/photos/7377093/pexels-photo-7377093.jpeg',
    'https://images.pexels.com/photos/10277954/pexels-photo-10277954.jpeg',
    'https://images.pexels.com/photos/14454427/pexels-photo-14454427.jpeg',
    'https://images.pexels.com/photos/11009217/pexels-photo-11009217.jpeg',
    'https://images.pexels.com/photos/4134389/pexels-photo-4134389.jpeg',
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
  // Karak/Adani/milk tea is pale and creamy — never the dark plain
  // tea above (محمد screenshot 2026-12-24: حليب كرك/عدني/شاي حليب
  // all showed dark red tea). Visually audited 2026-12-24.
  milkTea: [
    'https://images.pexels.com/photos/37186989/pexels-photo-37186989.jpeg',
    'https://images.pexels.com/photos/12865880/pexels-photo-12865880.jpeg',
    'https://images.pexels.com/photos/5947062/pexels-photo-5947062.jpeg',
    'https://images.pexels.com/photos/29650995/pexels-photo-29650995.jpeg',
    'https://images.pexels.com/photos/37146476/pexels-photo-37146476.jpeg',
  ],
  // نسكافيه حليب/كابتشينو/لاتيه: milky coffee with foam/latte art.
  coffeeMilk: [
    'https://images.pexels.com/photos/2112749/pexels-photo-2112749.jpeg',
    'https://images.pexels.com/photos/30853713/pexels-photo-30853713.jpeg',
    'https://images.pexels.com/photos/15268786/pexels-photo-15268786.jpeg',
    'https://images.pexels.com/photos/25841519/pexels-photo-25841519.jpeg',
  ],
  // نسكافيه سادة/إسبريسو: dark coffee, no milk foam.
  coffeeBlack: [
    'https://images.pexels.com/photos/18604200/pexels-photo-18604200.jpeg',
    'https://images.pexels.com/photos/1191136/pexels-photo-1191136.jpeg',
    'https://images.pexels.com/photos/2183027/pexels-photo-2183027.jpeg',
    'https://images.pexels.com/photos/34243157/pexels-photo-34243157.jpeg',
  ],
  cola: [
    'https://images.pexels.com/photos/8880727/pexels-photo-8880727.jpeg',
    'https://images.pexels.com/photos/8879611/pexels-photo-8879611.jpeg',
    'https://images.pexels.com/photos/34490423/pexels-photo-34490423.jpeg',
    'https://images.pexels.com/photos/34418065/pexels-photo-34418065.jpeg',
    'https://images.pexels.com/photos/34385014/pexels-photo-34385014.jpeg',
    'https://images.pexels.com/photos/34490422/pexels-photo-34490422.jpeg',
    'https://images.pexels.com/photos/34490421/pexels-photo-34490421.jpeg',
  ],
  water: [
    'https://images.pexels.com/photos/14660081/pexels-photo-14660081.jpeg',
    'https://images.pexels.com/photos/6487129/pexels-photo-6487129.jpeg',
    'https://images.pexels.com/photos/9822685/pexels-photo-9822685.jpeg',
    'https://images.pexels.com/photos/3016561/pexels-photo-3016561.jpeg',
  ],
  pastryCheese: [
    'https://images.pexels.com/photos/33637693/pexels-photo-33637693.jpeg',
    'https://images.pexels.com/photos/16406490/pexels-photo-16406490.jpeg',
    'https://images.pexels.com/photos/725993/pexels-photo-725993.jpeg',
    'https://images.pexels.com/photos/25916394/pexels-photo-25916394.jpeg',
    'https://images.pexels.com/photos/18330970/pexels-photo-18330970.jpeg',
    'https://images.pexels.com/photos/10885316/pexels-photo-10885316.jpeg',
    'https://images.pexels.com/photos/5419305/pexels-photo-5419305.jpeg',
  ],
  croissant: [
    'https://images.pexels.com/photos/15738016/pexels-photo-15738016.jpeg',
    'https://images.pexels.com/photos/15738010/pexels-photo-15738010/free-photo-of-piastre-croissant-brioche-fotografia-di-cibo.jpeg',
    'https://images.pexels.com/photos/35565554/pexels-photo-35565554/free-photo-of-detailweergave-van-goudbruine-versgebakken-croissants.jpeg',
    'https://images.pexels.com/photos/15738011/pexels-photo-15738011/free-photo-of-close-up-of-cut-fresh-croissant.jpeg',
    'https://images.pexels.com/photos/4828357/pexels-photo-4828357.jpeg',
  ],
  pastry: [
    'https://images.pexels.com/photos/5639253/pexels-photo-5639253.jpeg',
    'https://images.pexels.com/photos/32592735/pexels-photo-32592735.jpeg',
    'https://images.pexels.com/photos/12335533/pexels-photo-12335533.jpeg',
    'https://images.pexels.com/photos/32592720/pexels-photo-32592720.jpeg',
    'https://images.pexels.com/photos/5175622/pexels-photo-5175622.jpeg',
    'https://images.pexels.com/photos/25916394/pexels-photo-25916394.jpeg',
    'https://images.pexels.com/photos/5419305/pexels-photo-5419305.jpeg',
    'https://images.pexels.com/photos/725993/pexels-photo-725993.jpeg',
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
    'https://images.pexels.com/photos/28936957/pexels-photo-28936957.jpeg',
    'https://images.pexels.com/photos/39551170/pexels-photo-39551170.jpeg',
    'https://images.pexels.com/photos/28936951/pexels-photo-28936951.jpeg',
    'https://images.pexels.com/photos/14930724/pexels-photo-14930724.jpeg',
    'https://images.pexels.com/photos/15813476/pexels-photo-15813476.jpeg',
    'https://images.pexels.com/photos/262961/pexels-photo-262961.jpeg',
  ],
  burgerChicken: [
    'https://images.pexels.com/photos/13522852/pexels-photo-13522852.jpeg',
    'https://images.pexels.com/photos/7963093/pexels-photo-7963093.jpeg',
  ],
  burger: [
    'https://images.pexels.com/photos/20500134/pexels-photo-20500134.jpeg',
    'https://images.pexels.com/photos/10500520/pexels-photo-10500520.jpeg',
    'https://images.pexels.com/photos/12031042/pexels-photo-12031042.jpeg',
    'https://images.pexels.com/photos/18743151/pexels-photo-18743151.jpeg',
    'https://images.pexels.com/photos/15476360/pexels-photo-15476360.jpeg',
    'https://images.pexels.com/photos/8879363/pexels-photo-8879363.jpeg',
    'https://images.pexels.com/photos/30500748/pexels-photo-30500748.jpeg',
    'https://images.pexels.com/photos/9814561/pexels-photo-9814561.jpeg',
  ],
  kebab: [
    'https://images.pexels.com/photos/5191852/pexels-photo-5191852.jpeg',
    'https://images.pexels.com/photos/18330988/pexels-photo-18330988.jpeg',
    'https://images.pexels.com/photos/18330986/pexels-photo-18330986.jpeg',
    'https://images.pexels.com/photos/29358856/pexels-photo-29358856.jpeg',
    'https://images.pexels.com/photos/5191850/pexels-photo-5191850.jpeg',
    'https://images.pexels.com/photos/18330996/pexels-photo-18330996.jpeg',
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
    'https://images.pexels.com/photos/36570436/pexels-photo-36570436.jpeg',
    'https://images.pexels.com/photos/18698230/pexels-photo-18698230.jpeg',
    'https://images.pexels.com/photos/32640293/pexels-photo-32640293.jpeg',
    'https://images.pexels.com/photos/4899824/pexels-photo-4899824.jpeg',
    'https://images.pexels.com/photos/15519314/pexels-photo-15519314.jpeg',
    'https://images.pexels.com/photos/9500275/pexels-photo-9500275.jpeg',
    'https://images.pexels.com/photos/36750242/pexels-photo-36750242.jpeg',
  ],
  hummus: [
    'https://images.pexels.com/photos/6252676/pexels-photo-6252676.jpeg',
    'https://images.pexels.com/photos/11842140/pexels-photo-11842140.jpeg',
    'https://images.pexels.com/photos/6252718/pexels-photo-6252718.jpeg',
    'https://images.pexels.com/photos/6252728/pexels-photo-6252728.jpeg',
  ],
  garlicSauce: [
    'https://images.pexels.com/photos/6262162/pexels-photo-6262162.jpeg',
    'https://images.pexels.com/photos/14930577/pexels-photo-14930577.jpeg',
    'https://images.pexels.com/photos/5191819/pexels-photo-5191819.jpeg',
    'https://images.pexels.com/photos/6252718/pexels-photo-6252718.jpeg',
  ],
  cucumberYogurt: [
    'https://images.pexels.com/photos/14930577/pexels-photo-14930577.jpeg',
    'https://images.pexels.com/photos/5191819/pexels-photo-5191819.jpeg',
    'https://images.pexels.com/photos/6327667/pexels-photo-6327667.jpeg',
    'https://images.pexels.com/photos/4519053/pexels-photo-4519053.jpeg',
  ],
  vegetableStew: [
    'https://images.pexels.com/photos/16699418/pexels-photo-16699418.jpeg',
    'https://images.pexels.com/photos/13788766/pexels-photo-13788766.jpeg',
    'https://images.pexels.com/photos/7189417/pexels-photo-7189417.jpeg',
    'https://images.pexels.com/photos/4396256/pexels-photo-4396256.jpeg',
    'https://images.pexels.com/photos/7027213/pexels-photo-7027213.jpeg',
    'https://images.pexels.com/photos/2116092/pexels-photo-2116092.jpeg',
  ],
  hibiscusJuice: [
    'https://images.pexels.com/photos/38293144/pexels-photo-38293144.jpeg',
    'https://images.pexels.com/photos/38293145/pexels-photo-38293145.jpeg',
    'https://images.pexels.com/photos/18142601/pexels-photo-18142601.jpeg',
    'https://images.pexels.com/photos/8679150/pexels-photo-8679150.jpeg',
  ],
  berryJuice: [
    'https://images.pexels.com/photos/6678631/pexels-photo-6678631.jpeg',
    'https://images.pexels.com/photos/890686/pexels-photo-890686.jpeg',
    'https://images.pexels.com/photos/8679150/pexels-photo-8679150.jpeg',
    'https://images.pexels.com/photos/18142601/pexels-photo-18142601.jpeg',
  ],
  guavaJuice: [
    'https://images.pexels.com/photos/33865733/pexels-photo-33865733.jpeg',
    'https://images.pexels.com/photos/7937494/pexels-photo-7937494.jpeg',
    'https://images.pexels.com/photos/6990114/pexels-photo-6990114.jpeg',
  ],
  kiwiJuice: [
    'https://images.pexels.com/photos/7937494/pexels-photo-7937494.jpeg',
    'https://images.pexels.com/photos/7937397/pexels-photo-7937397.jpeg',
    'https://images.pexels.com/photos/8228301/pexels-photo-8228301.jpeg',
  ],
  pineappleJuice: [
    'https://images.pexels.com/photos/11009200/pexels-photo-11009200.jpeg',
    'https://images.pexels.com/photos/8230027/pexels-photo-8230027.jpeg',
    'https://images.pexels.com/photos/32472084/pexels-photo-32472084.jpeg',
    'https://images.pexels.com/photos/5146439/pexels-photo-5146439.jpeg',
  ],
  melonJuice: [
    'https://images.pexels.com/photos/18664060/pexels-photo-18664060.jpeg',
    'https://images.pexels.com/photos/8146360/pexels-photo-8146360.jpeg',
    'https://images.pexels.com/photos/11009208/pexels-photo-11009208.jpeg',
  ],
  beetrootJuice: [
    'https://images.pexels.com/photos/4958790/pexels-photo-4958790.jpeg',
    'https://images.pexels.com/photos/18142601/pexels-photo-18142601.jpeg',
    'https://images.pexels.com/photos/8679150/pexels-photo-8679150.jpeg',
  ],
  chickenWrap: [
    'https://images.pexels.com/photos/5175629/pexels-photo-5175629.jpeg',
    'https://images.pexels.com/photos/9980749/pexels-photo-9980749.jpeg',
    'https://images.pexels.com/photos/29535635/pexels-photo-29535635.jpeg',
    'https://images.pexels.com/photos/461198/pexels-photo-461198.jpeg',
  ],
  fishSandwich: [
    'https://images.pexels.com/photos/17180505/pexels-photo-17180505.jpeg',
    'https://images.pexels.com/photos/398259/pexels-photo-398259.jpeg',
    'https://images.pexels.com/photos/9180209/pexels-photo-9180209.jpeg',
  ],
  shawarmaPlate: [
    'https://images.pexels.com/photos/4899787/pexels-photo-4899787.jpeg',
    'https://images.pexels.com/photos/4899802/pexels-photo-4899802.jpeg',
    'https://images.pexels.com/photos/7564714/pexels-photo-7564714.jpeg',
    'https://images.pexels.com/photos/8018080/pexels-photo-8018080.jpeg',
    'https://images.pexels.com/photos/18177329/pexels-photo-18177329.jpeg',
  ],
  manakish: [
    'https://images.pexels.com/photos/5639253/pexels-photo-5639253.jpeg',
    'https://images.pexels.com/photos/32592735/pexels-photo-32592735.jpeg',
    'https://images.pexels.com/photos/12335533/pexels-photo-12335533.jpeg',
    'https://images.pexels.com/photos/32592720/pexels-photo-32592720.jpeg',
    'https://images.pexels.com/photos/5175622/pexels-photo-5175622.jpeg',
    'https://images.pexels.com/photos/32592725/pexels-photo-32592725.jpeg',
    'https://images.pexels.com/photos/30028938/pexels-photo-30028938.jpeg',
  ],
  labnehPastry: [
    'https://images.pexels.com/photos/32592720/pexels-photo-32592720.jpeg',
    'https://images.pexels.com/photos/5639253/pexels-photo-5639253.jpeg',
    'https://images.pexels.com/photos/12335533/pexels-photo-12335533.jpeg',
    'https://images.pexels.com/photos/10885316/pexels-photo-10885316.jpeg',
    'https://images.pexels.com/photos/25916394/pexels-photo-25916394.jpeg'
  ],
  spinachPastry: [
    'https://images.pexels.com/photos/5419305/pexels-photo-5419305.jpeg',
    'https://images.pexels.com/photos/5419290/pexels-photo-5419290.jpeg',
    'https://images.pexels.com/photos/20182339/pexels-photo-20182339.jpeg',
    'https://images.pexels.com/photos/6072095/pexels-photo-6072095.jpeg',
  ],
  meatPastry: [
    'https://images.pexels.com/photos/10790950/pexels-photo-10790950.jpeg',
    'https://images.pexels.com/photos/7368040/pexels-photo-7368040.jpeg',
    'https://images.pexels.com/photos/25916394/pexels-photo-25916394.jpeg'
  ],
  falafel: [
    'https://images.pexels.com/photos/6546021/pexels-photo-6546021.jpeg',
    'https://images.pexels.com/photos/6546033/pexels-photo-6546033.jpeg',
    'https://images.pexels.com/photos/6546024/pexels-photo-6546024.jpeg',
    'https://images.pexels.com/photos/6546034/pexels-photo-6546034.jpeg',
    'https://images.pexels.com/photos/13778597/pexels-photo-13778597.jpeg',
    'https://images.pexels.com/photos/2089730/pexels-photo-2089730.jpeg',
    'https://images.pexels.com/photos/13778563/pexels-photo-13778563.jpeg',
    'https://images.pexels.com/photos/6275121/pexels-photo-6275121.jpeg',
  ],
  fries: [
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
    'https://images.pexels.com/photos/30346820/pexels-photo-30346820.jpeg',
    'https://images.pexels.com/photos/12540688/pexels-photo-12540688.png',
    'https://images.pexels.com/photos/12540686/pexels-photo-12540686.png',
    'https://images.pexels.com/photos/12540675/pexels-photo-12540675.png',
  ],
  chickenSandwich: [
    'https://images.pexels.com/photos/6896379/pexels-photo-6896379.jpeg',
    'https://images.pexels.com/photos/14332864/pexels-photo-14332864.jpeg',
    'https://images.pexels.com/photos/8183569/pexels-photo-8183569.jpeg',
  ],
  sandwich: [
    'https://images.pexels.com/photos/12540688/pexels-photo-12540688.png',
    'https://images.pexels.com/photos/18020338/pexels-photo-18020338.jpeg',
    'https://images.pexels.com/photos/12540686/pexels-photo-12540686.png',
    'https://images.pexels.com/photos/30346820/pexels-photo-30346820.jpeg',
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
    'https://images.pexels.com/photos/36691304/pexels-photo-36691304.jpeg',
    'https://images.pexels.com/photos/6262158/pexels-photo-6262158.jpeg',
    'https://images.pexels.com/photos/6419632/pexels-photo-6419632.jpeg',
    'https://images.pexels.com/photos/6419685/pexels-photo-6419685.jpeg',
    'https://images.pexels.com/photos/6419631/pexels-photo-6419631.jpeg',
    'https://images.pexels.com/photos/6419626/pexels-photo-6419626.jpeg',
    'https://images.pexels.com/photos/6419624/pexels-photo-6419624.jpeg',
    'https://images.pexels.com/photos/15794034/pexels-photo-15794034.jpeg',
  ],
  iceCream: [
    'https://images.pexels.com/photos/20446417/pexels-photo-20446417.jpeg',
    'https://images.pexels.com/photos/20446415/pexels-photo-20446415.jpeg',
    'https://images.pexels.com/photos/7761791/pexels-photo-7761791.jpeg',
    'https://images.pexels.com/photos/6063321/pexels-photo-6063321.jpeg',
  ],
  salad: [
    'https://images.pexels.com/photos/4198015/pexels-photo-4198015.jpeg',
    'https://images.pexels.com/photos/4519053/pexels-photo-4519053.jpeg',
    'https://images.pexels.com/photos/4519047/pexels-photo-4519047.jpeg',
    'https://images.pexels.com/photos/370015/pexels-photo-370015.jpeg',
    'https://images.pexels.com/photos/6327667/pexels-photo-6327667.jpeg',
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
  // Expanded 2026-12-24 (محمد: keep Pexels, widen the library):
  // Saudi/cafe/restaurant/store types, visually audited, verified.
  arabicCoffee: [
    'https://images.pexels.com/photos/12033366/pexels-photo-12033366.jpeg',
    'https://images.pexels.com/photos/5842940/pexels-photo-5842940.jpeg',
    'https://images.pexels.com/photos/5988434/pexels-photo-5988434.jpeg',
  ],
  turkishCoffee: [
    'https://images.pexels.com/photos/3652513/pexels-photo-3652513.jpeg',
    'https://images.pexels.com/photos/11376048/pexels-photo-11376048.jpeg',
    'https://images.pexels.com/photos/36535203/pexels-photo-36535203.jpeg',
  ],
  v60Coffee: [
    'https://images.pexels.com/photos/22873655/pexels-photo-22873655.jpeg',
    'https://images.pexels.com/photos/8742029/pexels-photo-8742029.jpeg',
    'https://images.pexels.com/photos/8004623/pexels-photo-8004623.jpeg',
  ],
  chemexCoffee: [
    'https://images.pexels.com/photos/6660458/pexels-photo-6660458.jpeg',
    'https://images.pexels.com/photos/35824254/pexels-photo-35824254.jpeg',
    'https://images.pexels.com/photos/5851726/pexels-photo-5851726.jpeg',
  ],
  americano: [
    'https://images.pexels.com/photos/12821518/pexels-photo-12821518.jpeg',
    'https://images.pexels.com/photos/4736078/pexels-photo-4736078.jpeg',
    'https://images.pexels.com/photos/18329448/pexels-photo-18329448.jpeg',
  ],
  mocha: [
    'https://images.pexels.com/photos/11812428/pexels-photo-11812428.jpeg',
    'https://images.pexels.com/photos/13735969/pexels-photo-13735969.jpeg',
    'https://images.pexels.com/photos/9823577/pexels-photo-9823577.jpeg',
  ],
  matcha: [
    'https://images.pexels.com/photos/14430999/pexels-photo-14430999.jpeg',
    'https://images.pexels.com/photos/28893064/pexels-photo-28893064.jpeg',
    'https://images.pexels.com/photos/17366784/pexels-photo-17366784.jpeg',
  ],
  hotChocolate: [
    'https://images.pexels.com/photos/6119123/pexels-photo-6119123.jpeg',
    'https://images.pexels.com/photos/9622549/pexels-photo-9622549.jpeg',
    'https://images.pexels.com/photos/3551717/pexels-photo-3551717.png',
  ],
  icedCoffee: [
    'https://images.pexels.com/photos/31722929/pexels-photo-31722929.jpeg',
    'https://images.pexels.com/photos/23911088/pexels-photo-23911088.jpeg',
    'https://images.pexels.com/photos/7937419/pexels-photo-7937419.jpeg',
  ],
  icedTea: [
    'https://images.pexels.com/photos/31664024/pexels-photo-31664024.jpeg',
    'https://images.pexels.com/photos/37981025/pexels-photo-37981025.jpeg',
    'https://images.pexels.com/photos/11622962/pexels-photo-11622962.jpeg',
  ],
  mojito: [
    'https://images.pexels.com/photos/15153394/pexels-photo-15153394.jpeg',
    'https://images.pexels.com/photos/33722454/pexels-photo-33722454.jpeg',
    'https://images.pexels.com/photos/4051263/pexels-photo-4051263.jpeg',
  ],
  smoothie: [
    'https://images.pexels.com/photos/8813997/pexels-photo-8813997.jpeg',
    'https://images.pexels.com/photos/8230022/pexels-photo-8230022.jpeg',
    'https://images.pexels.com/photos/6678631/pexels-photo-6678631.jpeg',
  ],
  basbousa: [
    'https://images.pexels.com/photos/10865897/pexels-photo-10865897.jpeg',
    'https://images.pexels.com/photos/10865905/pexels-photo-10865905.jpeg',
    'https://images.pexels.com/photos/29012090/pexels-photo-29012090.jpeg',
  ],
  ummAli: [
    'https://images.pexels.com/photos/38954952/pexels-photo-38954952.jpeg',
    'https://images.pexels.com/photos/29177191/pexels-photo-29177191.jpeg',
    'https://images.pexels.com/photos/10865897/pexels-photo-10865897.jpeg',
  ],
  cheesecake: [
    'https://images.pexels.com/photos/13344198/pexels-photo-13344198.jpeg',
    'https://images.pexels.com/photos/13020799/pexels-photo-13020799.jpeg',
    'https://images.pexels.com/photos/7451887/pexels-photo-7451887.jpeg',
  ],
  brownie: [
    'https://images.pexels.com/photos/9109725/pexels-photo-9109725.jpeg',
    'https://images.pexels.com/photos/37148593/pexels-photo-37148593.jpeg',
    'https://images.pexels.com/photos/31780664/pexels-photo-31780664.jpeg',
  ],
  cookies: [
    'https://images.pexels.com/photos/17028187/pexels-photo-17028187.jpeg',
    'https://images.pexels.com/photos/30759934/pexels-photo-30759934.jpeg',
    'https://images.pexels.com/photos/5436475/pexels-photo-5436475.jpeg',
  ],
  donut: [
    'https://images.pexels.com/photos/6193929/pexels-photo-6193929.jpeg',
    'https://images.pexels.com/photos/3274104/pexels-photo-3274104.jpeg',
    'https://images.pexels.com/photos/4425743/pexels-photo-4425743.jpeg',
  ],
  pancake: [
    'https://images.pexels.com/photos/17165552/pexels-photo-17165552.jpeg',
    'https://images.pexels.com/photos/11842149/pexels-photo-11842149.jpeg',
    'https://images.pexels.com/photos/2732663/pexels-photo-2732663.jpeg',
  ],
  waffle: [
    'https://images.pexels.com/photos/374092/pexels-photo-374092.jpeg',
    'https://images.pexels.com/photos/5711391/pexels-photo-5711391.jpeg',
    'https://images.pexels.com/photos/7937489/pexels-photo-7937489.jpeg',
  ],
  dates: [
    'https://images.pexels.com/photos/31717524/pexels-photo-31717524.jpeg',
    'https://images.pexels.com/photos/5510127/pexels-photo-5510127.jpeg',
    'https://images.pexels.com/photos/36710306/pexels-photo-36710306.jpeg',
  ],
  honey: [
    'https://images.pexels.com/photos/5634212/pexels-photo-5634212.jpeg',
    'https://images.pexels.com/photos/5634207/pexels-photo-5634207.jpeg',
    'https://images.pexels.com/photos/8140790/pexels-photo-8140790.jpeg',
  ],
  nuts: [
    'https://images.pexels.com/photos/18301125/pexels-photo-18301125.jpeg',
    'https://images.pexels.com/photos/8845083/pexels-photo-8845083.jpeg',
    'https://images.pexels.com/photos/14627184/pexels-photo-14627184.jpeg',
  ],
  chocolate: [
    'https://images.pexels.com/photos/6167337/pexels-photo-6167337.jpeg',
    'https://images.pexels.com/photos/4113333/pexels-photo-4113333.jpeg',
    'https://images.pexels.com/photos/4110102/pexels-photo-4110102.jpeg',
  ],
  bread: [
    'https://images.pexels.com/photos/30785707/pexels-photo-30785707.jpeg',
    'https://images.pexels.com/photos/26774456/pexels-photo-26774456.jpeg',
    'https://images.pexels.com/photos/3850997/pexels-photo-3850997.jpeg',
  ],
  cheeseBoard: [
    'https://images.pexels.com/photos/34621125/pexels-photo-34621125.jpeg',
    'https://images.pexels.com/photos/34621127/pexels-photo-34621127.jpeg',
    'https://images.pexels.com/photos/34621129/pexels-photo-34621129.jpeg',
  ],
  kabsa: [
    'https://images.pexels.com/photos/17696653/pexels-photo-17696653.jpeg',
    'https://images.pexels.com/photos/17650170/pexels-photo-17650170.jpeg',
    'https://images.pexels.com/photos/1633564/pexels-photo-1633564.jpeg',
  ],
  mandi: [
    'https://images.pexels.com/photos/7426867/pexels-photo-7426867.jpeg',
    'https://images.pexels.com/photos/18698236/pexels-photo-18698236.jpeg',
    'https://images.pexels.com/photos/18698232/pexels-photo-18698232.jpeg',
  ],
  lambRice: [
    'https://images.pexels.com/photos/36984950/pexels-photo-36984950.jpeg',
    'https://images.pexels.com/photos/17696657/pexels-photo-17696657.jpeg',
    'https://images.pexels.com/photos/36984985/pexels-photo-36984985.jpeg',
  ],
  risotto: [
    'https://images.pexels.com/photos/31779538/pexels-photo-31779538.jpeg',
    'https://images.pexels.com/photos/28503604/pexels-photo-28503604.jpeg',
    'https://images.pexels.com/photos/7636383/pexels-photo-7636383.jpeg',
  ],
  steak: [
    'https://images.pexels.com/photos/8764748/pexels-photo-8764748.jpeg',
    'https://images.pexels.com/photos/36555149/pexels-photo-36555149.jpeg',
    'https://images.pexels.com/photos/6542794/pexels-photo-6542794.jpeg',
  ],
  salmon: [
    'https://images.pexels.com/photos/16845479/pexels-photo-16845479.jpeg',
    'https://images.pexels.com/photos/5639482/pexels-photo-5639482.jpeg',
    'https://images.pexels.com/photos/12431192/pexels-photo-12431192.jpeg',
  ],
  calamari: [
    'https://images.pexels.com/photos/4669276/pexels-photo-4669276.jpeg',
    'https://images.pexels.com/photos/4181933/pexels-photo-4181933.jpeg',
    'https://images.pexels.com/photos/32153517/pexels-photo-32153517.jpeg',
  ],
  sushi: [
    'https://images.pexels.com/photos/8951498/pexels-photo-8951498.jpeg',
    'https://images.pexels.com/photos/34759438/pexels-photo-34759438.jpeg',
    'https://images.pexels.com/photos/4071381/pexels-photo-4071381.jpeg',
  ],
  ramen: [
    'https://images.pexels.com/photos/31264126/pexels-photo-31264126.jpeg',
    'https://images.pexels.com/photos/31302296/pexels-photo-31302296.jpeg',
    'https://images.pexels.com/photos/31393431/pexels-photo-31393431.jpeg',
  ],
  noodles: [
    'https://images.pexels.com/photos/30506291/pexels-photo-30506291.jpeg',
    'https://images.pexels.com/photos/8108015/pexels-photo-8108015.jpeg',
    'https://images.pexels.com/photos/34599518/pexels-photo-34599518.png',
  ],
  tacos: [
    'https://images.pexels.com/photos/35691373/pexels-photo-35691373.jpeg',
    'https://images.pexels.com/photos/7613558/pexels-photo-7613558.jpeg',
    'https://images.pexels.com/photos/5836432/pexels-photo-5836432.jpeg',
  ],
  burrito: [
    'https://images.pexels.com/photos/5848057/pexels-photo-5848057.jpeg',
    'https://images.pexels.com/photos/10932755/pexels-photo-10932755.jpeg',
    'https://images.pexels.com/photos/27603260/pexels-photo-27603260.jpeg',
  ],
  quesadilla: [
    'https://images.pexels.com/photos/32351726/pexels-photo-32351726.jpeg',
    'https://images.pexels.com/photos/32351728/pexels-photo-32351728.jpeg',
    'https://images.pexels.com/photos/11897530/pexels-photo-11897530.jpeg',
  ],
  nachos: [
    'https://images.pexels.com/photos/12557551/pexels-photo-12557551.jpeg',
    'https://images.pexels.com/photos/1640772/pexels-photo-1640772.jpeg',
    'https://images.pexels.com/photos/9650080/pexels-photo-9650080.jpeg',
  ],
  fattoush: [
    'https://images.pexels.com/photos/36367569/pexels-photo-36367569.jpeg',
    'https://images.pexels.com/photos/36879177/pexels-photo-36879177.jpeg',
    'https://images.pexels.com/photos/29259119/pexels-photo-29259119.jpeg',
  ],
  tabbouleh: [
    'https://images.pexels.com/photos/5191811/pexels-photo-5191811.jpeg',
    'https://images.pexels.com/photos/15832880/pexels-photo-15832880.jpeg',
    'https://images.pexels.com/photos/5191816/pexels-photo-5191816.jpeg',
  ],
  grapeLeaves: [
    'https://images.pexels.com/photos/20350159/pexels-photo-20350159.jpeg',
    'https://images.pexels.com/photos/26627784/pexels-photo-26627784.jpeg',
    'https://images.pexels.com/photos/31928141/pexels-photo-31928141.jpeg',
  ],
  samosa: [
    'https://images.pexels.com/photos/31862433/pexels-photo-31862433.jpeg',
    'https://images.pexels.com/photos/8625953/pexels-photo-8625953.jpeg',
    'https://images.pexels.com/photos/21078315/pexels-photo-21078315.jpeg',
  ],
  kibbeh: [
    'https://images.pexels.com/photos/10837799/pexels-photo-10837799.jpeg',
    'https://images.pexels.com/photos/14883756/pexels-photo-14883756.jpeg',
    'https://images.pexels.com/photos/8360249/pexels-photo-8360249.jpeg',
  ],
  mutabal: [
    'https://images.pexels.com/photos/30502806/pexels-photo-30502806.jpeg',
    'https://images.pexels.com/photos/20157653/pexels-photo-20157653.jpeg',
    'https://images.pexels.com/photos/14774982/pexels-photo-14774982.jpeg',
  ],
  babaGanoush: [
    'https://images.pexels.com/photos/36879175/pexels-photo-36879175.jpeg',
    'https://images.pexels.com/photos/5191845/pexels-photo-5191845.jpeg',
    'https://images.pexels.com/photos/5191817/pexels-photo-5191817.jpeg',
  ],
  lentilSoup: [
    'https://images.pexels.com/photos/29850843/pexels-photo-29850843.jpeg',
    'https://images.pexels.com/photos/40135526/pexels-photo-40135526.jpeg',
    'https://images.pexels.com/photos/14774458/pexels-photo-14774458.jpeg',
  ],
  shakshuka: [
    'https://images.pexels.com/photos/6275109/pexels-photo-6275109.jpeg',
    'https://images.pexels.com/photos/6275166/pexels-photo-6275166.jpeg',
    'https://images.pexels.com/photos/35672950/pexels-photo-35672950.jpeg',
  ],
  foul: [
    'https://images.pexels.com/photos/5191842/pexels-photo-5191842.jpeg',
    'https://images.pexels.com/photos/5191847/pexels-photo-5191847.jpeg',
    'https://images.pexels.com/photos/7792102/pexels-photo-7792102.jpeg',
  ],
  omelette: [
    'https://images.pexels.com/photos/17198757/pexels-photo-17198757.jpeg',
    'https://images.pexels.com/photos/10934498/pexels-photo-10934498.jpeg',
    'https://images.pexels.com/photos/16269883/pexels-photo-16269883.jpeg',
  ],
  avocadoToast: [
    'https://images.pexels.com/photos/4451872/pexels-photo-4451872.jpeg',
    'https://images.pexels.com/photos/4451862/pexels-photo-4451862.jpeg',
    'https://images.pexels.com/photos/1824353/pexels-photo-1824353.jpeg',
  ],
  toast: [
    'https://images.pexels.com/photos/4394139/pexels-photo-4394139.jpeg',
    'https://images.pexels.com/photos/12540699/pexels-photo-12540699.png',
    'https://images.pexels.com/photos/12540684/pexels-photo-12540684.png',
  ],
} as const;

/**
 * Product-name rules, most specific first. The category breaks ties
 * the name cannot («طبقات» is a layered juice only in juices).
 */
const PRODUCT_RULES: Array<[RegExp, PexelsGroup]> = [
  // Expanded types, exact before generic (2026-12-24).
  [/قهوة عربية|قهوة سعودية|دلة/, 'arabicCoffee'],
  [/قهوة تركية/, 'turkishCoffee'],
  [/v60|في ستين|قهوة مقطرة|تقطير/i, 'v60Coffee'],
  [/كيمكس|chemex/i, 'chemexCoffee'],
  [/أمريكانو|امريكانو|americano/i, 'americano'],
  [/ماتشا|matcha/i, 'matcha'],
  [/هوت تشوكليت|شوكولاتة ساخنة|كاكاو ساخن/, 'hotChocolate'],
  [/موكا|mocha/i, 'mocha'],
  [/قهوة مثلجة|آيس لاتيه|ايس لاتيه|كولد برو|iced coffee/i, 'icedCoffee'],
  [/آيس تي|ايس تي|شاي مثلج|iced tea/i, 'icedTea'],
  [/موهيتو|ليمون نعناع|mojito/i, 'mojito'],
  [/بسبوسة/, 'basbousa'],
  [/أم علي|ام علي/, 'ummAli'],
  [/تشيز كيك|تشيزكيك|cheesecake/i, 'cheesecake'],
  [/براوني/, 'brownie'],
  [/كوكيز|بسكويت/, 'cookies'],
  [/دونات|دونتس/, 'donut'],
  [/بان كيك|بانكيك/, 'pancake'],
  [/وافل/, 'waffle'],
  [/كبسة/, 'kabsa'],
  [/مندي/, 'mandi'],
  [/مظبي|حنيذ|مشخول|مدفون|زربيان/, 'lambRice'],
  [/جريش|قرصان|مرقوق|سليق|عصيدة/, 'lentilSoup'],
  [/ريزوتو/, 'risotto'],
  [/ستيك|شريحة لحم/, 'steak'],
  [/سوشي|ماكي|نيغيري/, 'sushi'],
  [/سلمون|سالمون/, 'salmon'],
  [/كالاماري|حبار/, 'calamari'],
  [/رامن/, 'ramen'],
  [/نودلز|اندومي|إندومي/, 'noodles'],
  [/تاكو/, 'tacos'],
  [/بوريتو/, 'burrito'],
  [/كاساديا|كساديا/, 'quesadilla'],
  [/ناتشوز/, 'nachos'],
  [/فتوش/, 'fattoush'],
  [/تبولة/, 'tabbouleh'],
  [/ورق عنب|يالنجي|دولمة/, 'grapeLeaves'],
  [/سمبوسة|سمبوسك/, 'samosa'],
  [/كبة/, 'kibbeh'],
  [/بابا غنوج|بابا غنّوج/, 'babaGanoush'],
  [/متبل/, 'mutabal'],
  [/شوربة عدس|عدس/, 'lentilSoup'],
  [/شكشوكة/, 'shakshuka'],
  [/فول|قلابة|مدمس/, 'foul'],
  [/أومليت|اومليت|عجة/, 'omelette'],
  [/أفوكادو توست|افوكادو توست|توست أفوكادو/, 'avocadoToast'],
  [/توست/, 'toast'],
  [/سموذي/, 'smoothie'],
  // Specific dishes first: a bare category guess is what put garlic
  // sauce on a sandwich photo and cucumber-yogurt on a grill platter
  // (محمد screenshot 2026-12-23).
  [/ثوم|صوص/, 'garlicSauce'],
  [/خيار باللبن|خيار.*لبن/, 'cucumberYogurt'],
  [/مشكل خضار|بامية|ملوخية|مسقعة|مشكل فرن/, 'vegetableStew'],
  [/بطاطس/, 'fries'],
  [/صحن عربي|شرحات/, 'shawarmaPlate'],
  [/كركديه/, 'hibiscusJuice'],
  [/فيمتو|تانج/, 'berryJuice'],
  [/شمندر/, 'beetrootJuice'],
  [/شمام/, 'melonJuice'],
  [/جوافة/, 'guavaJuice'],
  [/كيوي/, 'kiwiJuice'],
  [/أناناس|اناناس/, 'pineappleJuice'],
  [/فافخينة|عرايسي/, 'layeredJuice'],
  [/عور قلب/, 'berryJuice'],
  [/أصفهاني|اصفهاني|كوكتيل/, 'fruitJuice'],
  [/طبقات/, 'layeredJuice'],
  [/أفوكادو|افوكادو/, 'avocadoJuice'],
  [/مانجو/, 'mangoJuice'],
  [/فراولة/, 'strawberryJuice'],
  [/حبحب|بطيخ/, 'watermelonJuice'],
  [/رمان/, 'pomegranateJuice'],
  [/(^|\s)موز(\s|$|حليب)/, 'bananaJuice'], // not موزاريلا
  [/زنجبيل ليمون|ليمون/, 'lemonade'],
  [/برتقال/, 'orangeJuice'],
  [/تفاح/, 'appleJuice'],
  [/بيتزا.*بيبروني|بيبروني/, 'pizzaPepperoni'],
  [/بيتزا.*(جبن|موزاريلا|موزاريال)|بيتزا سائل/, 'pizzaCheese'],
  [/بيتزا/, 'pizza'],
  [/لبنة/, 'labnehPastry'],
  [/عش البلبل|زعتر/, 'manakish'],
  [/شاورما/, 'shawarma'],
  [/برجر.*سمك|رول سمك|(سندويش|ساندويش).*فيليه/, 'fishSandwich'],
  [/زنجر|تورتيلا|رول دجاج/, 'chickenWrap'],
  [/(ساندويش|سندويش).*(جبن)/, 'cheeseSandwich'],
  [/(ساندويش|سندويش|رول).*(دجاج|أصابع)/, 'chickenSandwich'],
  [/برجر.*دجاج|دجاج.*برجر|أصابع برجر/, 'burgerChicken'],
  [/برجر/, 'burger'],
  [/جمبري|روبيان/, 'shrimp'],
  [/سمك|فيليه/, 'fish'],
  [/بروستد|كرسبي|أصابع دجاج|قطع دجاج|دجاج مقلي|مكسي فود/, 'friedChicken'],
  [/باستا.*نقانق|نقانق.*باستا/, 'pastaSausage'],
  [/باستا|مكرونة|سباغيتي/, 'pasta'],
  [/فطيرة.*سبانخ|سبانخ/, 'spinachPastry'],
  [/فطيرة.*(لحم|فاهيتا)/, 'meatPastry'],
  [/(فطيرة|فطائر).*(جبن|موزاريلا|موزاريال)/, 'pastryCheese'],
  [/كرواسون/, 'croissant'],
  [/فطيرة|فطائر|معجنات|مناقيش/, 'pastry'],
  [/شيش طاووق/, 'shishTawook'],
  [/مشوي مشكل|مشكل مشاوي|مشويات مشكلة|مشكل لحم|مشكل دجاج/, 'mixedGrill'],
  [/كباب|أوصال/, 'kebab'],
  [/دجاج.*(فحم|مشوي|شواية)|فحم.*دجاج/, 'grilledChicken'],
  [/مشوي|مشويات|شواية/, 'grilledMeat'],
  [/حمص|متبل/, 'hummus'],
  [/فلافل|طعمية/, 'falafel'],
  [/ساندويش|سندويش|رول/, 'sandwich'],
  // Hot drinks, exact type before the generic tea/coffee groups:
  // milk tea is creamy, plain tea is dark, and نسكافيه splits by
  // حليب/سادة (محمد 2026-12-24). كركديه matched hibiscus above.
  [/شاي.*حليب|حليب.*(كرك|عدني|شاي)|كرك|عدني|ماسالا/, 'milkTea'],
  [/^حليب( ساخن)?$/, 'milkTea'],
  [/(نسكافيه|قهوة).*حليب|كابتشينو|لاتيه|موكا/, 'coffeeMilk'],
  [/(نسكافيه|قهوة).*سادة|اسبريسو|إسبريسو|قهوة سوداء|قهوة تركية|قهوة عربية/, 'coffeeBlack'],
  [/شاي/, 'tea'],
  [/قهوة|نسكافيه/, 'coffee'],
  [/بيبسي|كوكاكولا|كولا(?!ت)|مشروب غازي/, 'cola'],
  [/^ماء$|مياه/, 'water'],
  [/كنافة/, 'kunafa'],
  [/بقلاوة/, 'baklava'],
  [/آيس كريم|ايس كريم/, 'iceCream'],
  [/كيك|حلوى|حلويات/, 'cake'],
  [/سلطة/, 'salad'],
  [/شوربة/, 'soup'],
  [/كبسة|برياني|مضغوط/, 'biryani'],
  [/رز|أرز/, 'rice'],
  [/بيض/, 'egg'],
  [/تمر|رطب|سكري/, 'dates'],
  [/عسل/, 'honey'],
  [/مكسرات|كاجو|لوز|فستق|جوز/, 'nuts'],
  [/شوكولاتة|شوكولاته|شوكلت/, 'chocolate'],
  [/خبز|صامولي|بر|تميس/, 'bread'],
  [/جبن|أجبان|اجبان/, 'cheeseBoard'],
  [/عصير/, 'fruitJuice'],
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
  [/مقبلات|مقبالت|مازة/, 'hummus'],
  [/بطاطس/, 'fries'],
  [/ساندويش|سندويش/, 'sandwich'],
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

