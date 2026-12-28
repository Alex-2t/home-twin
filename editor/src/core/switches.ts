// Home Assistant's switches (D-147). A switch is only on and off; what matters is what it powers: a light, a towel rail, a
// hood, a kettle, a router. So every switch has a kind: the one the owner chose, or else one guessed from the icon Home
// Assistant shows for it, then from the words of its name and its device's name (in the eleven UI languages, D-036); with none
// of them it is not known. The kind decides the rest:
//   where it is set up — a light in "Lights" (a relay with a lamp behind it, "It's a light"), anything else in "Devices", one
//     not known in both until the owner says;
//   the room's page — a tile of the room's area for each switch that is not a light: tap to switch it, the kind's icon, what
//     its device draws; a fridge, the network or an aquarium asks before turning off (a second tap, as the water valve does);
//   the model — a switch bound to the item it powers (a towel rail, a hood) lights a small light on it while it is on.
// A kind with a 3D look of its own (a hood's fan, a towel rail's warmth) will take the item's place from the default light,
// kind by kind: the table below is where a kind is added. What the owner told is kept in plan.switches (types.ts PlanSwitch).
// Data only: no DOM, no Three.
import {appliancePower, climateModels, type FanView, type HumidityView} from './climate-models.ts';
import {thermostatState, type Thermostat} from './thermostat.ts';
import {supportsHeatingSignal, heatingSignalPower, type ValveReading} from './radiator.ts';
import {modelSwitches} from './model-links.ts';
import {vehiclePower} from './vehicle.ts';
import {gardenEntity, gardenPower} from './garden-lights.ts';
import {smartIds} from './accessories.ts';
import {livePower} from './live-places.ts';
import type {LiveReading} from './live-signal.ts';
import {smartState, validSignal} from './smart-state.ts';
import {N} from '../i18n/i18n.ts';
import {pointIn} from './geometry.ts';
import {re} from './fixtures.ts';
import {METRICS, roomOfArea} from './sensors.ts';
import {switchLightScore} from './switch-light.ts';
import type {
  FurnitureItem,
  Vec3,
  HaSwitch,
  HassEntityState,
  Plan,
  PlanLight,
  PlanSwitch,
  Point,
  Room,
  RoomSwitch,
  SwitchKind,
} from './types.ts';

/** A kind of what a switch powers: its name, its icons, the catalog items it powers and whether it asks before turning off. */
export interface SwitchKindInfo {
  id: SwitchKind;
  /** Its name in the list to choose from (an English key for t()). */
  name: string;
  /** Its short name on the chip of a switch's row, where a name of one word fits (an English key for t()). */
  chip: string;
  /** The editor's icon (editor/icons.ts). */
  icon: string;
  /** The dashboard's icon (look/icons.ts). */
  tile: string;
  /** The catalog items it powers: "Place automatically" binds a switch of this kind to the one such item in its room. */
  items: string[];
  /** The item put on the plan for a switch of this kind whose name names none of its items; none: its icon stands there. */
  model?: string;
  /** A switch of this kind asks before it is turned off: something that must stay on. */
  ask: boolean;
}

// The kinds in the order they are offered, the most common first (outside data, 2026-12-17: lights by far, then TVs and
// computers, fans, heating, the laundry, water heaters; a fridge or a router is on a smart plug mostly to see its power).
export const SWITCH_KINDS: readonly SwitchKindInfo[] = [
  {
    id: 'light',
    name: N('Light|powers'),
    chip: N('Light|switch chip'),
    icon: 'bulb',
    tile: 'bulb',
    items: [],
    ask: false,
  },
  {
    id: 'media',
    name: N('TV or computer'),
    chip: N('Media|switch chip'),
    icon: 'tv',
    tile: 'tv',
    items: ['tv', 'monitor', 'pcTower', 'soundbar', 'speaker', 'printer'],
    model: 'tv',
    ask: false,
  },
  {
    id: 'vent',
    name: N('Ventilation'),
    chip: N('Fan|switch chip'),
    icon: 'fan',
    tile: 'fan',
    items: ['hood', 'fan', 'ventGrille', 'extractor'],
    ask: false,
  },
  {
    id: 'heat',
    name: N('Heating|powers'),
    chip: N('Heating|switch chip'),
    icon: 'flame',
    tile: 'flame',
    items: ['towelRail', 'radiator', 'convector', 'fireplace'],
    ask: false,
  },
  {
    id: 'laundry',
    name: N('Laundry or dishes'),
    chip: N('Laundry|switch chip'),
    icon: 'washer',
    tile: 'washer',
    items: ['washer', 'dryer', 'dishwasher'],
    model: 'washer',
    ask: false,
  },
  {
    id: 'boiler',
    name: N('Water heater'),
    chip: N('Boiler|switch chip'),
    icon: 'droplet',
    tile: 'boiler',
    items: ['waterHeater', 'gasBoiler'],
    model: 'waterHeater',
    ask: false,
  },
  {
    id: 'kitchen',
    name: N('Kitchen appliance'),
    chip: N('Kitchen|switch chip'),
    icon: 'coffee',
    tile: 'coffee',
    items: ['kettle', 'coffee', 'microwave', 'stove'],
    model: 'kettle',
    ask: false,
  },
  {
    id: 'air',
    name: N('Air purifier'),
    chip: N('Air|switch chip'),
    icon: 'wind',
    tile: 'wind',
    items: ['purifier', 'humidifier', 'dehumidifier'],
    model: 'purifier',
    ask: false,
  },
  {
    id: 'cold',
    name: N('Fridge or freezer'),
    chip: N('Fridge|switch chip'),
    icon: 'fridge',
    tile: 'fridge',
    items: ['fridge', 'freezer'],
    model: 'fridge',
    ask: true,
  },
  {
    id: 'network',
    name: N('Network'),
    chip: N('Network|switch chip'),
    icon: 'router',
    tile: 'wifi',
    // a router is no longer offered (catalog.ts): a network switch binds to one already on the plan, else stands as its icon
    items: ['router', 'netRack'],
    ask: true,
  },
  {
    id: 'water',
    name: N('Pump or watering'),
    chip: N('Pump|switch chip'),
    icon: 'waves',
    tile: 'droplet',
    items: [],
    ask: false,
  },
  {
    id: 'aquarium',
    name: N('Aquarium'),
    chip: N('Aquarium|switch chip'),
    icon: 'fish',
    tile: 'fish',
    items: ['aquarium'],
    model: 'aquarium',
    ask: true,
  },
  {
    id: 'other',
    name: N('Something else'),
    chip: N('Other|switch chip'),
    icon: 'power',
    tile: 'power',
    items: [],
    ask: false,
  },
];

