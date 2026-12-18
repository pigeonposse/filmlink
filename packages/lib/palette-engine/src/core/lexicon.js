/**
 * lexicon.js — las palabras del guion que mueven la escena (español e inglés).
 * Todo se compara en minúsculas y sin tildes. Añadir una palabra aquí = el motor ya la entiende.
 */
export const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const re = (src) => new RegExp(`\\b(?:${src})\\b`);

/** Acciones: orden = prioridad cuando dos patrones empiezan en el mismo punto. */
/** Objetos que caben en la mano: [tipo, cómo se nombran]. */
export const ITEMS = [
  ['glass', 'copas?|vasos?|glass(?:es)?'], ['mug', 'tazas?|cafes?|infusion|mugs?|cups?|coffee|tea'], ['bottle', 'botellas?|cervezas?|bottles?|beers?'],
  ['phone', 'telefonos?|moviles?|celulares?|phones?|cellphones?|smartphones?'], ['book', 'libros?|cuadernos?|libretas?|diario|books?|notebooks?|diary'],
  ['paper', 'cartas?|papel(?:es)?|notas?|sobres?|fotos?|fotografias?|documentos?|letters?|papers?|notes?|envelopes?|photos?|documents?'],
  ['knife', 'cuchillos?|navajas?|punal(?:es)?|kni(?:fe|ves)|daggers?'], ['key', 'llaves?|keys?'],
];
const THING = ITEMS.map(([, words]) => words).join('|');
const OF = '(?:(?:el|la|un|una|su|sus|the|a|an|his|her) )?';
export const DRINKS = ['glass', 'mug', 'bottle'];
export const ITEM_RE = ITEMS.map(([id, words]) => [id, re(words)]);

