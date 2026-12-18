/**
 * resources-content.ts — a bilingual (EN / ES) craft knowledge base for writers.
 *
 * Every entry is written in both languages through b(en, es). Content is an
 * original, edited synthesis of established craft theory (McKee, Snyder,
 * Campbell, Poe, Orwell, King and others) — paraphrased, never copied.
 */

export type Bi = { en: string; es: string };
export const b = (en: string, es: string): Bi => ({ en, es });

export type Block =
  | { type: 'p';      text: Bi }
  | { type: 'list';   title?: Bi; items: Bi[] }
  | { type: 'cards';  items: { title: Bi; body: Bi; tag?: Bi }[] }
  | { type: 'steps';  items: { title: Bi; body: Bi }[] }
  | { type: 'callout'; title: Bi; body: Bi }
  | { type: 'quotes'; items: { text: Bi; by: string }[] };

export interface ResourceSection {
  id:     string;
  badge:  Bi;
  title:  Bi;
  intro?: Bi;
  highlight?: boolean;
  blocks: Block[];
}

export const RESOURCES_META = {
  title:    b('Resources', 'Recursos'),
  subtitle: b('The writer’s library: methods, structures and advice from the masters', 'La biblioteca del escritor: métodos, estructuras y consejos de los maestros'),
  updated:  b('Last updated: October 2026', 'Última actualización: octubre de 2026'),
  contents: b('Contents', 'Contenido'),
  back:     b('← Back to home', '← Volver al inicio'),
  lede: b(
    'A complete, practical guide to taking a story from first spark to finished draft. Read it in order, or jump to the stage where you are stuck. Every technique is a tool, not a rule: keep what works for you.',
    'Una guía completa y práctica para llevar una historia desde la primera chispa hasta el borrador final. Léela en orden o salta a la etapa en la que estás atascado. Cada técnica es una herramienta, no una norma: quédate con lo que te funcione.',
  ),
};