const KINDS_BY_ID = new Map(SWITCH_KINDS.map(kind => [kind.id, kind]));

/** A kind's facts; an unknown id (from a newer editor) is none. */
export const kindInfo = (kind: SwitchKind | null | undefined): SwitchKindInfo | undefined =>
  kind ? KINDS_BY_ID.get(kind) : undefined;

// The words of each kind, at the start of a word (fixtures.ts re), and some inside a word too (German, Dutch and Danish join
// words: "Badlüfter", "zwembadpomp", "Garagefryser"). The order matters, the first kind found wins: a water heater before heating ("water heater"),
// heating before laundry ("towel dryer") and before pumps ("heat pump"), a gas water heater before a speaker (in Russian a
// speaker and a gas water heater share a word).
const KIND_WORDS: Array<[SwitchKind, RegExp, RegExp | null]> = [
  [
    'cold',
    re(
      'холодильник|морозил|винный шкаф|fridge|refrigerator|freezer|wine cooler|kühlschrank|gefrier|réfrigérateur|refrigerateur|frigo|congélateur|congelateur|nevera|refrigerador|frigorífico|frigorifico|congelador|frigorifero|congelatore|koelkast|vriezer|diepvries|lodówk|zamrażark|chłodziark|geladeira|køleskab|kølefryseskab|vinkøleskab|fryser|fryseskab|fryseboks|冰箱|冰柜',
    ),
    /kühl|gefrier|koelkast|vriezer|diepvries|køleskab|fryse(?:r|skab|boks)/i,
  ],
  [
    'network',
    re(
      'роутер|маршрутизатор|модем|сервер|router|modem|wi-?fi|access point|server|nas(?![a-z])|homelab|network|fritz|keenetic|mikrotik|unifi|synology|routeur|serveur|réseau|enrutador|módem|servidor|serwer|roteador|netværk|路由|服务器|调制解调器|网络',
    ),
    /router|fritz/i,
  ],
  [
    'aquarium',
    re(
      'аквариум|террариум|aquarium|terrarium|aquário|aquario|acuario|acquario|akwarium|terrario|akvari|terrari|鱼缸|水族',
    ),
    /aquarium|akvari/i,
  ],
  [
    'boiler',
    re(
      'бойлер|водонагрев|кот[её]л|газов\\S* колонк|boiler|water heater|hot water|geyser|immersion|warmwasser|durchlauferhitzer|therme|kessel|chaudière|chaudiere|chauffe-eau|cumulus|caldera|calentador|termo(?!st)|calefón|caldaia|scaldabagno|scaldacqua|geiser|ketel|bojler|kocioł|podgrzewacz|caldeira|esquentador|termoacumulador|vandvarmer|varmtvand|gaskedel|fyr(?:et)?(?![a-zæøå])|热水器|锅炉',
    ),
    /boiler|warmwasser|kessel|vandvarmer|varmtvand|[a-zæøå]fyr(?:et)?(?![a-zæøå])/i,
  ],
  [
    'heat',
    re(
      'обогрев|радиатор|конвектор|батаре|полотенцесуш|т[её]пл\\S* пол|камин|биокамин|инфракрасн|тепловой насос|heater|heating|radiator|convector|towel|underfloor|floor heat|fireplace|bio ?ethanol|heat ?pump|infrared|heizung|heizkörper|heizlüfter|heizstrahler|heizmatte|fußbodenheizung|handtuch|kamin|wärmepumpe|konvektor|infrarot|chauffage|radiateur|convecteur|sèche-serviette|seche-serviette|plancher chauffant|cheminée|cheminee|poêle|pompe à chaleur|calefac|radiador|convector|toallero|suelo radiante|chimenea|estufa|bomba de calor|riscald|termosifone|calorifero|scaldasalviette|stufa|camino|pompa di calore|termoconvettore|verwarming|kachel|handdoek|vloerverwarming|haard|warmtepomp|ogrzew|grzejnik|grzałk|kaloryfer|ręcznik|podłogówk|kominek|pompa ciepła|promiennik|aquec|toalheiro|piso radiante|lareira|varme|elradiator|håndklæde|pejs|brændeovn|infrarød|opvarmning|暖气|地暖|加热|取暖|毛巾架|壁炉|热泵|电暖',
    ),
    /heiz|handtuch|verwarm|kachel|varme|håndklæde|pejs/i,
  ],
  [
    'water',
    re(
      'насос|полив|бассейн|фонтан|пруд|скважин|дренаж|pump|irrigation|sprinkler|watering|pool|fountain|pond|sump|pumpe|bewässerung|beregnung|brunnen|teich|zisterne|pompe|arrosage|piscine|fontaine|bassin|forage|bomba|riego|aspersor|piscina|fuente|estanque|pozo|pompa|irrigazione|irrigatore|fontana|laghetto|pozzo|pomp|besproeiing|sproeier|zwembad|fontein|vijver|nawadnian|podlewan|zraszacz|basen|fontann|oczko|studni|rega|irriga|poço|vanding|springvand|fontæne|havedam|brønd|dræn|水泵|泵|灌溉|浇水|喷灌|泳池|喷泉|水池',
    ),
    /pumpe|pomp|vanding/i,
  ],
  [
    'laundry',
    re(
      'стирал|сушильн|посудомо|washer|washing|dryer|tumble|dishwasher|laundry|waschmaschine|trockner|spülmaschine|geschirrspül|lave-linge|sèche-linge|seche-linge|lave-vaisselle|lavadora|secadora|lavavajillas|lavaplatos|lavatrice|asciugatrice|lavastoviglie|wasmachine|droger|droogtrommel|vaatwas|pralk|suszark|zmywark|máquina de lavar|maquina de lavar|lava-loiça|lava-louça|lava-roupa|vaskemaskine|tørretumbler|tørreskab|opvask|洗衣机|烘干|干衣机|洗碗机',
    ),
    /waschmaschine|trockner|spüler|wasmachine|droger|vaatwas|vaskemaskine|tørretumbler|opvaskemaskine/i,
  ],
  [
    'vent',
    re(
      'вытяжк|вентилятор|вентиляц|бризер|кондиц|сплит|hood|extractor|exhaust|ventilat|fans?(?![a-z])|lüfter|lüftung|dunstabzug|abzugshaube|hotte|extracteur|vmc|campana|ventilador|cappa|aspiratore|ventola|afzuig|okap|wyciąg|wentylat|exaustor|coifa|ventoinha|油烟机|抽油烟|排气扇|排风扇|换气扇|风扇|新风|air ?con|a/c|ac(?![a-z])|klimaanlage|klimagerät|climatiseur|clim(?![a-z])|aire acondicionado|condizionatore|airco|klimatyzac|ar condicionado|emhætte|blæser|udsugning|klimaanlæg|空调',
    ),
    /lüfter|abzug|afzuig|emhætte|blæser|udsugning|loftsventilator|gulvventilator|bordventilator|søjleventilator/i,
  ],
  [
    'air',
    re(
      'очистител|увлажнител|осушител|ионизатор|purifier|air cleaner|humidifier|dehumidifier|diffuser|luftreiniger|befeuchter|entfeuchter|purificateur|humidificateur|déshumidificateur|deshumidificateur|purificador|humidificador|deshumidificador|purificatore|umidificatore|deumidificatore|luchtreiniger|bevochtiger|ontvochtiger|oczyszczacz|nawilżacz|osuszacz|umidificador|desumidificador|luftrens|luftfugter|affugter|净化器|加湿器|除湿机|抽湿',
    ),
    /reiniger|befeuchter|entfeuchter|luftrens|luftfugter|affugter/i,
  ],
  [
    'kitchen',
    re(
      'чайник|кофе|тостер|микроволн|духов|плит[аы]|варочн|мультивар|аэрогрил|блендер|kettle|coffee|espresso|toaster|microwave|oven|cooker|stove|hob(?![a-z])|air ?fryer|blender|wasserkocher|kaffee|mikrowelle|backofen|herd|kochfeld|heißluft|bouilloire|café|cafetière|cafetiere|grille-pain|micro-onde|hervidor|cafetera|tostadora|microondas|horno|vitro|freidora|bollitore|caffè|caffe|tostapane|microonde|forno|piano cottura|friggitrice|waterkoker|koffie|broodrooster|magnetron|kookplaat|airfryer|czajnik|kawa|ekspres|toster|mikrofal|piekarnik|frytkownic|chaleira|cafeteira|torradeira|micro-ondas|fogão|fogao|fritadeira|elkedel|vandkoger|kaffe|brødrister|mikroovn|mikrobølge|ovn(?:en)?(?![a-zæøå])|komfur|kogeplade|riskoger|水壶|咖啡|烤面包|微波炉|烤箱|电饭|炉灶|空气炸锅',
    ),
    /kocher|kaffee|koffie|kaffe|kogeplade|elkedel|mikroovn/i,
  ],
  [
    'media',
    re(
      'телевизор|тв(?![а-яё])|проектор|приставк|ресивер|усилител|колонк|саундбар|компьютер|монитор|принтер|tv(?![a-z])|television|telly|projector|receiver|amplifier|speaker|soundbar|subwoofer|hi-?fi|stereo|media|console|playstation|xbox|nintendo|computer|pc(?![a-z])|desktop|monitor|printer|fernseher|beamer|lautsprecher|verstärker|drucker|téléviseur|televiseur|télé|projecteur|enceinte|imprimante|ordinateur|televisor|proyector|altavoz|impresora|ordenador|televisore|proiettore|altoparlant|stampante|televisie|luidspreker|telewizor|projektor|głośnik|drukark|komputer|televisão|televisao|projetor|impressora|computador|fjernsyn|højttaler|forstærker|skærm|spillekonsol|电视|投影|音响|电脑|打印机|显示器',
    ),
    /fernseher|drucker|lautsprecher|fjernsyn|højttaler/i,
  ],
];