export const ACTIONS = [
  // con la copa y el arma: van antes porque dicen más que el verbo suelto
  ['finish', `(?:termina\\w*|apura\\w*|acaba\\w*|vacia\\w*) (?:de beber )?${OF}(?:${THING}|bebida|vino|trago)(?: de \\w+)?|(?:finishes|empties|drains) ${OF}(?:\\w+ )?(?:${THING}|drink|wine)`],
  ['setdown', `(?:solt(?:ar|o|a|ando)|suelta\\w*|deja\\w*|posa\\w*|apoya\\w*|guarda\\w*) ${OF}(?:${THING})|(?:puts?|sets?|lays?) (?:down )?${OF}(?:\\w+ )?(?:${THING})(?: (?:down|back|away))?`],
  ['swirl', `danza[^.]{0,50}(?:copa|vaso)|(?:gira|agita|menea|remueve)\\w* ${OF}(?:${THING})|(?:swirls?|stirs?) `],
  ['take', `(?:cog(?:e|en|ia|io|iendo|ido)|toma\\w*|agarr\\w*|recog\\w*|sosten\\w*|sujeta\\w*|saca\\w*|alza\\w*|levanta\\w*|sostiene\\w*) ${OF}(?:${THING})|(?:picks? up|takes?|grabs?|lifts?|holds?|raises?|pulls out) ${OF}(?:\\w+ )?(?:${THING})`],
  ['read', 'lee\\w*|leyendo|hojea\\w*|reads?|reading'],
  ['phone', `(?:habla|llama|responde|contesta)\\w* (?:por )?(?:al )?(?:el |su )?(?:telefono|movil|celular)|(?:answers|talks on|speaks into) (?:the |his |her )?phone`],
  ['refill', 'vuelve a estar (?:llena|lleno|completa|completo)|se (?:vuelve a )?llena\\w*|llena de nuevo|(?:sirve|rellena)\\w* (?:mas |otra? )?(?:vino|cafe|agua|copa|vaso)|refills?|full again|pours?'],
  ['cock',   '(?:arma|pistola|revolver|escopeta|fusil)[^.]{0,30}(?:cargad[oa]|amartillad[oa])|(?:carga|amartilla|recarga)\\w* (?:el |la |su )?(?:arma|pistola|revolver|escopeta)|(?:cocks?|reloads?|loads?) (?:the |a |his |her )?(?:gun|pistol|revolver|rifle|shotgun)'],
  ['smile',  'sonri\\w*|(?:una )?sonrisa|risa\\w*|smil\\w*|laughs?'],
  ['stare',  'miradas? se (?:mantienen|cruzan|encuentran)|se miran|mirada (?:marcada |fija )?en (?:sus )?ojos|fija\\w* (?:la )?mirada|stares? at each other'],
  ['lookdown', 'mirada hacia abajo|baja\\w* la mirada|mira(?:ndo)? hacia abajo|looks? down'],
  ['run',    'corr(?:e|en|ia|ian|io|ieron|iendo|er)|huye\\w*|huir|esprint\\w*|persig\\w*|runs?|running|ran|flees?|chas(?:es|ing|ed?)'],
  ['jump',   'salt(?:a|an|aba|o|ando|ar)|brinc\\w*|jumps?|jumping|jumped|leaps?'],
  ['crouch', 'agach\\w*|acuclill\\w*|se arrodill\\w*|arrodillad[oa]s?|crouch\\w*|kneels?|knelt|ducks?'],
  ['rise',   'se levanta\\w*|se levanto|se incorpora\\w*|se pone de pie|stands? up|gets? up|rises?'],
  ['sit',    'se sient\\w+|se sento|sentad[oa]s?|sits?|sitting|sat'],
  ['turn',   'da la espalda|turns? (?:his|her) back'],
  ['fall',   'cae|caen|cayo|cayeron|cayendo|se desploma\\w*|tropiez\\w*|tropez\\w*|falls?|fell|collapses?|trips?'],
  ['lie',    'tumbad[oa]s?|acostad[oa]s?|yace\\w*|se tumba|se acuesta|duerme\\w*|lies down|lying|sleeps?'],
  ['fight',  'pelea\\w*|golpe(?:a|an|o|ando)|pega(?:n)? a|lucha\\w*|ataca\\w*|fights?|punch\\w*|hits?|attacks?'],
  ['wave',   'saluda\\w*|se despide\\w*|waves?|waving|greets?'],
  ['drink',  'bebe\\w*|sorbos?|se lleva la copa|brinda\\w*|drinks?|sips?'],
  ['aim',    'apunta\\w*|encanona\\w*|empuna\\w*|aims?|aiming'],
  ['lookhand', 'contempla su mano|mira su mano|su mano .{0,60}contempla|looks at (?:his|her) hand'],
  ['clutch', 'abdomen|se sujeta|vientre|clutch\\w*'],
  ['shake',  'nego|niega\\w*|negando|shakes? (?:his|her) head'],
  ['lookaway', 'se esconde|aparta la mirada|desvia la mirada|looks? away'],
  ['chin',   'menton|barbilla|chin up'],
  ['point',  'senala\\w*|points?|pointing'],
  ['reach',  'coge\\w*|cogio|toma(?:n)? (?:el|la|un|una)|agarr\\w*|recoge\\w*|abre|abrio|abren|toca(?:n)?|extiende|grabs?|picks? up|opens?|reaches|touches'],
  ['dance',  'baila\\w*|danza\\w*|dances?|dancing'],
  ['cry',    'llor\\w*|solloz\\w*|cries|crying|cried|sobs?'],
  ['turn',   'se gira\\w*|se giro|se voltea\\w*|se da la vuelta|turns? around|turns? back'],
  ['walk',   'camin\\w*|and(?:a|an|aba|ando|uvo)|avanz\\w*|recorr\\w*|entra|entran|entro|sale|salen|salio|llega\\w*|llego|pasea\\w*|se acerca\\w*|se acerco|se aleja\\w*|se alejo|cruza\\w*|va hacia|regresa\\w*|vuelve\\w*|walks?|walking|walked|enters?|leaves|arrives?|approaches|crosses|moves? (?:to|toward\\w*)'],
  ['look',   'mir(?:a|an|aba|o|ando)\\b|observa\\w*|contempla(?!mos)\\w*|ve|ven|vio|busca\\w*|looks?|looking|watches|stares?|sees|saw'],
  ['talk',   'dice|dicen|dijo|pregunta\\w*|responde\\w*|respondio|grita\\w*|grito|susurra\\w*|susurro|habla\\w*|explica\\w*|says?|said|asks?|answers?|shouts?|whispers?|talks?'],
  ['idle',   'espera\\w*|quiet[oa]s?|inmovil\\w*|de pie|parad[oa]s?|formad[oa]s?|en fila|waits?|stands?|still'],
].map(([id, src]) => ({ id, re: re(src) }));

