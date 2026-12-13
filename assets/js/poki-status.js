/**
 * poki-status.js — quins jocs de Poki tenen codi nou i quin codi fan servir.
 *
 * Els jocs amb HTML al paquet UGS apunten a `assets/games/ugs/<slug>.html`;
 * la resta queden amb una adreça que no existeix perquè el reproductor
 * ensenyi l’avís de «joc encara no disponible» també en local. Les
 * portades i els vídeos del catàleg no es toquen.
 */

export const POKI_REDIRECT = new Map([
    ["poki-12-minibattles/index.html", "ugs/12-minibattles.html"],
    ["poki-ant-art-tycoon/index.html", "ugs/ant-art-tycoon.html"],
    ["poki-basketball-superstars/index.html", "ugs/basketball-superstars.html"],
    ["poki-bouncy-basketball/index.html", "ugs/bouncy-basketball.html"],
    ["poki-dadish/index.html", "ugs/dadish.html"],
    ["poki-demolition-derby-crash-racing/index.html", "ugs/demolition-derby-crash-racing.html"],
    ["poki-eugenes-life/index.html", "ugs/eugenes-life.html"],
    ["poki-friday-night-funkin/index.html", "ugs/friday-night-funkin.html"],
    ["poki-growmi/index.html", "ugs/growmi.html"],
    ["poki-little-alchemy-2/index.html", "ugs/little-alchemy-2.html"],
    ["poki-moto-x3m-4-winter/index.html", "ugs/moto-x3m-4-winter.html"],
    ["poki-moto-x3m-spooky-land/index.html", "ugs/moto-x3m-spooky-land.html"],
    ["poki-murder/index.html", "ugs/murder.html"],
    ["poki-nuts-and-bolts-screwing-puzzle/index.html", "ugs/nuts-and-bolts-screwing-puzzle.html"],
    ["poki-odd-bot-out/index.html", "ugs/odd-bot-out.html"],
    ["poki-ovo-dimensions/index.html", "ugs/ovo-dimensions.html"],
    ["poki-puppet-master/index.html", "ugs/puppet-master.html"],
    ["poki-ragdoll-drop/index.html", "ugs/ragdoll-drop.html"],
    ["poki-sausage-flip/index.html", "ugs/sausage-flip.html"],
    ["poki-scary-teacher-3d/index.html", "ugs/scary-teacher-3d.html"],
    ["poki-slice-master/index.html", "ugs/slice-master.html"],
    ["poki-sort-the-court/index.html", "ugs/sort-the-court.html"],
    ["poki-stick-defenders/index.html", "ugs/stick-defenders.html"],
    ["poki-super-falling-fred/index.html", "ugs/super-falling-fred.html"],
    ["poki-yohoho-io/index.html", "ugs/yohoho-io.html"],
    ["poki-2048/index.html", "ugs/2048.html"],
    ["poki-99-balls/index.html", "ugs/99-balls.html"],
    ["poki-aquaparkio/index.html", "ugs/aquaparkio.html"],
    ["poki-a-small-world-cup/index.html", "ugs/a-small-world-cup.html"],
    ["poki-babel-tower/index.html", "ugs/babel-tower.html"],
    ["poki-bacon-may-die/index.html", "ugs/bacon-may-die.html"],
    ["poki-basketball-stars/index.html", "ugs/basketball-stars.html"],
    ["poki-bearsus/index.html", "ugs/bearsus.html"],
    ["poki-blaze-drifter/index.html", "ugs/blaze-drifter.html"],
    ["poki-blockpost/index.html", "ugs/blockpost.html"],
    ["poki-block-the-pig/index.html", "ugs/block-the-pig.html"],
    ["poki-blumgi-racers/index.html", "ugs/blumgi-racers.html"],
    ["poki-crazy-cars/index.html", "ugs/crazy-cars.html"],
    ["poki-crossy-road/index.html", "ugs/crossy-road.html"],
    ["poki-drift-boss/index.html", "ugs/drift-boss.html"],
    ["poki-drive-mad/index.html", "ugs/drive-mad.html"],
    ["poki-duck-life-battle/index.html", "ugs/duck-life-battle.html"],
    ["poki-ducklings-io/index.html", "ugs/ducklings-io.html"],
    ["poki-eagle-ride/index.html", "ugs/eagle-ride.html"],
    ["poki-fruit-ninja/index.html", "ugs/fruit-ninja.html"],
    ["poki-funny-shooter-2/index.html", "ugs/funny-shooter-2.html"],
    ["poki-getaway-shootout/index.html", "ugs/getaway-shootout.html"],
    ["poki-get-on-top/index.html", "ugs/get-on-top.html"],
    ["poki-gobble/index.html", "ugs/gobble.html"],
    ["poki-hill-climb-racing-lite/index.html", "ugs/hill-climb-racing-lite.html"],
    ["poki-hole-io/index.html", "ugs/hole-io.html"],
    ["poki-house-of-hazards/index.html", "ugs/house-of-hazards.html"],
    ["poki-idle-breakout/index.html", "ugs/idle-breakout.html"],
    ["poki-iron-snout/index.html", "ugs/iron-snout.html"],
    ["poki-jetpack-joyride/index.html", "ugs/jetpack-joyride.html"],
    ["poki-jumping-shell/index.html", "ugs/jumping-shell.html"],
    ["poki-level-devil/index.html", "ugs/level-devil.html"],
    ["poki-mad-skills-motocross-2/index.html", "ugs/mad-skills-motocross-2.html"],
    ["poki-mad-stick/index.html", "ugs/mad-stick.html"],
    ["poki-merge-round-racers/index.html", "ugs/merge-round-racers.html"],
    ["poki-monster-tracks/index.html", "ugs/monster-tracks.html"],
    ["poki-monkey-mart/index.html", "ugs/monkey-mart.html"],
    ["poki-pizza-tower/index.html", "ugs/pizza-tower.html"],
    ["poki-plonky/index.html", "ugs/plonky.html"],
    ["poki-poor-bunny/index.html", "ugs/poor-bunny.html"],
    ["poki-ragdoll-soccer/index.html", "ugs/ragdoll-soccer.html"],
    ["poki-recoil/index.html", "ugs/recoil.html"],
    ["poki-resizer/index.html", "ugs/resizer.html"],
    ["poki-retro-bowl/index.html", "ugs/retro-bowl.html"],
    ["poki-retro-bowl-college/index.html", "ugs/retro-bowl-college.html"],
    ["poki-retro-highway/index.html", "ugs/retro-highway.html"],
    ["poki-rocket-soccer-derby/index.html", "ugs/rocket-soccer-derby.html"],
    ["poki-rooftop-snipers/index.html", "ugs/rooftop-snipers.html"],
    ["poki-rooftop-snipers-2/index.html", "ugs/rooftop-snipers-2.html"],
    ["poki-run-3/index.html", "ugs/run-3.html"],
    ["poki-sandtris/index.html", "ugs/sandtris.html"],
    ["poki-short-life/index.html", "ugs/short-life.html"],
    ["poki-skibidi-shooter/index.html", "ugs/skibidi-shooter.html"],
    ["poki-spacebar-clicker/index.html", "ugs/spacebar-clicker.html"],
    ["poki-sprunki/index.html", "ugs/sprunki.html"],
    ["poki-stacktris/index.html", "ugs/stacktris.html"],
    ["poki-stick-fighter/index.html", "ugs/stick-fighter.html"],
    ["poki-stickman-hook/index.html", "ugs/stickman-hook.html"],
    ["poki-stickman-kingdom-clash/index.html", "ugs/stickman-kingdom-clash.html"],
    ["poki-stick-merge/index.html", "ugs/stick-merge.html"],
    ["poki-super-liquid-soccer/index.html", "ugs/super-liquid-soccer.html"],
    ["poki-tag/index.html", "ugs/tag.html"],
    ["poki-temple-run-2/index.html", "ugs/temple-run-2.html"],
    ["poki-tiny-fishing/index.html", "ugs/tiny-fishing.html"],
    ["poki-trivia-crack/index.html", "ugs/trivia-crack.html"],
    ["poki-tube-jumpers/index.html", "ugs/tube-jumpers.html"],
    ["poki-tunnel-rush/index.html", "ugs/tunnel-rush.html"],
    ["poki-unicycle-hero/index.html", "ugs/unicycle-hero.html"],
    ["poki-we-become-what-we-behold/index.html", "ugs/we-become-what-we-behold.html"],
    ["poki-wrassling/index.html", "ugs/wrassling.html"],
    ["poki-zombie-rush/index.html", "ugs/zombie-rush.html"],
    ["poki-blumgi-rocket/index.html", "ugs/blumgi-rocket.html"],
    ["poki-death-chase/index.html", "ugs/death-chase.html"],
    ["poki-dreadhead-parkour/index.html", "ugs/dreadhead-parkour.html"],
    ["poki-eggy-car/index.html", "ugs/eggy-car.html"],
    ["poki-football-legends/index.html", "ugs/football-legends.html"],
    ["poki-red-ball-4/index.html", "ugs/red-ball-4.html"],
    ["poki-running-fred/index.html", "ugs/running-fred.html"],
    ["poki-speed-stars/index.html", "ugs/speed-stars.html"],
    ["poki-4th-and-goal-2022/index.html", "ugs/4th-and-goal-2022.html"],
    ["poki-big-neon-tower-vs-tiny-square/index.html", "ugs/big-neon-tower-vs-tiny-square.html"],
    ["poki-moto-x3m-5-pool-party/index.html", "ugs/moto-x3m-5-pool-party.html"],
    ["poki-subway-surfers/index.html", "ugs/subway-surfers.html"],
    ["poki-survival-race/index.html", "ugs/survival-race.html"],
    ["poki-the-final-earth-2/index.html", "ugs/the-final-earth-2.html"],
    ["poki-big-shot-boxing/index.html", "ugs/big-shot-boxing.html"],
    ["poki-big-tower-tiny-square-2/index.html", "ugs/big-tower-tiny-square-2.html"],
    ["poki-gladihoppers/index.html", "ugs/gladihoppers.html"],
    ["poki-blocky-blast-puzzle/index.html", "ugs/blocky-blast-puzzle.html"],
    ["poki-beach-boxing-simulator/index.html", "ugs/beach-boxing-simulator.html"],
    ["poki-ragdoll-hit/index.html", "ugs/ragdoll-hit.html"],
    ["poki-war-the-knights/index.html", "ugs/war-the-knights.html"],
    ["poki-steal-a-brainrot/index.html", "ugs/steal-a-brainrot.html"],
    /* «My Perfect Hotel» NO hi és a prop: el seu mirror local
       (assets/games/poki-my-perfect-hotel) està fora del repositori
       (el .gitignore exclou les carpetes poki-) i, a més, li falten
       27 fitxers del build de Unity. Si el mapa el donava per publicat,
       el joc sortia al catàleg com si es pogués jugar i en obrir-lo
       donava un 404. Sense entrada, resol a la carpeta
       __unavailable__ i es comporta com la resta de jocs de Poki sense
       codi: es veu, però avisa que encara no està disponible. (El joc
       «Perfect Hotel» de la casa, clperfecthotel.html, és un altre i sí
       que funciona.) */
    ["poki-snow-riders/index.html", "ugs/snow-riders.html"],
    ["poki-zombroad/index.html", "ugs/zombroad.html"],
    ["poki-pilot-life/index.html", "ugs/pilot-life.html"],
    ["poki-o-mandala/index.html", "ugs/o-mandala.html"],
    ["poki-sky-race/index.html", "ugs/sky-race.html"],
]);