// Lights hung for a season (a garland, a Christmas tree) are lights too, though their names say no "light".
const SEASON_LIGHTS = re(
  'гирлянд|ёлк|елк|garland|fairy|christmas|xmas|lichterkette|weihnacht|guirlande|sapin|guirnalda|navidad|ghirland|natale|lichtsnoer|kerst|girland|choink|lampki|pisca|natal|jule(?:lys|træ|stjerne|belysning|pynt)|lyskæde|lysslange|彩灯|圣诞',
);

// Home Assistant's icons (Material Design Icons) that say what a switch powers. An outlet's or a plain switch's icon says nothing.
const KIND_ICONS: Array<[SwitchKind, RegExp]> = [
  [
    'light',
    /^mdi:(lightbulb|lamp|ceiling-light|floor-lamp|desk-lamp|wall-sconce|led-strip|string-lights|light-|chandelier|track-light|outdoor-lamp|coach-lamp|pine-tree)/,
  ],
  [
    'media',
    /^mdi:(television|tv|monitor|desktop|laptop|speaker|projector|gamepad|controller|printer|audio|soundbar|amplifier|cast)/,
  ],
  ['vent', /^mdi:(fan|ceiling-fan|hvac|range-hood|air-conditioner)/],
  ['heat', /^mdi:(radiator|heat-wave|heating-coil|fireplace|heat-pump|towel)/],
  ['laundry', /^mdi:(washing-machine|tumble-dryer|dishwasher)/],
  ['boiler', /^mdi:(water-boiler|water-heater|water-thermometer)/],
  ['kitchen', /^mdi:(kettle|coffee|toaster|microwave|stove|pot-|rice|blender|food|chef)/],
  ['air', /^mdi:(air-purifier|air-humidifier|air-filter)/],
  ['cold', /^mdi:(fridge|freezer)/],
  ['network', /^mdi:(router|wifi|access-point|server|nas|lan|ethernet|network)/],
  ['aquarium', /^mdi:(fishbowl|fish|aquarium)/],
  ['water', /^mdi:(water-pump|pump|sprinkler|pool|fountain|watering-can)/],
];