export const DIRECTION = {
  approach: re('se acerca\\w*|se acerco|hacia|entra\\w*|llega\\w*|approaches|toward\\w*|enters?|arrives?'),
  leave:    re('se aleja\\w*|se alejo|sale|salen|salio|se va|se marcha\\w*|huye\\w*|leaves|walks? away|runs? away|flees?'),
  toCamera: re('hacia (?:la )?camara|de frente|toward\\w* (?:the )?camera'),
};

export const LOCATIONS = [
  ['corridor',  'pasillos?|corredor\\w*|hall(?:way)?s?|corridors?'],
  ['classroom', 'aulas?|clase|salon de clases|classrooms?'],
  ['office',    'oficinas?|despachos?|offices?'],
  ['bedroom',   'habitacion\\w*|dormitorios?|cuartos?|alcoba|bedrooms?'],
  ['room',      'sala|salon|cocina|casa|bar|cafe\\w*|restaurante|tienda|laboratorio|room|kitchen|house|lab\\w*|shop'],
  ['street',    'calles?|avenidas?|ciudad|aceras?|callejon\\w*|plaza|streets?|city|alley'],
  ['forest',    'bosques?|selva|parque|jardin\\w*|arboleda|forest|woods|park|garden'],
  ['beach',     'playas?|orilla|mar|beach|shore|sea'],
  ['desert',    'desierto|dunas?|desert'],
  ['rooftop',   'azotea|tejado|terraza|rooftop|roof'],
].map(([id, src]) => ({ id, re: re(src) }));

export const PROPS = [
  ['door', 'puertas?|doors?'], ['window', 'ventan\\w+|windows?'], ['table', 'mesas?|pupitres?|escritorios?|tables?|desks?'],
  ['chair', 'sillas?|chairs?'], ['bed', 'camas?|beds?'], ['car', 'coches?|carros?|autos?|cars?'], ['tree', 'arbol\\w*|trees?'],
  ['box', 'cajas?|box(?:es)?'], ['lamp', 'lamparas?|farol\\w*|lamps?'], ['phone', 'telefonos?|movil|celular|phones?'],
  ['book', 'libros?|cuadernos?|books?'], ['mirror', 'espejos?|mirrors?'], ['stairs', 'escaleras?|stairs'],
].map(([id, src]) => ({ id, re: re(src) }));

export const TIMES = [
  ['night', 'noche|anochec\\w*|medianoche|madrugada|oscur\\w+|night|midnight|dark\\w*'],
  ['dawn',  'amanec\\w*|alba|dawn|sunrise'],
  ['dusk',  'atardec\\w*|ocaso|crepusculo|dusk|sunset|evening'],
  ['day',   'dia|manana|mediodia|tarde|sol|day|morning|noon|afternoon'],
].map(([id, src]) => ({ id, re: re(src) }));

export const EMOTION = re('miedo|asusta\\w*|aterr\\w+|terror|sorpr\\w+|triste\\w*|llor\\w*|furios\\w*|enfad\\w*|rabia|nervios\\w*|fijamente|ojos|rostro|cara|sonrie\\w*|sonrisa|lagrimas?|fear\\w*|scared|afraid|sad|angry|surpris\\w*|eyes|face|smiles?|tears?');
export const SUSPENSE = re('de repente|de pronto|silencio|sombra\\w*|extran\\w+|misteri\\w+|suddenly|silence|shadow\\w*|strange');