/* Entrades que s'han afegit o han canviat de ruta amb el paquet UGS.
   Es fusionen damunt del mapa: així el codi nou sempre apunta a la
   ruta on viu realment el fitxer, vagi al directori `ugs/` o al seu
   lloc original dins d'`assets/games/`. */
const POKI_REDIRECT_UPDATES = new Map([
    ["poki-12-minibattles/index.html", "cl12minibattles.html"],
    ["poki-4th-and-goal-2022/index.html", "cl4thandgoal.html"],
    ["poki-age-of-war/index.html", "ugs/age-of-war.html"],
    ["poki-apple-worm/index.html", "ugs/apple-worm.html"],
    ["poki-bad-ice-cream-2/index.html", "ugs/bad-ice-cream-2.html"],
    ["poki-bad-ice-cream-3/index.html", "ugs/bad-ice-cream-3.html"],
    ["poki-bad-ice-cream/index.html", "ugs/bad-ice-cream.html"],
    ["poki-big-neon-tower-vs-tiny-square/index.html", "clbigneontowertinysquare.html"],
    ["poki-big-tower-tiny-square/index.html", "ugs/big-tower-tiny-square.html"],
    ["poki-blocky-blast-puzzle/index.html", "clblockblast.html"],
    ["poki-bloons-td/index.html", "clbloonstd1.html"],
    ["poki-bubble-shooter-lak/index.html", "ugs/bubble-shooter-lak.html"],
    ["poki-bubbleshooter/index.html", "ugs/bubble-shooter-lak.html"],
    ["poki-burrito-bison-revenge/index.html", "ugs/burrito-bison-revenge.html"],
    ["poki-cover-orange/index.html", "ugs/cover-orange.html"],
    ["poki-demolition-derby-crash-racing/index.html", "cldemolitionderbycrashracing.html"],
    ["poki-dino-run/index.html", "ugs/dino-run.html"],
    ["poki-duck-life/index.html", "ugs/duck-life.html"],
    ["poki-ducklife-2/index.html", "ugs/ducklife-2.html"],
    ["poki-ducklife-3/index.html", "ugs/ducklife-3.html"],
    ["poki-evolution-game/index.html", "clevolution.html"],
    ["poki-final-ninja-html5/index.html", "ugs/final-ninja-html5.html"],
    ["poki-friday-night-funkin/index.html", "clfridaynightfunkin.html"],
    ["poki-gswitch-2/index.html", "ugs/gswitch-2.html"],
    ["poki-gswitch/index.html", "ugs/gswitch.html"],
    ["poki-happy-wheels/index.html", "ugs/happy-wheels.html"],
    ["poki-moto-x3m-4-winter/index.html", "clmotox3mwinter.html"],
    ["poki-moto-x3m-5-pool-party/index.html", "clmotox3mpoolparty.html"],
    ["poki-moto-x3m-spooky-land/index.html", "clmotox3mspookyland.html"],
    ["poki-moto-x3m/index.html", "clmotox3mm.html"],
    ["poki-nitrome-must-die/index.html", "ugs/nitrome-must-die.html"],
    ["poki-nuts-and-bolts-screwing-puzzle/index.html", "clNutsandBoltsScrewingPuzzle.html"],
    ["poki-ovo-dimensions/index.html", "clovodimensions.html"],
    ["poki-papa-louie-when-pizzas-attack/index.html", "clpapalouiewhenpizzasattack.html"],
    ["poki-papas-bakeria/index.html", "clpapabakeria.html"],
    ["poki-papas-cheeseria/index.html", "clpapascheeseria.html"],
    ["poki-papas-cupcakeria/index.html", "clpapascupcakeria.html"],
    ["poki-papas-freezeria/index.html", "clpapasfreezeria.html"],
    ["poki-papas-hotdoggeria/index.html", "clpapashotdoggeria.html"],
    ["poki-papas-pancakeria/index.html", "ugs/papas-pancakeria.html"],
    ["poki-papas-pastaria/index.html", "clpapaspastaria.html"],
    ["poki-papas-scooperia/index.html", "clpapasscooperia.html"],
    ["poki-papas-sushiria/index.html", "clpapassushiria.html"],
    ["poki-papas-taco-mia/index.html", "clpapastacomia.html"],
    ["poki-papas-wingeria/index.html", "clpapaswingeria.html"],
    ["poki-penalty-kicks/index.html", "ugs/penalty-kicks.html"],
    ["poki-pilot-life/index.html", "clpicolife.html"],
    ["poki-qwop/index.html", "ugs/qwop.html"],
    ["poki-raft-wars-2/index.html", "ugs/raft-wars-2.html"],
    ["poki-raft-wars/index.html", "ugs/raft-wars.html"],
    ["poki-raze-3/index.html", "ugs/raze-3.html"],
    ["poki-roly-poly-monsters/index.html", "clrolypolymonster.html"],
    ["poki-sky-race/index.html", "clskyrace-3d.html"],
    ["poki-snow-riders/index.html", "clsnowrider.html"],
    ["poki-steal-a-brainrot/index.html", "clstealbrainrot.html"],
    ["poki-subway-surfers/index.html", "clsubwaysurferslondon.html"],
    ["poki-survival-race/index.html", "clsurvivalracev2.html"],
    ["poki-the-final-earth-2/index.html", "clfinalearth2.html"],
    ["poki-war-the-knights/index.html", "clwartheknight.html"],
    ["poki-worlds-hardest-game/index.html", "clworldshardestgame.html"],
    ["poki-zombroad/index.html", "clzombieroad.html"],
]);
for (const [url, target] of POKI_REDIRECT_UPDATES) POKI_REDIRECT.set(url, target);

const UNAVAILABLE_DIR = '__unavailable__/';

/** @param {string} url @returns {boolean} */
export function isPokiGame(url) {
    return typeof url === 'string' && url.startsWith('poki-');
}

/** @param {string} url @returns {boolean} */
export function isPokiAvailable(url) {
    return !isPokiGame(url) || POKI_REDIRECT.has(url);
}

/**
 * La ruta del codi nou, o una ruta inexistent per als jocs que encara
 * no tenen HTML. Així la comprovació HEAD del reproductor falla igual
 * en local que al lloc publicat.
 *
 * @param {string} url
 * @returns {string}
 */
export function resolvePokiUrl(url) {
    if (!isPokiGame(url)) return url;
    const target = POKI_REDIRECT.get(url);
    if (target) return target;
    const slug = url.slice(5).split('/')[0];
    return `${UNAVAILABLE_DIR}${slug}.html`;
}