/** What a switch powers, by the words of a name; null: no word of any kind. */
export function kindByWords(text: string | null | undefined): SwitchKind | null {
  if (!text) return null;
  for (const [kind, words, inside] of KIND_WORDS) {
    if (words.test(text)) return kind;
    if (inside?.test(text)) return kind;
  }
  return null;
}

/** What a switch powers, by the icon Home Assistant shows for it; null: an icon that says nothing (a socket, a toggle). */
export function kindByIcon(icon: string | null | undefined): SwitchKind | null {
  if (!icon) return null;
  return KIND_ICONS.find(([, names]) => names.test(icon))?.[0] ?? null;
}

/**
 * What a switch powers by what Home Assistant tells of it: its icon; then its name, where words of a light win ("TV
 * backlight" is a light) unless the name says it is something else (switch-light.ts: "Hood light" is the hood's); then its
 * device's name. Null: not known (a "Relay 2", a "Balcony", a plug).
 */
export function guessKind(sw: Pick<HaSwitch, 'name' | 'icon' | 'device'>): SwitchKind | null {
  const byIcon = kindByIcon(sw.icon);
  if (byIcon) return byIcon;
  if (switchLightScore(sw.name) > 0) return 'light';
  const byName = kindByWords(sw.name);
  if (byName) return byName;
  if (SEASON_LIGHTS.test(sw.name)) return 'light';
  return kindByWords(sw.device);
}

/** What the owner told of a switch, if anything. */
export const noteOf = (
  plan: Partial<Pick<Plan, 'switches'>>,
  entity: string | null | undefined,
): PlanSwitch | undefined => (plan.switches ?? []).find(note => note.entity === entity);

/** What a switch powers: the owner's choice (one a newer editor knows and this one does not: something else), else the guess; null: not known. */
export function kindOf(sw: Pick<HaSwitch, 'name' | 'icon' | 'device'>, note?: PlanSwitch): SwitchKind | null {
  if (note?.kind) return kindInfo(note.kind) ? note.kind : 'other';
  return guessKind(sw);
}

/** Whether a switch asks before it is turned off: as the owner set it, else by its kind. */
export function asksFirst(sw: Pick<HaSwitch, 'name' | 'icon' | 'device'>, note?: PlanSwitch): boolean {
  if (typeof note?.ask === 'boolean') return note.ask;
  return !!kindInfo(kindOf(sw, note))?.ask;
}