/** Indicaciones de cámara escritas en el propio guion: mandan sobre las reglas del director. */
export const SHOT_CUES = [
  ['size', 'extreme', 'primerisimo primer plano|plano detalle|extreme close[- ]?up|insert(?:o)?\\b'],
  ['size', 'close', 'primer plano|close[- ]?up'],
  ['size', 'medium', 'plano medio|medium shot|medium close'],
  ['size', 'full', 'plano entero|plano americano|full shot'],
  ['size', 'wide', 'plano general|gran plano|plano conjunto|wide shot|long shot|establishing|master shot'],
  ['angle', 'high', 'picado|desde arriba|high angle'],
  ['angle', 'low', 'contrapicado|desde abajo|low angle'],
  ['angle', 'top', 'cenital|top[- ]?down|overhead'],
  ['move', 'pov', 'punto de vista|plano subjetivo|pov'],
  ['move', 'follow', 'camara (?:le |la |lo )?sigue|siguiendol[ae]s?|travelling de seguimiento|camera follows|tracking shot|steadicam'],
  ['move', 'dollyIn', 'la camara se acerca|zoom in|dolly in|push in'],
  ['move', 'dollyOut', 'la camara se aleja|zoom out|dolly out|pull back'],
  ['move', 'orbit', 'la camara (?:gira|rodea)|orbita|orbit'],
  ['move', 'pan', 'paneo|panoramica|pan(?:s|ning)? (?:left|right)'],
  ['move', 'crane', 'grua|crane'],
  ['move', 'handheld', 'camara en mano|handheld'],
  ['move', 'overShoulder', 'sobre el hombro|over[- ]the[- ]shoulder'],
  // cómo lo escribe un guion de rodaje, y lo que la propia frase pide ver
  ['size', 'close', 'close (?:on|shot|angle)|angle close|closer on|detalle de'],
  ['size', 'wide', '^wide\\b|wide (?:on|angle)|from a distance|panorama|vista general|far below|as far as the eye can see|a lo lejos se'],
  ['size', 'wide', 'dozens of|a crowd|hundreds of|decenas de|cientos de|una multitud'],
  ['angle', 'high', 'looking down (?:on|at)|visto desde lo alto'],
  ['angle', 'low', 'looking up at|towers? over|se alza sobre'],
  ['angle', 'top', 'from above|bird.?s[- ]eye|a vista de pajaro|aerial'],
  ['move', 'pov', 'p\\.o\\.v|through (?:his|her|their|the) (?:eyes|binoculars|scope)|lo que ve'],
].map(([key, val, src]) => ({ key, val, re: re(src) }));

/** Sustantivos que nombran personas: [patrón, etiqueta singular, plural] */
export const ROLES = [
  'chic[oa]s?', 'nin[oa]s?', 'muchach[oa]s?', 'alumn[oa]s?', 'estudiantes?', 'colegial[ae]?s?', 'mujer(?:es)?', 'hombres?',
  'senor(?:a|es|as)?', 'ancian[oa]s?', 'joven(?:es)?', 'profesor(?:a|es|as)?', 'maestr[oa]s?', 'policias?', 'soldados?', 'doctor(?:a|es|as)?',
  'medic[oa]s?', 'detectives?', 'madre', 'padre', 'herman[oa]s?', 'amig[oa]s?', 'extran[oa]s?', 'desconocid[oa]s?', 'figuras?',
  'girls?', 'boys?', 'wom[ae]n', 'm[ae]n', 'child(?:ren)?', 'students?', 'teachers?', 'soldiers?', 'officers?', 'strangers?', 'figures?',
];
export const ROLE_RE = new RegExp(`\\b(?:(un|una|el|la|los|las|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|varios|varias|muchos|muchas|a|an|the|two|three|four|five|six|several|many)\\s+)?(?:(?:otr[oa]s?|other)\\s+)?(${ROLES.join('|')})\\b`, 'g');
export const NUMBERS = { dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5, seis: 6, six: 6, siete: 7, ocho: 8 };
export const PRONOUN = { f: re('ella|she|her'), m: re('el(?= (?:se|le|lo|no|mira|camina|corre))|he|him') };
/** Quién hace lo que se cuenta: «ambos», «la pareja»… son todos. */
export const TOGETHER = re('pareja|ambos|los dos|las dos|los protagonistas|sus miradas|se miran|brindan|couple|both of them|both');
export const GROUP_PRONOUN = re('ellas|ellos|todas|todos|they|them|everyone');
/** Palabras con mayúscula que no son nombres propios. */
export const NOT_NAMES = new Set(('el la los las un una unos unas de del en por con sin y o pero cuando mientras entonces luego despues antes ahora de repente pronto al ella ellos ellas su sus se no si ' +
  'int ext fin escena plano camara noche dia tarde manana amanecer atardecer mas todo toda todos todas nadie algo nada alli alla aqui lejos cerca fuera dentro solo sola desde hasta hacia entre sobre tras ante ' +
  'the a an and or but when while then after before now suddenly he she they it his her their at in on of to from with scene shot camera night day morning evening cut fade nobody something nothing').split(' '));