export const SECTIONS: ResourceSection[] = [
  // ───────────────────────────────────────────────────────────────── 1
  {
    id: 'how-to-use', badge: b('Start here', 'Empieza aquí'),
    title: b('A method that behaves like a cycle, not a line', 'Un método que funciona como un ciclo, no como una línea'),
    highlight: true,
    intro: b(
      'Stories are not written in a straight line. They are built in loops: you draft, you step back, you reshape, and you draft again. The most useful mental image is the ouroboros — the serpent that eats its own tail.',
      'Las historias no se escriben en línea recta. Se construyen en bucles: redactas, tomas distancia, remodelas y vuelves a redactar. La imagen mental más útil es el uróboros, la serpiente que se muerde la cola.',
    ),
    blocks: [
      { type: 'p', text: b(
        'Move deliberately between two media. Paper gives you freedom: no margins, no formatting, no temptation to polish. The screen gives you order: searchable, restructurable, easy to revise. Write by hand to discover; type to organise; print to judge. Alternate as often as the project needs (paper → screen → paper → paper → screen is perfectly valid).',
        'Alterna con intención entre dos medios. El papel te da libertad: sin márgenes, sin formato, sin tentación de pulir. La pantalla te da orden: buscable, reestructurable, fácil de revisar. Escribe a mano para descubrir; teclea para organizar; imprime para juzgar. Alterna tantas veces como pida el proyecto (papel → pantalla → papel → papel → pantalla es totalmente válido).',
      ) },
      { type: 'cards', items: [
        { title: b('Why we tell stories', 'Por qué contamos historias'), body: b(
          'Narrative is universal: every culture, language and era has produced stories to share news, teach, persuade and build empathy. Telling stories is how people make sense of the world — which is why even an imaginary event can change what a reader feels and believes.',
          'La narración es universal: todas las culturas, lenguas y épocas han producido historias para compartir noticias, enseñar, persuadir y generar empatía. Contar historias es la forma en que las personas dan sentido al mundo, por eso incluso un hecho imaginario puede cambiar lo que siente y cree un lector.') },
        { title: b('Why write yours', 'Por qué escribir la tuya'), body: b(
          'Whether you are a first-time writer carrying a story you have never dared to put on paper, or a professional looking for sharper tools, the work is the same: turn a private idea into a shared experience. This library is organised in the order a project naturally travels.',
          'Tanto si eres un principiante con una historia que nunca te has atrevido a poner en papel como si eres un profesional que busca herramientas más afiladas, el trabajo es el mismo: convertir una idea privada en una experiencia compartida. Esta biblioteca sigue el orden en que un proyecto viaja de forma natural.') },
      ] },
      { type: 'steps', items: [
        { title: b('Begin', 'Comenzar'),       body: b('Idea, theme, premise, logline.', 'Idea, tema, premisa, logline.') },
        { title: b('Practise', 'Practicar'),    body: b('Build the habit and the environment.', 'Construye el hábito y el entorno.') },
        { title: b('Sketch', 'Bocetear'),       body: b('Feed the imagination with the world.', 'Alimenta la imaginación con el mundo.') },
        { title: b('Decide', 'Concretar'),      body: b('Choose a genre and its promises.', 'Elige un género y sus promesas.') },
        { title: b('Develop', 'Desarrollar'),   body: b('Ten techniques to grow the material.', 'Diez técnicas para hacer crecer el material.') },
        { title: b('Complement', 'Complementar'), body: b('Synopsis, characters, scene outline.', 'Sinopsis, personajes, escaleta.') },
        { title: b('Structure', 'Estructurar'), body: b('Three acts, the hero’s journey, the beat sheet.', 'Tres actos, el viaje del héroe, la hoja de beats.') },
        { title: b('Power up', 'Potenciar'),    body: b('Raise a competent story to a memorable one.', 'Eleva una historia competente a una memorable.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 2
  {
    id: 'foundations', badge: b('Begin', 'Comenzar'),
    title: b('Idea, theme, premise and logline', 'Idea, tema, premisa y logline'),
    intro: b(
      'These four words are used loosely, even by professionals. Defining them precisely for your own project is the single most valuable hour you can spend before writing.',
      'Estas cuatro palabras se usan con vaguedad, incluso entre profesionales. Definirlas con precisión para tu propio proyecto es la hora más valiosa que puedes invertir antes de escribir.',
    ),
    blocks: [
      { type: 'cards', items: [
        { tag: b('What happens + what it means', 'Qué ocurre + qué significa'), title: b('Idea', 'Idea'), body: b(
          'The seed of the story, ideally in one sentence. It has two faces. The dramatic idea says what the story is about (an event, real or invented, with room to grow). The thematic idea says what you want the audience to take away. A story needs both: events without meaning are anecdotes; meaning without events is a lecture.',
          'La semilla de la historia, idealmente en una frase. Tiene dos caras. La idea dramática dice de qué trata (un hecho, real o inventado, con capacidad de crecer). La idea temática dice qué quieres que se lleve el público. Hace falta ambas: hechos sin sentido son anécdotas; sentido sin hechos es una conferencia.') },
        { tag: b('The universal concept', 'El concepto universal'), title: b('Theme', 'Tema'), body: b(
          'The recurring concept that unifies a work and links it to others: forbidden love, thirst for power, friendship, social protest, jealousy. A theme always points at something universal and is shared across many stories.',
          'El concepto recurrente que unifica una obra y la enlaza con otras: amor prohibido, ansia de poder, amistad, denuncia social, celos. Un tema siempre apunta a algo universal y se comparte entre muchas historias.') },
        { tag: b('Your stance on the theme', 'Tu postura sobre el tema'), title: b('Premise', 'Premisa'), body: b(
          'The purpose of the story: the point of view you take on the theme. Othello’s theme is jealousy; its premise is “jealousy destroys both the jealous and the loved.” Good premises are short: The Matrix — knowing the truth is how you save your world. Titanic — love conquers all. The Silence of the Lambs — courage destroys evil. If you cannot state the premise in a sentence, the story will state it badly.',
          'El propósito de la historia: el punto de vista que adoptas sobre el tema. El tema de Otelo son los celos; su premisa es «los celos destruyen tanto al celoso como a la persona amada». Las buenas premisas son breves: Matrix, saber la verdad es lo que salva tu mundo. Titanic, el amor lo conquista todo. El silencio de los corderos, el coraje destruye el mal. Si no puedes formular la premisa en una frase, la historia la formulará mal.') },
        { tag: b('One line', 'Una línea'), title: b('Logline', 'Logline'), body: b(
          'Answers “what is it about?” in a single line and keeps you faithful to the theme. It does not need to name the protagonist, but the theme must be unmistakable.',
          'Responde a «¿de qué va?» en una sola línea y te mantiene fiel al tema. No necesita nombrar al protagonista, pero el tema debe ser inconfundible.') },
        { tag: b('Up to five lines', 'Hasta cinco líneas'), title: b('Storyline', 'Storyline'), body: b(
          'Answers “what happens?”: how it begins, what happens and how it ends — set-up, core and resolution. It must show the theme, the action (conflict) and the protagonist; from those you can infer the antagonist, genre, tone and narrative time. The logline keeps the theme in focus; the storyline plans the structure and makes every act have consequences.',
          'Responde a «¿qué pasa?»: cómo empieza, qué sucede y cómo termina — planteamiento, núcleo y desenlace. Debe mostrar el tema, la acción (conflicto) y el protagonista; de ahí se deducen el antagonista, el género, el tono y el tiempo narrativo. La logline mantiene el tema a la vista; la storyline planifica la estructura y hace que cada acto tenga consecuencias.') },
      ] },
      { type: 'callout', title: b('A quick test', 'Una prueba rápida'), body: b(
        'Write: “This is a story about [theme]. It argues that [premise]. When [protagonist] [inciting event], they must [goal] or lose [stakes].” If any blank is vague, that is where your story needs work.',
        'Escribe: «Esta es una historia sobre [tema]. Defiende que [premisa]. Cuando [protagonista] [hecho detonante], debe [objetivo] o perderá [lo que está en juego]». Si algún hueco es vago, ahí es donde tu historia necesita trabajo.') },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 3
  {
    id: 'practice', badge: b('Practise', 'Practicar'),
    title: b('Build the habit: time, place and focus', 'Construye el hábito: tiempo, lugar y concentración'),
    intro: b('Talent is unreliable; routine is not. These seven principles turn writing from an aspiration into a practice.', 'El talento es poco fiable; la rutina no. Estos siete principios convierten la escritura de una aspiración en una práctica.'),
    blocks: [
      { type: 'steps', items: [
        { title: b('Find your perfect hour', 'Encuentra tu hora perfecta'), body: b(
          'Dawn, late afternoon, after dinner: experiment until you find the window when ideas flow. Night owls are not more creative by nature — they simply found a quiet window. Do not distort your whole day around it; organise around it.',
          'Amanecer, media tarde, después de cenar: experimenta hasta encontrar la ventana en la que fluyen las ideas. Los noctámbulos no son más creativos por naturaleza: simplemente encontraron una ventana tranquila. No distorsiones todo tu día en torno a ella; organízate alrededor.') },
        { title: b('Be comfortable, not precious', 'Cómodo, no melindroso'), body: b(
          'Too uncomfortable and you cannot focus; too cosy and you doze. Aim for a place where your senses stay on the page. Small upgrades — good light, plants, a few posters or clippings — cost little and change the mood of a room.',
          'Demasiado incómodo y no te concentras; demasiado cómodo y te adormeces. Busca un lugar donde tus sentidos se queden en la página. Pequeñas mejoras —buena luz, plantas, algún póster o recorte— cuestan poco y cambian el ánimo de una habitación.') },
        { title: b('Protect your concentration', 'Protege tu concentración'), body: b(
          'Set a daily quota and keep it. Instrumental music (classical works well) supports focus where lyrics, podcasts and films hijack it. Change rooms or go to a café when the desk stops working: the walk there and back lets your mind work on the project unconsciously. Go offline except for research, and put the phone in airplane mode.',
          'Fija una cuota diaria y cúmplela. La música instrumental (la clásica funciona bien) favorece el foco, mientras que las letras, los podcasts y las películas lo secuestran. Cambia de habitación o ve a una cafetería cuando el escritorio deje de funcionar: el trayecto de ida y vuelta deja que tu mente trabaje en el proyecto sin darte cuenta. Desconéctate salvo para investigar y pon el móvil en modo avión.') },
        { title: b('Always be equipped', 'Ve siempre equipado'), body: b(
          'Ideas arrive on their own schedule. Carry a notebook and pens, a light kit for lazy days, and your laptop and charger for work days. Napkins, flyers and phone notes all count when the idea cannot wait.',
          'Las ideas llegan cuando quieren. Lleva libreta y bolígrafos, un kit ligero para los días tranquilos y el portátil con el cargador para los días de trabajo. Servilletas, folletos y notas del móvil valen cuando la idea no puede esperar.') },
        { title: b('Keep the machinery running', 'Que la maquinaria no pare'), body: b(
          'Once you start, do not stop to show, correct, save-and-abandon or doubt. A first draft shows a tenth of the story to anyone but you; sharing it too early breeds discouragement. Squeeze out everything you have.',
          'Una vez que empiezas, no pares para enseñar, corregir, guardar-y-abandonar o dudar. Un primer borrador muestra a cualquiera, salvo a ti, una décima parte de la historia; compartirlo demasiado pronto genera desánimo. Exprime todo lo que tengas.') },
        { title: b('No editing yet', 'Aún no es hora de editar'), body: b(
          'If you correct after every session your idea deforms under the weight of changes. Write in long blocks (a week, say), leave the pages alone for two or three days, then revise with fresh eyes. The longer the rest, the more new ideas you will bring to the edit.',
          'Si corriges tras cada sesión, tu idea se deforma bajo el peso de los cambios. Escribe en bloques largos (una semana, por ejemplo), deja las páginas en paz dos o tres días y luego revisa con ojos frescos. Cuanto más largo el descanso, más ideas nuevas traerás a la edición.') },
        { title: b('Do not lose the habit', 'No pierdas la costumbre'), body: b(
          'Repetition improves technique and style. Vary places and hours until you learn which combination works. In time the habit settles in and the hobby becomes important.',
          'La repetición mejora la técnica y el estilo. Varía lugares y horas hasta saber qué combinación funciona. Con el tiempo el hábito se instala y el pasatiempo se vuelve importante.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 4
  {
    id: 'inspiration', badge: b('Sketch', 'Bocetear'),
    title: b('Feed the imagination', 'Alimenta la imaginación'),
    intro: b('Originality is mostly the quality of what you collect. Six sources, each with a way to harvest it.', 'La originalidad es sobre todo la calidad de lo que coleccionas. Seis fuentes, cada una con su forma de cosecharla.'),
    blocks: [
      { type: 'cards', items: [
        { title: b('Be curious', 'Sé curioso'), body: b(
          'Curiosity is innate, as necessary as fear or pain. Curious people ask more questions, learn faster, persist through hard problems and adapt to change. Cultivate it on purpose: ask “why” about every scene you admire.',
          'La curiosidad es innata, tan necesaria como el miedo o el dolor. Las personas curiosas preguntan más, aprenden más rápido, persisten ante problemas difíciles y se adaptan al cambio. Cultívala a propósito: pregunta «por qué» ante cada escena que admires.') },
        { title: b('Visit museums and exhibitions', 'Visita museos y exposiciones'), body: b(
          'A portrait or a photographed landscape may become your character or setting. Note the artist and title, read the wall text, and study the artist’s influences and motives — they enrich how you use the new concept.',
          'Un retrato o un paisaje fotografiado puede convertirse en tu personaje o escenario. Anota artista y título, lee el cartel y estudia las influencias y motivos del artista: enriquecen cómo usas el nuevo concepto.') },
        { title: b('Dream, and keep a dream journal', 'Sueña y lleva un diario de sueños'), body: b(
          'Dreams are the most personal and symbolic source. Federico Fellini kept a notebook by his bed and turned recorded dreams into film concepts. Write the moment you wake: a dream’s force fades within minutes. Decide whether to research the symbolism or keep your own.',
          'Los sueños son la fuente más personal y simbólica. Federico Fellini tenía una libreta junto a la cama y convirtió sus sueños anotados en conceptos para sus películas. Escribe en cuanto despiertes: la fuerza de un sueño se desvanece en minutos. Decide si investigas el simbolismo o mantienes el tuyo.') },
        { title: b('Read', 'Lee'), body: b(
          'Reading informs, trains critical thinking and enriches vocabulary, spelling and prose. It also trains imagination: you stage every scene yourself, building a personal image bank you will draw on while writing.',
          'Leer informa, entrena el pensamiento crítico y enriquece vocabulario, ortografía y redacción. También entrena la imaginación: tú mismo pones en escena cada pasaje y vas construyendo un banco de imágenes personal al que recurrirás al escribir.') },
        { title: b('Watch film and TV with a notebook', 'Ve cine y TV con una libreta'), body: b(
          'Quentin Tarantino learned film by watching film. Researching a French Revolution story? Watch period films and documentaries and take notes. Building a character? Combine an actor’s look with the temperament of three protagonists — the result transmutes into something of your own.',
          'Quentin Tarantino aprendió cine viendo cine. ¿Investigas una historia sobre la Revolución Francesa? Ve películas de época y documentales y toma notas. ¿Construyes un personaje? Combina el aspecto de un actor con el temperamento de tres protagonistas: el resultado se transmuta en algo propio.') },
        { title: b('Be social, offline', 'Sé social, fuera de línea'), body: b(
          'Not scrolling feeds: meeting people. Conversations with friends and family bring anecdotes, points of view and family stories only you know — your grandmother’s childhood may be the best material nobody else has.',
          'No hablo de deslizar el feed, sino de encontrarte con personas. Las conversaciones con amigos y familia traen anécdotas, puntos de vista e historias familiares que solo tú conoces: la infancia de tu abuela puede ser el mejor material que nadie más tiene.') },
      ] },
      { type: 'list', title: b('Turning news into fiction', 'Convertir noticias en ficción'), items: [
        b('Raise the narrative tension: exaggerate and add detail to the most representative parts.', 'Aumenta la tensión narrativa: exagera y añade detalle a las partes más representativas.'),
        b('Treat the news as a base: change the protagonist, add characters, switch between first and third person, cut superfluous detail, blend it with other stories.', 'Trata la noticia como una base: cambia al protagonista, añade personajes, alterna primera y tercera persona, elimina detalles superfluos, mézclala con otras historias.'),
        b('Alter the chronology: jump in time, omit facts to build tension, hold back details for a late surprise. You are not reporting; you are telling.', 'Altera la cronología: haz saltos temporales, omite hechos para crear tensión, reserva detalles para sorprender al final. No informas; relatas.'),
        b('Check plausibility: even a true story must be believable to the reader.', 'Comprueba la verosimilitud: incluso una historia real debe ser creíble para el lector.'),
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 5
  {
    id: 'genre', badge: b('Decide', 'Concretar'),
    title: b('Genre: the promise you make to the reader', 'El género: la promesa que haces al lector'),
    intro: b(
      'No one writes in a vacuum; after thousands of years of storytelling nothing is entirely unlike what came before. Genre is not a cage but a contract: it tells the audience what emotional experience to expect and tells you which conventions to deliver — or subvert on purpose.',
      'Nadie escribe en el vacío; tras miles de años de narración nada es completamente distinto de lo anterior. El género no es una jaula sino un contrato: dice al público qué experiencia emocional esperar y te dice qué convenciones cumplir —o subvertir a propósito.',
    ),
    blocks: [
      { type: 'p', text: b('Robert McKee classifies genres by the value at stake. Below, the core “plot” genres and the megagenres with their subgenres.', 'Robert McKee clasifica los géneros por el valor en juego. A continuación, los géneros «de trama» básicos y los megagéneros con sus subgéneros.') },
      { type: 'cards', items: [
        { title: b('Love story', 'Historia de amor'), body: b('Subgenre: saving the buddy, where romantic love replaces friendship.', 'Subgénero: la salvación del colega, que sustituye la amistad por amor romántico.') },
        { title: b('Horror', 'Terror'), body: b('Mysterious (a rationalisable source: aliens, monsters of science, a maniac), supernatural (a spiritual, irrational source) and super-mysterious (the audience keeps choosing between the two — The Shining).', 'Misterioso (fuente explicable: seres del espacio, monstruos de la ciencia, un maníaco), sobrenatural (fuente espiritual e irracional) y supermisterioso (el público duda entre ambas — El resplandor).') },
        { title: b('Modern epic', 'Épica moderna'), body: b('The individual against the State: Spartacus, Viva Zapata, 1984.', 'El individuo contra el Estado: Espartaco, Viva Zapata, 1984.') },
        { title: b('War', 'Bélico'), body: b('War is often only the setting for another genre; the war genre proper is about combat, pro-war or anti-war.', 'La guerra suele ser solo la ambientación de otro género; el bélico propiamente dicho trata del combate, a favor o en contra de la guerra.') },
        { title: b('Maturation', 'Trama de la madurez'), body: b('Coming of age: Stand by Me, Big, Bambi.', 'Alcanzar la madurez: Cuenta conmigo, Big, Bambi.') },
        { title: b('Redemption', 'Trama de redención'), body: b('The protagonist moves from bad to good: Schindler’s List, Lord Jim.', 'El protagonista pasa de malo a bueno: La lista de Schindler, Lord Jim.') },
        { title: b('Punitive', 'Trama punitiva'), body: b('The good turn bad and are punished: Wall Street, Falling Down.', 'El bueno se vuelve malo y recibe castigo: Wall Street, Un día de furia.') },
        { title: b('Testing', 'Trama de pruebas'), body: b('The will against the temptation to give up: The Old Man and the Sea, Forrest Gump.', 'La voluntad frente a la tentación de rendirse: El viejo y el mar, Forrest Gump.') },
        { title: b('Education', 'Trama educativa'), body: b('A deep change in worldview, from negative to positive: Harold and Maude.', 'Un cambio profundo de visión del mundo, de negativa a positiva: Harold y Maude.') },
        { title: b('Disillusionment', 'Trama de desilusión'), body: b('A change of worldview from positive to negative: The Great Gatsby, Macbeth.', 'Un cambio de visión del mundo de positiva a negativa: El gran Gatsby, Macbeth.') },
        { title: b('Comedy', 'Comedia'), body: b('From parody and satire to farce and black comedy; varies by target (bureaucracy, manners, courtship) and by degree of ridicule (mild, caustic, lethal).', 'De la parodia y la sátira a la farsa y la comedia negra; varía según el blanco (burocracia, modales, cortejo) y el grado de ridiculización (suave, cáustico, letal).') },
        { title: b('Crime', 'Policíaca'), body: b('Defined by whose point of view tells it: detective, master criminal, victim, lawyer, journalist, spy, prisoner, or the noir hybrid.', 'Se define por el punto de vista desde el que se cuenta: detective, maestro del crimen, víctima, abogado, periodista, espía, preso o el híbrido del cine negro.') },
        { title: b('Social drama', 'Drama social'), body: b('Identifies a social problem and dramatises a solution: domestic, political, eco-drama, medical, psychodrama, women’s film.', 'Identifica un problema social y dramatiza una solución: doméstico, político, ecodrama, médico, psicodrama, cine sobre mujeres.') },
        { title: b('Action / adventure', 'Acción / aventura'), body: b('Grand adventure (destiny, pride, spirit) or disaster-survival (nature as antagonist).', 'Gran aventura (destino, orgullo, espíritu) o desastre-supervivencia (la naturaleza como antagonista).') },
        { title: b('Historical drama', 'Drama histórico'), body: b('The past is a lens on the present: contemporary conflicts too charged to stage directly read clearly at a distance (Dangerous Liaisons).', 'El pasado es una lente sobre el presente: los conflictos actuales demasiado cargados para dramatizarlos de frente se ven mejor a distancia (Las amistades peligrosas).') },
        { title: b('Biography', 'Biografía'), body: b('Interpret facts as fiction and find the meaning of a life; a chronicle of what someone did is only academic interest.', 'Interpreta los hechos como ficción y encuentra el significado de una vida; una crónica de lo que alguien hizo solo tiene interés académico.') },
        { title: b('Docudrama and mockumentary', 'Docudrama y falso documental'), body: b('Docudrama stages recent events; the mockumentary imitates documentary form to satirise institutions (This Is Spinal Tap, Zelig).', 'El docudrama dramatiza hechos recientes; el falso documental imita la forma documental para satirizar instituciones (This Is Spinal Tap, Zelig).') },
        { title: b('Musical, sci-fi, sports, fantasy, animation', 'Musical, ciencia ficción, deportivo, fantasía, animación'), body: b('Supra-genres: settings and techniques that host any other genre (a punitive plot in a boxing ring; a disillusionment plot in space).', 'Supragéneros: ambientaciones y técnicas que acogen cualquier otro género (una trama punitiva en un cuadrilátero; una de desilusión en el espacio).') },
        { title: b('Art film', 'Cine de arte y ensayo'), body: b('Even “genre-free” art has conventions: minimalism and anti-structure.', 'Incluso el arte «sin género» tiene convenciones: minimalismo y antiestructura.') },
      ] },
      { type: 'p', text: b('Blake Snyder offers a second lens: ten story-genres, each defined by three non-negotiable ingredients. If one is missing, the audience feels the hole.', 'Blake Snyder ofrece una segunda lente: diez géneros narrativos, cada uno definido por tres ingredientes innegociables. Si falta uno, el público siente el hueco.') },
      { type: 'cards', items: [
        { tag: b('monster · house · sin', 'monstruo · casa · pecado'), title: b('Monster in the House', 'Un monstruo en casa'), body: b('A monster invades a confined space because of a sin. Jaws, Alien, The Shining, Stranger Things.', 'Un monstruo invade un espacio cerrado a causa de un pecado. Tiburón, Alien, El resplandor, Stranger Things.') },
        { tag: b('road · team · prize', 'camino · equipo · recompensa'), title: b('The Golden Fleece', 'El vellocino de oro'), body: b('A journey for a prize, the hero grows on the road. Star Wars, Little Miss Sunshine, Ocean’s Eleven.', 'Un viaje por una recompensa; el héroe crece en el camino. Star Wars, Pequeña Miss Sunshine, Ocean’s Eleven.') },
        { tag: b('wish · spell · lesson', 'deseo · hechizo · lección'), title: b('Out of the Bottle', 'La lámpara maravillosa'), body: b('Magic grants a wish; the lesson is “be careful what you wish for.” Big, Click, Groundhog Day.', 'La magia concede un deseo; la lección es «cuidado con lo que deseas». Big, Click, Atrapado en el tiempo.') },
        { tag: b('innocent · event · battle', 'inocente · suceso · batalla'), title: b('Dude with a Problem', 'Un tío con un problema'), body: b('An ordinary person is dragged into a life-or-death fight. Die Hard, North by Northwest.', 'Una persona corriente es arrastrada a una lucha de vida o muerte. La jungla de cristal, Con la muerte en los talones.') },
        { tag: b('problem · wrong way · acceptance', 'problema · camino equivocado · aceptación'), title: b('Rites of Passage', 'Ritos de iniciación'), body: b('Puberty, midlife, divorce, addiction, death: the cure is accepting a hard truth. Kramer vs. Kramer, Trainspotting.', 'Pubertad, crisis de edad, divorcio, adicción, muerte: la cura es aceptar una verdad difícil. Kramer contra Kramer, Trainspotting.') },
        { tag: b('incomplete · counterpart · complication', 'incompleto · complemento · complicación'), title: b('Buddy Love', 'Amor de colegas'), body: b('Two people who are better together; the complication keeps them together. Titanic, Lethal Weapon.', 'Dos personas más felices juntas; la complicación las mantiene unidas. Titanic, Arma letal.') },
        { tag: b('detective · secret · dark turn', 'detective · secreto · giro oscuro'), title: b('Whydunit', '¿Por qué lo hizo?'), body: b('An investigator uncovers a secret and is compromised by it. Chinatown, Blade Runner.', 'Un investigador descubre un secreto y queda comprometido. Chinatown, Blade Runner.') },
        { tag: b('fool · establishment · transmutation', 'tonto · establishment · transmutación'), title: b('The Fool Triumphant', 'El triunfo del tonto'), body: b('The underestimated outsider wins; the establishment turns out to be the fool. Forrest Gump, Tootsie.', 'El marginado subestimado gana; el establishment resulta ser el tonto. Forrest Gump, Tootsie.') },
        { tag: b('group · choice · sacrifice', 'grupo · elección · sacrificio'), title: b('Institutionalized', 'Soy un interno'), body: b('Join the group or go your own way; ends in union, destruction or “suicide”. M*A*S*H, The Devil Wears Prada.', 'Unirse al grupo o ir a tu manera; termina en unión, destrucción o «suicidio». M*A*S*H, El diablo se viste de Prada.') },
        { tag: b('power · nemesis · curse', 'poder · némesis · maldición'), title: b('Superhero', 'Superhéroes'), body: b('A special being pays the price of being special. Spider-Man, Gladiator, The Matrix.', 'Un ser especial paga el precio de serlo. Spider-Man, Gladiator, Matrix.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 6
  {
    id: 'techniques', badge: b('Develop', 'Desarrollar'),
    title: b('Ten techniques to grow your material', 'Diez técnicas para hacer crecer tu material'),
    intro: b('When the pages stop coming, change the tool. Each technique attacks a different kind of block.', 'Cuando dejan de salir las páginas, cambia de herramienta. Cada técnica ataca un tipo distinto de bloqueo.'),
    blocks: [
      { type: 'steps', items: [
        { title: b('The Wall', 'La Pared'), body: b(
          'Break the page limit. Type your draft, split it into paragraphs by conflict or event, print in 24-point type and cut between paragraphs. Pin the strips on a wall with a hand-span between them, add cut-outs for ACT I, II and III, and start adding images, notes and new strips. Seeing the whole story at once reveals gaps, repetition and order problems.',
          'Rompe el límite de la página. Pasa el borrador a ordenador, divídelo en párrafos por conflicto o suceso, imprime en cuerpo 24 y corta entre párrafos. Pega las tiras en una pared con un palmo entre ellas, añade recortes para ACTO I, II y III y empieza a sumar imágenes, notas y tiras nuevas. Ver toda la historia a la vez revela huecos, repeticiones y problemas de orden.') },
        { title: b('Storyboarding', 'Storyboarding'), body: b(
          'You only need to sketch figures, not draw well. The technique, popularised at the Disney studios, shows quickly what happens. Turning events into panels forces you to invent what links them, and those ideas flow back into the text.',
          'Basta con bocetar figuras, no hace falta dibujar bien. La técnica, popularizada en los estudios Disney, muestra rápidamente lo que ocurre. Convertir sucesos en viñetas te obliga a inventar lo que los une, y esas ideas vuelven al texto.') },
        { title: b('Forced connections', 'Conexiones forzadas'), body: b(
          'Have brilliant ideas that will not join? On an A4/A3 sheet, list the key points of the opening, middle and ending, leaving a column of equal width between each pair. Fill the gaps with words, concepts or actions that bridge them. The missing pieces that kept you awake appear surprisingly quickly.',
          '¿Tienes ideas brillantes que no encajan? En una hoja A4/A3 anota los puntos clave de introducción, nudo y cierre, dejando una columna del mismo ancho entre cada par. Rellena los huecos con palabras, conceptos o acciones que los unan. Las piezas que te quitaban el sueño aparecen sorprendentemente rápido.') },
        { title: b('Mind mapping', 'Mapas mentales'), body: b(
          'Write the project name in the centre of a large sheet; grow branches for key phrases, concepts or words; let each branch sprout more. Colour, symbols and sketches compress a lot of information into one view.',
          'Escribe el nombre del proyecto en el centro de una hoja grande; haz crecer ramas con frases, conceptos o palabras clave; deja que cada rama genere otras. Color, símbolos y bocetos comprimen mucha información en una sola vista.') },
        { title: b('Draft zero', 'Borrador cero'), body: b(
          'Write by hand, from memory, everything you know about the project — no research, no outside opinions. It protects your original perspective and shows you what you actually have.',
          'Escribe a mano, de memoria, todo lo que sabes del proyecto: sin investigar, sin opiniones externas. Protege tu perspectiva original y te muestra lo que realmente tienes.') },
        { title: b('S.C.A.M.P.E.R.', 'S.C.A.M.P.E.R.'), body: b(
          'Seven questions to turn an idea 360°. Substitute (swap a character or how the hero ends up in danger). Combine (merge two characters with similar roles). Adapt (bring in what you learned from a documentary). Modify (alter the ending). Put to another use (reinterpret an action in another context). Eliminate (which character or opening text can go?). Reorder (what if Act II is rearranged?).',
          'Siete preguntas para dar un giro de 360° a una idea. Sustituir (cambiar un personaje o la forma en que el héroe entra en peligro). Combinar (fusionar dos personajes con roles parecidos). Adaptar (incorporar lo aprendido en un documental). Modificar (alterar el final). Proponer otro uso (reinterpretar una acción en otro contexto). Eliminar (¿qué personaje o texto de introducción sobra?). Reordenar (¿y si se reorganiza el segundo acto?).') },
        { title: b('Question assumptions', 'Cuestionar suposiciones'), body: b(
          'List every element you consider essential and ask why. Attachment to “untouchable” elements often blocks a better story. Resolve the assumptions one at a time.',
          'Haz una lista de cada elemento que consideras esencial y pregunta por qué. El apego a elementos «intocables» suele bloquear una historia mejor. Resuelve las suposiciones una a una.') },
        { title: b('The Magic Lamp', 'La Lámpara Mágica'), body: b(
          'Be Aladdin: assume nothing is impossible. Brainstorm without limits, then select the best wishes, discuss them and refine them.',
          'Sé Aladino: supón que nada es imposible. Haz lluvia de ideas sin límites y después elige los mejores deseos, discútelos y refínalos.') },
        { title: b('Alter ego', 'Alter ego'), body: b(
          'Choose a character and face the story’s problems as they would. Wearing someone else’s skin — even someone entirely unsuitable — opens new angles.',
          'Elige un personaje y afronta los problemas de la historia como lo haría él. Ponerte en la piel de otro —incluso de alguien totalmente inadecuado— abre ángulos nuevos.') },
        { title: b('Concept art', 'Concept art'), body: b(
          'Guillermo del Toro fills notebooks with text and sketches in the tradition of Leonardo’s notebooks. Quick visual exploration of worlds, places and characters anticipates the final look, and the sketchbooks become a record of how your project evolved.',
          'Guillermo del Toro llena cuadernos de texto y bocetos en la tradición de los cuadernos de Leonardo. La exploración visual rápida de mundos, lugares y personajes anticipa el aspecto final, y los cuadernos se convierten en un registro de cómo evolucionó tu proyecto.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 7
  {
    id: 'prewriting', badge: b('Complement', 'Complementar'),
    title: b('Before page one: synopsis, characters and scene outline', 'Antes de la página uno: sinopsis, personajes y escaleta'),
    blocks: [
      { type: 'steps', items: [
        { title: b('Premise and synopsis', 'Premisa y sinopsis'), body: b(
          'The premise answers “which idea do I want to convey?” and takes a stance you want to convince the reader of: money does not buy happiness; power brings solitude; love is stronger than death. Skipping it is the classic beginner’s mistake — the idea will surface anyway, but badly. Then write the synopsis: a compressed narration like a film summary or a back-cover blurb.',
          'La premisa responde a «¿qué idea quiero trasladar?» y adopta una postura que quieres defender ante el lector: el dinero no da la felicidad; el poder implica soledad; el amor es más fuerte que la muerte. Saltársela es el error clásico del principiante: la idea saldrá igualmente, pero mal. Después escribe la sinopsis: una narración resumida, como un resumen de película o la contraportada de un libro.') },
        { title: b('Characters', 'Personajes'), body: b(
          'A well-built character is one whose thoughts, actions and description agree with each other. If the audience does not trust your leads, it will not believe your story. Write a sheet for each — at minimum the protagonist and antagonist, ideally the key supporting characters — before drafting.',
          'Un personaje bien construido es aquel cuyos pensamientos, acciones y descripción son coherentes entre sí. Si el público no confía en tus protagonistas, no creerá tu historia. Escribe una ficha de cada uno —como mínimo protagonista y antagonista, idealmente también los secundarios clave— antes de redactar.') },
        { title: b('Scene outline (escaleta)', 'Escaleta'), body: b(
          'The last step before drafting: tell the whole story in order, in far more detail than the synopsis, including every important action — the inciting incident and the turning points of the three-act structure — without stopping for description or dialogue. It gives you a thread to follow and defeats the blank page.',
          'El último paso antes de redactar: cuenta toda la historia en orden, con mucho más detalle que la sinopsis, incluyendo cada acción importante —el detonante y los puntos de giro de la estructura en tres actos— sin detenerte en descripciones ni diálogos. Te da un hilo que seguir y derrota a la página en blanco.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 8
  {
    id: 'structure', badge: b('Structure', 'Estructurar'),
    title: b('Three structures every writer should know', 'Tres estructuras que todo escritor debe conocer'),
    intro: b('They are compatible, not competing: the three-act skeleton, the hero’s journey as emotional arc, and the beat sheet as a pacing map.', 'Son compatibles, no rivales: el esqueleto de tres actos, el viaje del héroe como arco emocional y la hoja de beats como mapa de ritmo.'),
    blocks: [
      { type: 'cards', items: [
        { tag: b('≈ 25%', '≈ 25%'), title: b('Act I — Introduction', 'Acto I — Introducción'), body: b('Place the reader: setting, time, protagonist, situation, and the cause that pulls the characters out of normality.', 'Sitúa al lector: lugar, tiempo, protagonista, situación y la causa que saca a los personajes de la normalidad.') },
        { tag: b('≈ 50%', '≈ 50%'), title: b('Act II — Confrontation', 'Acto II — Nudo'), body: b('The events unfold from the disruption of normality up to the climax, just before the troubles resolve. Characters act on their goals and the conflict escalates.', 'Los hechos se desarrollan desde la alteración de la normalidad hasta el clímax, justo antes de resolverse los problemas. Los personajes actúan según sus objetivos y el conflicto escala.') },
        { tag: b('≈ 25%', '≈ 25%'), title: b('Act III — Resolution', 'Acto III — Desenlace'), body: b('The conflict is resolved, happily or tragically, and we see where the characters end up.', 'Se resuelve el conflicto, feliz o trágicamente, y vemos en qué estado quedan los personajes.') },
      ] },
      { type: 'steps', items: [
        { title: b('Ordinary world', 'El mundo ordinario'), body: b('Show the protagonist’s everyday life, so we know what they stand to lose.', 'Muestra la vida cotidiana del protagonista, para saber qué puede perder.') },
        { title: b('Call to adventure', 'La llamada a la aventura'), body: b('Around the 10–15 minute mark something disrupts everything. It can be small: meeting the person who changes your life.', 'Hacia el minuto 10–15 algo lo trastoca todo. Puede ser pequeño: conocer a la persona que cambiará tu vida.') },
        { title: b('Refusal of the call', 'Rechazo de la llamada'), body: b('Fear of leaving the comfort zone.', 'Miedo a abandonar la zona de confort.') },
        { title: b('Meeting the mentor', 'Encuentro con el maestro'), body: b('A catalyst figure gives advice, tools or courage.', 'Una figura catalizadora aporta consejo, herramientas o valor.') },
        { title: b('Crossing the first threshold', 'Cruce del primer umbral'), body: b('The first obstacle of the new world; no way back.', 'El primer obstáculo del mundo nuevo; no hay vuelta atrás.') },
        { title: b('Tests, allies and enemies', 'Pruebas, aliados y enemigos'), body: b('Obstacles escalate; allies and rivals define the field.', 'Los obstáculos escalan; aliados y rivales definen el terreno.') },
        { title: b('Approach', 'Acercamiento'), body: b('Each win or loss teaches the hero about themselves and their enemies.', 'Cada victoria o derrota enseña al héroe sobre sí mismo y sus enemigos.') },
        { title: b('Supreme ordeal', 'Prueba suprema'), body: b('The climactic all-or-nothing challenge.', 'El reto climático de todo o nada.') },
        { title: b('Reward', 'Recompensa'), body: b('Won — material or not: a friend, strength, a new skill.', 'Lo conseguido —material o no—: un amigo, fuerza, una nueva habilidad.') },
        { title: b('The road back', 'El camino de vuelta'), body: b('One last problem: keeping what was gained.', 'Un último problema: conservar lo ganado.') },
        { title: b('Resurrection', 'La resurrección'), body: b('The old self dies; the hero is purified.', 'El viejo yo muere; el héroe sale purificado.') },
        { title: b('Return with the elixir', 'El regreso con el elixir'), body: b('Back in the ordinary world, but not the same person.', 'De vuelta en el mundo ordinario, pero ya no es el mismo.') },
      ] },
      { type: 'cards', items: [
        { tag: b('p. 1', 'p. 1'), title: b('Opening image', 'Imagen de apertura'), body: b('Tone, atmosphere and the “before” of the protagonist.', 'Tono, atmósfera y el «antes» del protagonista.') },
        { tag: b('p. 5', 'p. 5'), title: b('Theme stated', 'Declaración del tema'), body: b('Someone, usually not the hero, says what the story is really about; the rest argues for or against it.', 'Alguien, normalmente no el héroe, dice de qué trata realmente la historia; el resto la defiende o la rebate.') },
        { tag: b('p. 1–10', 'p. 1–10'), title: b('Set-up', 'Planteamiento'), body: b('Who the hero is, what is at stake and what they want; plant the habits they must change.', 'Quién es el héroe, qué está en juego y qué quiere; planta los hábitos que deberá cambiar.') },
        { tag: b('p. 12', 'p. 12'), title: b('Catalyst', 'Catalizador'), body: b('The moment the old world collapses: a telegram, a firing, a knock on the door.', 'El momento en que el viejo mundo se derrumba: un telegrama, un despido, un golpe en la puerta.') },
        { tag: b('p. 12–25', 'p. 12–25'), title: b('Debate', 'Debate'), body: b('Last chance to say “this is crazy”. A question that lasts the whole film.', 'Última oportunidad de decir «esto es una locura». Una pregunta que dura toda la película.') },
        { tag: b('p. 25', 'p. 25'), title: b('Break into two', 'Transición al segundo acto'), body: b('The hero chooses — is not tricked or pushed — to enter the upside-down world.', 'El héroe elige —no es engañado ni empujado— entrar en el mundo del revés.') },
        { tag: b('p. 30', 'p. 30'), title: b('B story', 'Trama B'), body: b('Usually the love story; carries the theme and gives the main plot room to breathe.', 'Normalmente la historia de amor; porta el tema y da respiro a la trama principal.') },
        { tag: b('p. 30–55', 'p. 30–55'), title: b('Fun and games', 'Juegos y risas'), body: b('The promise of the premise: the trailer moments and the reason people came.', 'La promesa de la premisa: los momentos de tráiler y la razón por la que vino el público.') },
        { tag: b('p. 55', 'p. 55'), title: b('Midpoint', 'Punto intermedio'), body: b('A false victory or false defeat; the stakes rise and fun gives way to plot.', 'Una falsa victoria o falsa derrota; suben las apuestas y la diversión cede ante la trama.') },
        { tag: b('p. 55–75', 'p. 55–75'), title: b('Bad guys close in', 'Los malos estrechan el cerco'), body: b('External and internal forces regroup and escalate; the hero’s side starts to fracture.', 'Las fuerzas externas e internas se reagrupan y escalan; el bando del héroe empieza a resquebrajarse.') },
        { tag: b('p. 75', 'p. 75'), title: b('All is lost', 'Todo está perdido'), body: b('A seeming total defeat, the opposite of the midpoint.', 'Una aparente derrota total, lo opuesto al punto intermedio.') },
        { tag: b('p. 75–85', 'p. 75–85'), title: b('Dark night of the soul', 'La noche oscura del alma'), body: b('The deepest dark before the dawn, when the hero digs for the final idea.', 'La oscuridad más profunda antes del alba, cuando el héroe busca la idea final.') },
        { tag: b('p. 85', 'p. 85'), title: b('Break into three', 'Transición al tercer acto'), body: b('The solution emerges from the B story and the hero’s last effort.', 'La solución emerge de la trama B y del último esfuerzo del héroe.') },
        { tag: b('p. 85–110', 'p. 85–110'), title: b('Finale', 'Final'), body: b('Lessons applied; A and B stories conclude; a new order is born. The hero must change the world, not just win.', 'Se aplican las lecciones; las tramas A y B concluyen; nace un nuevo orden. El héroe debe cambiar el mundo, no solo ganar.') },
        { tag: b('p. 110', 'p. 110'), title: b('Final image', 'Imagen final'), body: b('The opposite of the opening image — proof the change is real.', 'La inversa de la imagen de apertura: prueba de que el cambio es real.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 9
  {
    id: 'power-up', badge: b('Power up', 'Potenciar'),
    title: b('From competent to memorable: seven upgrades', 'De competente a memorable: siete mejoras'),
    intro: b('A modest or familiar idea can become an excellent story. These upgrades work even when you think the plot is finished.', 'Una idea modesta o conocida puede convertirse en una excelente historia. Estas mejoras funcionan incluso cuando crees que la trama está terminada.'),
    blocks: [
      { type: 'steps', items: [
        { title: b('Make it concrete', 'Concreta la historia'), body: b(
          'Start from the known genre, then break its clichés. Ask three questions. Who is the protagonist? Choose the person at the opposite extreme of the problem — on a ship cast onto a strange island, a sailor with legends and sea-lore evolves more than a scientist who solves everything. What do they want and what happens to them? Name the goal: a challenge, a problem, a hard choice, a mystery, a threat. What stops them? Three families of obstacle: external conflicts (storms, faulty machines), internal obstacles (their own character) and another character (an enemy, a rival, someone who interferes even unintentionally).',
          'Parte del género conocido y rompe después sus tópicos. Hazte tres preguntas. ¿Quién es el protagonista? Elige a la persona en el extremo opuesto del problema: en un barco arrojado a una isla extraña, un marinero con leyendas y saber marino evoluciona más que un científico que lo resuelve todo. ¿Qué le ocurre y qué desea? Nombra la meta: un reto, un problema, una elección difícil, un misterio, una amenaza. ¿Qué se lo impide? Tres familias de obstáculos: conflictos externos (tormentas, máquinas averiadas), obstáculos internos (su propio carácter) y otro personaje (un enemigo, un rival, alguien que estorba aunque sea sin querer).') },
        { title: b('Take it to the extreme', 'Lleva la idea al extremo'), body: b(
          'Expand every element and give it its own history. It may feel like a detour at first, but you are weaving a web in which all key points connect, tension builds and secondary and tertiary plots grow organically.',
          'Expande cada elemento y dale su propia historia. Al principio puede parecer un desvío, pero estás tejiendo una red donde todos los puntos clave se conectan, la tensión crece y las tramas secundarias y terciarias surgen con naturalidad.') },
        { title: b('Let the character be imperfect', 'Que el personaje no sea perfecto'), body: b(
          'Flaws (shyness, indecision, greed, stubbornness, excessive prudence or daring) make characters blunder at key moments and make plots both more interesting and more real. Self-sabotage — fear of leaving the comfort zone, even a negative one, and fear of success — drives some of literature’s best characters. And let them do something wrong: protagonists who never lie, steal or blame others are unconvincing; moral conflict gives conflict depth.',
          'Los defectos (timidez, indecisión, avaricia, cabezonería, exceso de prudencia o de osadía) hacen que el personaje meta la pata en momentos clave y vuelven la trama más interesante y real. El autosabotaje —el miedo a salir de la zona de confort, incluso una negativa, y el miedo al éxito— mueve a algunos de los mejores personajes de la literatura. Y deja que haga algo malo: los protagonistas que nunca mienten, roban ni culpan a otros no convencen; el conflicto moral da profundidad al conflicto.') },
        { title: b('Add more “you”', 'Añádele más «tú»'), body: b(
          'If the plot still sounds familiar, do not hunt for a forced twist; add your own originality: what you love or hate, your hobbies, studies, peculiar habits, your childhood summer town, your interest in the physics of time. Idiosyncratic detail is what makes a familiar premise feel new.',
          'Si la trama aún suena conocida, no busques un giro forzado; añade tu propia originalidad: lo que amas u odias, tus aficiones, estudios, manías, el pueblo de tus veranos de infancia, tu interés por la física del tiempo. El detalle idiosincrático es lo que hace que una premisa conocida parezca nueva.') },
        { title: b('Dive into the depth', 'Bucea en la profundidad'), body: b(
          'Ask: what is this story really about, at the deepest level? A forgettable tale about a lost wallet becomes moving if it is truly about accepting loss and moving on. Loneliness, envy, loss of innocence, fear of madness, the pain or pride of being different: any plot can carry any of these. Many well-plotted stories show only the surface and are forgotten as soon as they end; going deeper takes courage because it is a journey into what you love, hate, fear and desire.',
          'Pregunta: ¿de qué trata realmente esta historia, en el nivel más profundo? Un relato olvidable sobre una cartera perdida se vuelve conmovedor si trata de verdad de aceptar la pérdida y seguir adelante. La soledad, la envidia, la pérdida de la inocencia, el miedo a la locura, el dolor o el orgullo de sentirse diferente: cualquier trama puede portar cualquiera de ellos. Muchas historias bien tramadas muestran solo la superficie y se olvidan en cuanto acaban; ir más hondo exige valor porque es un viaje hacia lo que amas, odias, temes y deseas.') },
        { title: b('Do not leave the ending for last', 'No dejes el desenlace para el final'), body: b(
          'Think about it by mid-draft to avoid rewriting later. Four classic failures: a rushed ending (ten months summarised in two paragraphs); an ending unrelated to the main conflict; an abrupt ending (“no idea how to end, I’ll stop here”); and deus ex machina (a new character or discovery fixes everything). A good ending is tied to the main conflict, surprising but prepared, and the culmination of the theme. Exercise: list five — better, ten — different endings; the first two or three will be clichés, the next few predictable, and the rest may surprise even you.',
          'Piénsalo a mitad de escritura para evitar reescribir después. Cuatro fallos clásicos: el final acelerado (diez meses resumidos en dos párrafos); el final que nada tiene que ver con el conflicto principal; el final cortante («no sé cómo acabar, lo dejo aquí»); y el deus ex machina (un personaje o descubrimiento nuevo lo soluciona todo). Un buen final está ligado al conflicto principal, sorprende pero está preparado, y es la culminación del tema. Ejercicio: lista cinco —mejor diez— finales distintos; los dos o tres primeros serán tópicos, los siguientes previsibles, y el resto puede sorprenderte incluso a ti.') },
        { title: b('Write it as well as you can', 'Escríbela lo mejor posible'), body: b(
          'Form matters as much as the idea. Word choice, wording, spelling, clarity and rhythm shape the reading experience, the way the same night village looks different in a random snapshot and a Van Gogh painting. No idea becomes a great story through careless writing.',
          'La forma importa tanto como la idea. La elección de palabras, la redacción, la ortografía, la claridad y el ritmo moldean la experiencia de lectura, igual que el mismo pueblo nocturno se ve distinto en una foto cualquiera y en un cuadro de Van Gogh. Ninguna idea llega a ser una gran historia con una escritura descuidada.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 10
  {
    id: 'masters', badge: b('Learn from the masters', 'Aprende de los maestros'),
    title: b('Advice from storytellers who did it', 'Consejos de narradores que lo lograron'),
    intro: b('Condensed and paraphrased from interviews, essays and memoirs. Where a rule is attributed, it is the gist of the author’s published view.', 'Condensados y parafraseados de entrevistas, ensayos y memorias. Donde se atribuye una regla, recoge lo esencial de la postura publicada del autor.'),
    blocks: [
      { type: 'cards', items: [
        { title: b('Pixar — story rules (Emma Coats’ 22)', 'Pixar — reglas de historia (las 22 de Emma Coats)'), body: b(
          'Admire characters for their attempts more than their successes. Write what interests you as an audience, not what is merely fun to write. The theme only appears once you finish — rewrite. Use the story spine: “Once upon a time… Every day… One day… Because of that… Because of that… Until finally…” Simplify, focus, combine characters. Discover the ending before the middle. Finish, even imperfectly. When stuck, list what would not happen next. Discard the first idea — and the second to the fifth. Give characters opinions; passive characters are no use to an audience. Know why you must tell this story. Ask what the stakes are. Coincidences that get characters into trouble are fine; coincidences that rescue them are cheating. Be honest about how you would feel in the situation.',
          'Admira a los personajes más por sus intentos que por sus logros. Escribe lo que te interesa como espectador, no lo que solo te divierte escribir. El tema solo aparece cuando terminas: reescribe. Usa la columna vertebral de la historia: «Érase una vez… Cada día… Un día… Por eso… Por eso… Hasta que finalmente…». Simplifica, céntrate, funde personajes. Descubre el final antes del desarrollo. Termina, aunque sea imperfecta. Si te atascas, enumera lo que no pasaría después. Descarta la primera idea —y de la segunda a la quinta—. Dale opiniones a los personajes; los pasivos no sirven al público. Sabe por qué tienes que contar esta historia. Pregunta qué hay en juego. Las coincidencias que meten al personaje en problemas están bien; las que lo rescatan son trampa. Sé honesto sobre cómo te sentirías tú en esa situación.') },
        { title: b('Neil Gaiman', 'Neil Gaiman'), body: b(
          'Write. One word after another — find the right one. Finish what you are writing. Put it aside, then read it as if for the first time. When someone says something is wrong, they are right; when they tell you exactly what and how to fix it, they are almost always wrong. Fix it — but know when to let go, because perfection is a horizon. Laugh at your own jokes. Write with enough confidence and you can do anything: tell it honestly and as well as you can.',
          'Escribe. Una palabra tras otra: encuentra la correcta. Termina lo que escribes. Déjalo reposar y léelo como si fuera la primera vez. Cuando alguien dice que algo está mal, tiene razón; cuando te dice exactamente qué y cómo arreglarlo, casi siempre se equivoca. Arréglalo, pero sabe cuándo soltarlo, porque la perfección es un horizonte. Ríete de tus propios chistes. Escribe con la suficiente confianza y podrás hacer lo que quieras: cuéntalo con honestidad y lo mejor que puedas.') },
        { title: b('Gabriel García Márquez', 'Gabriel García Márquez'), body: b(
          'Write about what you know; every line should rest on reality. Find your inspiration in everyday life, not in masterpieces. Trust your intuition. Find the right theme and the right way to treat it, then find the tone — the rest follows. Structure is a technical problem: study it so it does not become your enemy. The first paragraph carries the essence of the work. You can write anything if you make it believable. Be disciplined, look after your health, and know that there is little magic and a lot of hard work.',
          'Escribe sobre lo que conoces; cada línea debería apoyarse en la realidad. Busca la inspiración en la vida cotidiana, no en las obras maestras. Confía en tu intuición. Encuentra el tema adecuado y la forma de tratarlo, luego el tono: lo demás vendrá. La estructura es un problema técnico: estúdiala para que no sea tu enemiga. El primer párrafo lleva la esencia de la obra. Puedes escribir lo que quieras si lo haces creíble. Sé disciplinado, cuida tu salud y sabe que hay poca magia y mucho trabajo duro.') },
        { title: b('Stephen King', 'Stephen King'), body: b(
          'Write for yourself first, then for others. Prefer the active voice; mistrust adverbs, above all after “said”. Do not obsess over perfect grammar — the goal is to tell a story. Read a lot and write a lot. Write honestly; do not worry about pleasing everyone. Turn off the television and the computer’s distractions, and keep phones out of the writing room. Aim to finish the first draft in about three months, one word at a time. Rest the draft and reread it with fresh eyes (he suggests weeks). Cut what is boring, even what you love. Do not let research overshadow the story. Write for the joy of it.',
          'Escribe primero para ti, después para los demás. Prefiere la voz activa; desconfía de los adverbios, sobre todo tras «dijo». No te obsesiones con la gramática perfecta: el objetivo es contar una historia. Lee mucho y escribe mucho. Escribe con honestidad; no te preocupes por agradar a todos. Apaga la televisión y las distracciones del ordenador, y deja los teléfonos fuera del cuarto de escritura. Intenta acabar el primer borrador en unos tres meses, una palabra a la vez. Deja reposar el borrador y relee con ojos frescos (él sugiere semanas). Corta lo aburrido, incluso lo que más quieres. Que la investigación no eclipse la historia. Escribe por el placer de hacerlo.') },
        { title: b('J. K. Rowling', 'J. K. Rowling'), body: b(
          'Protect your writing days ruthlessly. Work, structure and discipline are non-negotiable. Focus your energy on the one project that matters. Write about what you know — interests, beliefs, friends, family, even pets are raw material. Read everything you can. Perseverance is essential, not just to produce the words but to survive rejection and criticism. Enjoy what you write. Learn from failure: you must be ready to hit wrong notes, often, before writing something you are happy with.',
          'Protege tus días de escritura sin piedad. Trabajo, estructura y disciplina son innegociables. Concentra tu energía en el único proyecto que importa. Escribe sobre lo que conoces: intereses, creencias, amigos, familia e incluso mascotas son materia prima. Lee todo lo que puedas. La perseverancia es esencial, no solo para producir las palabras, sino para sobrevivir al rechazo y la crítica. Disfruta lo que escribes. Aprende del fracaso: debes estar preparado para tocar notas equivocadas, a menudo, antes de escribir algo con lo que seas feliz.') },
        { title: b('Edgar Allan Poe — the unity of effect', 'Edgar Allan Poe — la unidad de efecto'), body: b(
          'Poe’s method in “The Philosophy of Composition”: know the ending before the pen touches paper, so every incident serves it. Fix the length (a work should be readable in one sitting). Decide the effect or impression you want. Choose the tone. Choose the theme and the characters (for “The Raven”: the most melancholy theme, death, and a lover mourning the beloved). Establish the climax. Only then set the scene. He also insisted that originality is not mere instinct but is found by laborious searching.',
          'El método de Poe en «Filosofía de la composición»: conoce el final antes de que la pluma toque el papel, para que cada incidente lo sirva. Fija la extensión (una obra debería poder leerse de una sentada). Decide el efecto o impresión que buscas. Elige el tono. Elige el tema y los personajes (para «El cuervo»: el tema más melancólico, la muerte, y un amante que llora a su amada). Establece el clímax. Solo entonces coloca el escenario. También insistía en que la originalidad no es mero instinto, sino que se encuentra buscando con esfuerzo.') },
        { title: b('George Orwell — six rules for clear prose', 'George Orwell — seis reglas para una prosa clara'), body: b(
          '1) Never use a metaphor, simile or figure of speech you are used to seeing in print. 2) Never use a long word where a short one will do. 3) If you can cut a word, cut it. 4) Never use the passive where you can use the active. 5) Never use a foreign phrase, scientific word or jargon when an everyday English equivalent exists. 6) Break any of these rules sooner than say anything outright barbarous. Ask yourself: What am I trying to say? What words express it? Could I put it more shortly? Have I said anything avoidably ugly?',
          '1) Nunca uses una metáfora, comparación u otra figura que estés acostumbrado a ver impresa. 2) Nunca uses una palabra larga donde sirva una corta. 3) Si puedes suprimir una palabra, suprímela. 4) Nunca uses la voz pasiva si puedes usar la activa. 5) Nunca uses un extranjerismo, término científico o jerga si existe un equivalente cotidiano. 6) Rompe cualquiera de estas reglas antes que decir una barbaridad. Pregúntate: ¿qué intento decir? ¿Qué palabras lo expresan? ¿Podría decirlo más brevemente? ¿He dicho algo evitablemente feo?') },
        { title: b('Guillermo del Toro', 'Guillermo del Toro'), body: b(
          'The story must reach into who you are and even hurt; do not write for money or for what others want. Learn from the past and give it your twist — the more you know of what came before, the better you can guess what comes next. You are better being yourself than being someone else; style is specificity plus repetition. Work, and a lot: you have to write through the rubbish to reach the good. Do not worry about selling — worry about making. Measure your worth by how happy you are with what you do.',
          'La historia debe tocar lo que eres e incluso doler; no escribas por dinero ni por lo que otros quieren. Aprende del pasado y dale tu giro: cuanto más sabes de lo anterior, mejor adivinas lo que viene. Eres mejor siendo tú mismo que siendo otro; estilo es especificidad más repetición. Trabaja, y mucho: hay que escribir a través de la basura para llegar a lo bueno. No te preocupes por vender, preocúpate por hacer. Mide tu valía por lo feliz que eres con lo que haces.') },
        { title: b('Stan Lee', 'Stan Lee'), body: b(
          'Read first, then write: to become a good storyteller, evaluate what you read — why do I like this, what quality made me like it — and ask whether you would read your own text if you did not know the author. Do not give up before trying it your way (the Fantastic Four came from writing the comic he wanted to read). Humility above all. Every story carries a message, even a subliminal one. Do not worry about fame. His motto: “Excelsior!” — onward and upward.',
          'Primero lee y luego escribe: para ser buen narrador, evalúa lo que lees —¿por qué me gusta esto, qué cualidad me conquistó?— y pregúntate si leerías tu texto sin conocer al autor. No te rindas antes de intentarlo a tu manera (los Cuatro Fantásticos surgieron de escribir el cómic que él quería leer). Humildad ante todo. Toda historia lleva un mensaje, aunque sea subliminal. No te preocupes por la fama. Su lema: «¡Excelsior!», siempre hacia arriba y adelante.') },
        { title: b('Julio Cortázar', 'Julio Cortázar'), body: b(
          'There are no rules, only perspectives; any cliché can be rescued with a fresh point of view. A good story seems to write itself, with no visible forcing by the author. In short fiction the writer must win by knockout rather than by points as in a novel: be forceful from the first sentence. The short story compresses one transcendent event. There are no good or bad themes, only good or bad treatment — even a stone can be fascinating when described well. The narrator must not steal the protagonism from the characters. Write continually.',
          'No hay reglas, solo perspectivas; cualquier tópico puede rescatarse con un punto de vista fresco. Una buena historia parece escribirse sola, sin que se note la intervención forzada del autor. En el cuento el escritor debe ganar por knock-out y no por puntos como en la novela: sé contundente desde la primera frase. El cuento comprime un hecho trascendental. No hay temas buenos o malos, solo buen o mal tratamiento: hasta una piedra puede fascinar si se describe bien. El narrador no debe robar protagonismo a los personajes. Escribe continuamente.') },
      ] },
    ],
  },

  // ───────────────────────────────────────────────────────────────── 11
  {
    id: 'quotes', badge: b('Keep going', 'Sigue adelante'),
    title: b('Words to keep on your desk', 'Palabras para tener en tu escritorio'),
    blocks: [
      { type: 'quotes', items: [
        { text: b('You can always edit a bad page. You can’t edit a blank page.', 'Siempre puedes editar una mala página; no puedes editar una página en blanco.'), by: 'Jodi Picoult' },
        { text: b('Writing is a craft learned by writing.', 'Escribir es un oficio que se aprende escribiendo.'), by: 'Simone de Beauvoir' },
        { text: b('Writing is not a product of magic but of perseverance.', 'La escritura no es producto de la magia, sino de la perseverancia.'), by: 'Richard North Patterson' },
        { text: b('Words are all we have.', 'Las palabras son todo lo que tenemos.'), by: 'Samuel Beckett' },
        { text: b('Of all the instruments of man, the book is the most astonishing; only the book is an extension of imagination and memory.', 'De los diversos instrumentos del hombre, el más asombroso es el libro; solo el libro es una extensión de la imaginación y la memoria.'), by: 'Jorge Luis Borges' },
        { text: b('Writing is the painting of the voice.', 'La escritura es la pintura de la voz.'), by: 'Voltaire' },
      ] },
    ],
  },
];