// The catalog item a switch's name names (at the start of a word, fixtures.ts re), in the eleven UI languages. The first found
// of the switch's kind wins: a dishwasher before a washer, a freezer before a fridge, a gas boiler before a water heater.
const MODEL_WORDS: Array<[string, RegExp]> = [
  [
    'kettle',
    re(
      'чайник|kettle|wasserkocher|bouilloire|hervidor|bollitore|waterkoker|czajnik|chaleira|elkedel|vandkoger|水壶',
    ),
  ],
  [
    'coffee',
    re(
      'кофе|coffee|espresso|kaffee|café|cafetière|cafetera|caffè|caffe|koffie|kawa|ekspres|cafeteira|kaffe|咖啡',
    ),
  ],
  [
    'microwave',
    re(
      'микроволн|свч|microwave|mikrowelle|micro-onde|microondas|microonde|magnetron|mikrofal|micro-ondas|mikroovn|mikrobølge|微波',
    ),
  ],
  [
    'stove',
    re(
      'плит[аы]|духов|варочн|oven|stove|cooker|hob(?![a-z])|herd|backofen|kochfeld|four(?![a-z])|cuisinière|plaque|horno|vitro|forno|piano cottura|kookplaat|fornuis|piekarnik|kuchenk|fogão|fogao|ovn(?:en)?(?![a-zæøå])|komfur|kogeplade|烤箱|炉灶|电磁炉',
    ),
  ],
  [
    'tv',
    re(
      'телевизор|тв(?![а-яё])|tv(?![a-z])|television|telly|fernseher|téléviseur|televiseur|télé|televisor|televisore|televisie|telewizor|televisão|televisao|fjernsyn|电视',
    ),
  ],
  ['monitor', re('монитор|monitor|moniteur|monitore|skærm|显示器')],
  [
    'pcTower',
    re(
      'компьютер|пк(?![а-яё])|computer|pc(?![a-z])|desktop|ordinateur|ordenador|komputer|computador|电脑|主机',
    ),
  ],
  ['printer', re('принтер|printer|drucker|imprimante|impresora|stampante|drukark|impressora|打印机')],
  ['soundbar', re('саундбар|soundbar|barre de son|barra de sonido')],
  [
    'speaker',
    re(
      'колонк|акустик|speaker|lautsprecher|enceinte|altavoz|altoparlant|luidspreker|głośnik|højttaler|音箱|音响',
    ),
  ],
  [
    'dishwasher',
    re(
      'посудомо|dishwasher|geschirrspül|spülmaschine|lave-vaisselle|lavavajillas|lavaplatos|lavastoviglie|vaatwas|zmywark|lava-loiça|lava-louça|opvask|洗碗机',
    ),
  ],
  [
    'washer',
    re(
      'стирал|washer|washing|waschmaschine|lave-linge|lavadora|lavatrice|wasmachine|pralk|máquina de lavar|maquina de lavar|lava-roupa|vaskemaskine|洗衣机',
    ),
  ],
  [
    'dryer',
    re(
      'сушильн|dryer|tumble|trockner|sèche-linge|seche-linge|secadora|asciugatrice|droger|droogtrommel|suszark|tørretumbler|tørreskab|烘干|干衣机',
    ),
  ],
  [
    'towelRail',
    re(
      'полотенцесуш|towel|handtuch|sèche-serviette|seche-serviette|toallero|scaldasalviette|handdoek|ręcznik|toalheiro|håndklæde|毛巾架',
    ),
  ],
  ['convector', re('конвектор|convector|konvektor|convecteur|termoconvettore')],
  [
    'fireplace',
    re(
      'камин|биокамин|fireplace|kamin|cheminée|cheminee|chimenea|camino|haard|kominek|lareira|pejs|brændeovn|壁炉',
    ),
  ],
  [
    'radiator',
    re(
      'радиатор|батаре|обогревател|radiator|heater|heizkörper|heizlüfter|radiateur|radiador|termosifone|calorifero|stufa|kachel|grzejnik|kaloryfer|aquecedor|elradiator|varmeovn|varmepanel|varmeblæser|暖气|电暖',
    ),
  ],
  [
    'hood',
    re(
      'вытяжк|hood|dunstabzug|abzugshaube|hotte|campana|cappa|afzuigkap|okap|exaustor|coifa|emhætte|油烟机|抽油烟',
    ),
  ],
  [
    'fan',
    re(
      'вентилятор|fans?(?![a-z])|ventilator|ventilateur|ventilador|ventola|wentylator|ventoinha|blæser|风扇|电扇',
    ),
  ],
  [
    'gasBoiler',
    re(
      'кот[её]л|газов|gas boiler|kessel|therme|chaudière|chaudiere|caldera|caldaia|ketel|kocioł|caldeira|gasfyr|gaskedel|oliefyr|pillefyr|fyr(?:et)?(?![a-zæøå])|锅炉',
    ),
  ],
  [
    'waterHeater',
    re(
      'бойлер|водонагрев|water heater|hot water|geyser|immersion|warmwasser|boiler|chauffe-eau|cumulus|termo(?!st)|calentador|scaldabagno|scaldacqua|podgrzewacz|bojler|esquentador|termoacumulador|vandvarmer|varmtvand|热水器',
    ),
  ],
  [
    'purifier',
    re(
      'очистител|purifier|air cleaner|luftreiniger|purificateur|purificador|purificatore|luchtreiniger|oczyszczacz|luftrens|净化器',
    ),
  ],
  [
    'dehumidifier',
    re(
      'осушител|dehumidif|entfeuchter|déshumidif|deshumidif|deumidific|ontvochtig|osuszacz|desumidif|affugter|除湿',
    ),
  ],
  [
    'humidifier',
    re(
      'увлажнител|humidifier|befeuchter|humidificateur|humidificador|umidificatore|bevochtiger|nawilżacz|umidificador|luftfugter|加湿器',
    ),
  ],
  [
    'freezer',
    re(
      'морозил|freezer|gefrier|congélateur|congelateur|congelador|congelatore|vriezer|diepvries|zamrażark|fryser|fryseskab|fryseboks|kølefryseskab|冰柜',
    ),
  ],
  [
    'fridge',
    re(
      'холодильник|fridge|refrigerator|kühlschrank|réfrigérateur|refrigerateur|frigo|nevera|refrigerador|frigorífico|frigorifico|frigorifero|koelkast|lodówk|geladeira|køleskab|vinkøleskab|冰箱',
    ),
  ],
  ['netRack', re('сервер|server|nas(?![a-z])|homelab|rack|serveur|servidor|serwer|服务器|机柜')],
  ['aquarium', re('аквариум|aquarium|aquário|aquario|acuario|acquario|akwarium|akvari|鱼缸|水族')],
];

// A fan in a bathroom, a toilet or over the hob is an extractor in the wall, not a standing fan.
const IN_WALL_FAN = re(
  'ванн|туалет|санузел|вытяжн|bath|toilet|wc(?![a-z])|extract|exhaust|bad|toilette|baño|bagno|badkamer|łazienk|banheiro|udsugning|卫生间|浴室',
);

/**
 * The catalog item a switch puts on the plan: the one its name (then its device's name) names among its kind's items, else
 * its kind's own (a "Kitchen plug" a kettle); none for a light, a kind not known, or one of nothing the catalog has (a pump): its icon stands there instead.
 */
export function switchModel(
  sw: Pick<HaSwitch, 'name' | 'icon' | 'device'>,
  note?: PlanSwitch,
): string | null {
  const kind = kindOf(sw, note);
  const info = kindInfo(kind);
  if (!info || kind === 'light') return null;
  for (const text of [sw.name, sw.device ?? '']) {
    for (const [model, words] of MODEL_WORDS) {
      if (!info.items.includes(model) || !words.test(text)) continue;
      if (model === 'fan' && IN_WALL_FAN.test(sw.name)) return 'extractor';
      return model;
    }
  }
  if (kind === 'vent' && IN_WALL_FAN.test(sw.name)) return 'extractor';
  return info.model ?? null;
}

/** Where a switch is set up: "Lights" (a light), "Devices" (anything else), or both while it is not known. */
export type SwitchStep = 'lights' | 'devices' | 'both';

/**
 * The step a switch is set up in. One the owner said is a light, or whose icon or name says so, is a light's ("It's a
 * light"); one of another kind, or whose name says it is no light (a socket, a sensor's relay), is a device; one not known
 * is offered in both until the owner says.
 */
export function switchStep(sw: Pick<HaSwitch, 'name' | 'icon' | 'device'>, note?: PlanSwitch): SwitchStep {
  const kind = kindOf(sw, note);
  if (kind === 'light') return 'lights';
  if (kind) return 'devices';
  return switchLightScore(sw.name) < 0 ? 'devices' : 'both';
}

/** A switch marked "It's a light" (in "Lights", or "Light" chosen in "Devices"): a lamp of the plan on its relay, not placed. */
export const relayLamp = (sw: Pick<HaSwitch, 'entity' | 'name' | 'area'>): PlanLight => ({
  id: 'relay_' + sw.entity,
  entity: sw.entity,
  name: sw.name,
  area: sw.area,
  relay: true,
  color: '#ffce87',
  on: true,
  placed: false,
  points: [],
  segments: [],
  room: null,
});

/** Whether a switch is already a lamp of the plan (a relay marked "It's a light"). */
export const isLampSwitch = (plan: Pick<Plan, 'lights'>, entity: string): boolean =>
  plan.lights.some(lamp => lamp.entity === entity);

/**
 * A switch made a lamp of the plan: "It's a light" in "Lights", or "Light" chosen in "Devices". It comes off the model first:
 * its icon or the item put there for it would stay in 3D, out of reach, as "Devices" no longer lists a lamp's switch (one
 * placed in "Devices", then made a light in "Lights", kept its icon). What it was told goes; the lamp says it is a light.
 * → its lamp, the one it is already if it is one.
 */
export function makeLampOfSwitch(
  plan: Pick<Plan, 'lights' | 'furniture'> & Partial<Pick<Plan, 'switches'>>,
  sw: Pick<HaSwitch, 'entity' | 'name' | 'area'>,
): PlanLight {
  unplaceSwitch(plan, sw.entity);
  tellSwitch(plan, sw.entity, {kind: undefined, ask: undefined});
  const already = plan.lights.find(lamp => lamp.entity === sw.entity);
  if (already) return already;
  const lamp = relayLamp(sw);
  plan.lights.push(lamp);
  return lamp;
}

/** The switches "Devices" and the rooms' pages show: not lamps of the plan, not a richer device's options, not lights. */
export function deviceSwitches(
  plan: Pick<Plan, 'lights'> & Partial<Pick<Plan, 'switches'>>,
  switches: HaSwitch[],
): HaSwitch[] {
  return switches.filter(sw => {
    if (sw.part || isLampSwitch(plan, sw.entity)) return false;
    return switchStep(sw, noteOf(plan, sw.entity)) !== 'lights';
  });
}

/** Whether "Lights" offers a switch as a light: not a lamp yet, and a light or not known. */
export function offeredAsLight(
  plan: Pick<Plan, 'lights'> & Partial<Pick<Plan, 'switches'>>,
  sw: HaSwitch,
): boolean {
  if (isLampSwitch(plan, sw.entity)) return false;
  return switchStep(sw, noteOf(plan, sw.entity)) !== 'devices';
}

/**
 * Tell something of a switch: its kind, whether to ask, its item (undefined in the change takes the field away). An entry
 * left with nothing told goes.
 */
export function tellSwitch(
  plan: Partial<Pick<Plan, 'switches'>>,
  entity: string,
  change: Partial<Omit<PlanSwitch, 'entity'>>,
): void {
  const notes = plan.switches ?? [];
  const before = notes.find(note => note.entity === entity);
  const note: PlanSwitch = {...before, ...change, entity};
  const fields = ['kind', 'ask', 'furn', 'made', 'at'] as const;
  for (const field of fields) {
    if (note[field] === undefined) delete note[field];
  }
  const rest = notes.filter(other => other.entity !== entity);
  const told = fields.some(field => note[field] !== undefined);
  plan.switches = told ? [...rest, note] : rest;
}

const inRoom = (item: Pick<FurnitureItem, 'x' | 'y'>, room: Room): boolean =>
  pointIn([item.x, item.y], room.polygon);

/** The item a switch powers, if it is still on the plan. */
export function itemOf(
  plan: Pick<Plan, 'furniture'>,
  note: PlanSwitch | undefined,
): FurnitureItem | undefined {
  if (!note?.furn) return undefined;
  return plan.furniture.find(item => item.id === note.furn);
}

/** Whether an item may take a switch: no device is on it (an air conditioner, a curtain) and no other switch powers it. */
export function freeForSwitch(
  plan: Pick<Plan, 'devices'> & Partial<Pick<Plan, 'switches'>>,
  item: FurnitureItem,
  entity: string,
): boolean {
  if (plan.devices.some(device => device.furn === item.id)) return false;
  return !(plan.switches ?? []).some(note => note.furn === item.id && note.entity !== entity);
}

/** Bind a switch to the item it powers (an item another switch or device has is refused). → whether it was bound. */
export function bindSwitch(
  plan: Pick<Plan, 'furniture' | 'devices'> & Partial<Pick<Plan, 'switches'>>,
  entity: string,
  itemId: string,
): boolean {
  const item = plan.furniture.find(candidate => candidate.id === itemId);
  if (!item || !freeForSwitch(plan, item, entity)) return false;
  const note = noteOf(plan, entity);
  if (note?.made && note.furn && note.furn !== item.id) {
    plan.furniture = plan.furniture.filter(other => other.id !== note.furn); // its own item gives way to the one chosen
  }
  tellSwitch(plan, entity, {furn: item.id, made: undefined, at: undefined});
  return true;
}

/** Whether a switch is in the model: on its item, or its icon at its spot. */
export const switchPlaced = (
  plan: Pick<Plan, 'furniture'> & Partial<Pick<Plan, 'switches'>>,
  entity: string,
): boolean => {
  const note = noteOf(plan, entity);
  return !!itemOf(plan, note) || !!note?.at;
};

/** Take a switch off the plan: its icon, its binding, and the item put there for it (its kettle). */
export function unplaceSwitch(
  plan: Pick<Plan, 'furniture'> & Partial<Pick<Plan, 'switches'>>,
  entity: string,
): void {
  const note = noteOf(plan, entity);
  if (note?.made && note.furn) plan.furniture = plan.furniture.filter(item => item.id !== note.furn);
  tellSwitch(plan, entity, {furn: undefined, made: undefined, at: undefined});
}

/**
 * Bind each switch of a known kind that powers no item yet to the one item of its kind in its area's room (a towel rail
 * switch to the bathroom's towel rail). Two such items, or none, and it waits for the owner; no item is ever made for it.
 * → how many were bound.
 */
export function autoBindSwitches(
  plan: Pick<Plan, 'rooms' | 'furniture' | 'devices'> & Partial<Pick<Plan, 'switches'>>,
  switches: HaSwitch[],
): number {
  const used = modelSwitches(plan);
  let bound = 0;
  for (const sw of switches) {
    if (used.has(sw.entity)) continue;
    const note = noteOf(plan, sw.entity);
    if (itemOf(plan, note) || note?.at) continue;
    const models = kindInfo(kindOf(sw, note))?.items ?? [];
    if (!models.length) continue;
    const room = roomOfArea(plan, sw.area);
    if (!room) continue;
    const fitting = plan.furniture.filter(
      item => models.includes(item.model) && inRoom(item, room) && freeForSwitch(plan, item, sw.entity),
    );
    if (fitting.length !== 1) continue;
    tellSwitch(plan, sw.entity, {furn: fitting[0].id});
    bound += 1;
  }
  return bound;
}

/** Whether the item belongs to a switch's kind (it is offered first when the switch is dragged). */
export const itemFitsKind = (item: Pick<FurnitureItem, 'model'>, kind: SwitchKind | null): boolean =>
  !!kindInfo(kind)?.items.includes(item.model);

/** A switch's state as Home Assistant tells it, and the watts its device draws (a reading that is no number: none). */
export function switchState(
  state: Pick<HassEntityState, 'state'> | null | undefined,
  power: Pick<HassEntityState, 'state' | 'attributes'> | null | undefined,
): {ok: boolean; on: boolean; watts: number | null} {
  const ok = !!state && state.state !== 'unavailable' && state.state !== 'unknown';
  const value = power ? Number(power.state) : NaN;
  const unit = power?.attributes?.unit_of_measurement;
  const watts = Number.isFinite(value) ? (unit === 'kW' ? value * 1000 : value) : null;
  return {ok, on: ok && state.state === 'on', watts};
}

/** What reads a switch's state: Home Assistant's entity by its id. */
type EntityOf = (entity: string) => HassEntityState | null | undefined;

/** The switches of a room's areas for its page, by name (the room's own lights are in "Lighting"). */
export function roomSwitches(
  plan: Pick<Plan, 'lights'> & Partial<Pick<Plan, 'switches'>>,
  areas: Array<string | null | undefined>,
  switches: HaSwitch[],
  entityOf: EntityOf,
): RoomSwitch[] {
  const here = deviceSwitches(plan, switches).filter(sw => !!sw.area && areas.includes(sw.area));
  const tiles = here.map((sw): RoomSwitch => {
    const note = noteOf(plan, sw.entity);
    const kind = kindOf(sw, note);
    const state = switchState(entityOf(sw.entity), sw.power ? entityOf(sw.power) : null);
    const fallbackIcon = sw.outlet ? 'plug' : 'power';
    return {
      entity: sw.entity,
      name: sw.name,
      kind,
      icon: kindInfo(kind)?.tile ?? fallbackIcon,
      ...state,
      ask: asksFirst(sw, note),
    };
  });
  return tiles.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
}

/** A switch's state in 3D: whether it is on, whether Home Assistant answers, and its kind's icon (editor/icons.ts). */
export interface SwitchPower {
  /** What a thing of the user's own shows in its live places (live-places.ts). */
  live?: LiveReading;
  /** The boiler thermostat explicitly reports idle while still enabled. */
  standby?: boolean;
  valve?: ValveReading;
  thermostat?: Thermostat;
  fan?: FanView;
  humidity?: HumidityView;
  /** Fan speed as a fraction of full speed, when reported. */
  speed?: number;
  mowing?: boolean;
  away?: boolean;
  /** The socket of a car's charger in the car's own coordinates, metres. */
  charger?: Vec3;
  lightColor?: string;
  motion?: boolean;
  level?: number;
  on: boolean;
  ok: boolean;
  icon: string;
}

/** A switch's icon standing on the plan by itself (a pump): where, and its state. */
export interface SwitchMark extends SwitchPower {
  id: string;
  at: Point;
}

/** What the 3D view shows of the switches: each powered item's state (by item id), and the icons standing by themselves. */
export interface SwitchScene {
  heated: string[];
  power: Map<string, SwitchPower>;
  marks: SwitchMark[];
}

/** The switches as the 3D view shows them, for those Home Assistant still has. */
export function switchScene(
  plan: Pick<Plan, 'furniture'> & Partial<Pick<Plan, 'switches' | 'devices'>>,
  switches: Array<Pick<HaSwitch, 'entity' | 'name' | 'icon' | 'device' | 'outlet'>>,
  entityOf: EntityOf,
  pm25Sensor?: (entity: string) => string | undefined,
): SwitchScene {
  const out: SwitchScene = {power: new Map(), marks: [], heated: []};
  for (const record of plan.devices ?? []) {
    const domain = record.entity.split('.')[0];
    if (!['fan', 'humidifier', 'climate'].includes(domain)) continue;
    const state = entityOf(record.entity);
    const power = appliancePower(record.entity, state);
    if (record.floorRoom && domain === 'climate' && power.on) out.heated.push(record.floorRoom);
    const item = plan.furniture.find(f => f.id === record.furn);
    if (item?.model === 'thermostat' && domain === 'climate') power.thermostat = thermostatState(state);
    if (
      item?.model === 'gasBoiler' &&
      power.ok &&
      state?.state !== 'off' &&
      state?.attributes.hvac_action === 'idle'
    )
      power.standby = true;
    if (item?.model === 'purifier' && power.fan && ['on', 'idle'].includes(power.fan.action)) {
      const sensor = pm25Sensor?.(record.entity);
      const reading = sensor && entityOf(sensor);
      if (
        reading &&
        typeof reading.state === 'string' &&
        reading.state.trim() &&
        /^(?:µ|μ|u)g\/m(?:³|3)$/.test(reading.attributes.unit_of_measurement ?? '')
      ) {
        const value = Number(reading.state);
        if (METRICS.find(metric => metric.cls === 'pm25')?.sane?.(value)) power.fan.pm25 = value;
      }
    }
    if (item && climateModels({domain}).includes(item.model)) out.power.set(item.id, power);
  }
  for (const item of plan.furniture)
    if (smartIds.has(item.model) && validSignal(item.displayEntity)) {
      const state = entityOf(item.displayEntity);
      out.power.set(item.id, gardenEntity(item) ? gardenPower(state) : smartState(state));
    }
  for (const note of plan.switches ?? []) {
    const sw = switches.find(candidate => candidate.entity === note.entity);
    if (!sw) continue;
    const state = switchState(entityOf(note.entity), null);
    const fallbackIcon = sw.outlet ? 'plug' : 'power';
    const power: SwitchPower = {
      on: state.on,
      ok: state.ok,
      icon: kindInfo(kindOf(sw, note))?.icon ?? fallbackIcon,
    };
    const item = itemOf(plan, note);
    if (item) out.power.set(item.id, power);
    else if (note.at) out.marks.push({id: note.entity, at: note.at, ...power});
  }
  // what a thing of the user's own shows is its entity's to say, whatever powers it
  for (const item of plan.furniture) {
    if (item.model === 'car' && item.vehicle) out.power.set(item.id, vehiclePower(item.vehicle, entityOf));
    const power = livePower(item.parts, item.displayEntity, entityOf);
    if (power) out.power.set(item.id, power);
  }
  for (const item of plan.furniture)
    if (supportsHeatingSignal(item.model) && validSignal(item.displayEntity))
      out.power.set(item.id, heatingSignalPower(item.displayEntity, entityOf(item.displayEntity)));
  return out;
}

/** A number of watts as a tile writes it: "35 W", "1.2 kW". */
export function wattsText(watts: number, format: (value: number, digits: number) => string): string {
  if (Math.abs(watts) >= 1000) return `${format(watts / 1000, 1)} kW`;
  return `${format(Math.round(watts), 0)} W`;
}
